"use strict";

// Keep numbers in the units used by V1. Only the Excel boundary uses fractional percentages.
function fieldCatalog(){
  const data=sheetColumns().map(c=>{
    const def=[...fieldGroups[c.group][1],...retailExtras].find(f=>f[0]===c.id);
    return {...c,key:c.group+"."+c.id,label:def?.[1]??"情报证据",unit:def?.[2]??"",def};
  });
  const extra=[];
  for(const group of ["actual","target"]) for(const [id,label,unit] of [
    ["conversion","成交率","%"],["unitPrice","件单价","元"],["attachment","连带率","件/单"],
    ["margin","毛利率","%"],["expenses","费用合计","元"],["fixedRate","固定费用占比","%"],
    ["profit","利润额","元"],["gross","毛利额","元"]
  ]) extra.push({group,id,key:group+"."+id,label,unit,title:fieldGroups[group][0]+"-"+label+"("+unit+")",derived:true});
  return [...baseHeaders.map(key=>({key,title:key,label:key})),...data,...extra];
}
function rawCell(cell){
  const v=cell.value;
  if (v==null) return "";
  if (v instanceof Date) return v.toISOString().slice(0,10);
  if (typeof v==="object"){
    if (v.formula || v.sharedFormula) return v.result instanceof Date?v.result.toISOString().slice(0,10):
      v.result==null || typeof v.result==="object"?"⚠ 公式无有效结果":v.result;
    if (v.richText) return v.richText.map(x=>x.text).join("");
    return v.text??"⚠ 无效单元格";
  }
  return v;
}
const roundSheet=n=>Math.round(n*1e8)/1e8;
function readGrid(sheet){
  if(sheet.rowCount>10000 || sheet.columnCount>180) throw Error("单表最多 10,000 行、180 列，请拆分后导入。");
  const rows=[];
  sheet.eachRow(row=>{
    const cells=[];
    row.eachCell(cell=>{
      if(cell.isMerged && cell.master!==cell) return;
      const v=rawCell(cell);
      cells[cell.col-1]=typeof v==="number" && cell.numFmt?.includes("%") ? roundSheet(v*100)+"%" : String(v).trim();
    });
    if(cells.some(Boolean)) rows.push({n:row.number,cells});
  });
  return rows;
}
function normalizeHeader(text){
  return String(text??"").replace(/[\s_（）()、:：./-]/g,"").replace(/选填|必填|万元|人民币|元|^实际|^本月/g,"").toLowerCase();
}
function matchColumn(text,scope="actual"){
  const fields=fieldCatalog();
  const exact=fields.find(f=>f.title===text);
  if(exact) return exact.key;
  const h=normalizeHeader(text);
  const aliases={"门店名称":"门店","店铺名称":"门店","分店":"门店","店名":"门店","门店类型":"店型","经营月份":"月份","年月":"月份","日期":"月份","月度":"月份",
    "开单数":"orders","订单数":"orders","销售件数":"units","销售数量":"units","件数":"units","进店组数":"visits","实收金额":"sales","商品成本":"cost","总费用":"expenses","费用":"expenses","利润":"profit","固定费用比例":"fixedRate","销售收入":"sales"};
  const group=/目标|预算/.test(text)&&scope==="actual"?"target":scope;
  const key=h.replace(/^经营目标|^经营实际|^目标/,"");
  if(Object.hasOwn(aliases,key))return baseHeaders.includes(aliases[key])?aliases[key]:group+"."+aliases[key];
  return fields.find(c=>c.group===group&&[c.label,c.title,c.label+"("+c.unit+")"].some(v=>normalizeHeader(v)===key))?.key??"";
}
function valueInUnits(raw,field,tenK=false){
  const s=String(raw??"").trim();
  if(!s)return "";
  if(field.key==="月份"){
    const full=s.match(/^(\d{4})[年.\/-](\d{1,2})[月.\/-](\d{1,2})日?$/);
    if(full){
      const date=full[1]+"-"+full[2].padStart(2,"0")+"-"+full[3].padStart(2,"0");
      return dateOK(date)?businessMonth(date):s;
    }
    return s.replace(/^(\d{4})[年.\/-]?(\d{1,2})(?:月|[.\/-]\d{1,2})?$/,(_,y,m)=>y+"-"+m.padStart(2,"0"));
  }
  if(!field.group||field.id==="evidence")return s;
  let num=s.replace(/^[¥￥]/,"").replace(/％/g,"%");
  if(/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?(?:万元|元|%)?$/.test(num))num=num.replaceAll(",","");
  if(field.unit==="%")num=num.replace(/%$/,"");
  if(field.unit==="元"){
    if(num.endsWith("万元"))tenK=true;
    else if(num.endsWith("元"))tenK=false;
    num=num.replace(/万?元$/,"");
  }
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(num))return s;
  return String(roundSheet(Number(num)*(tenK&&field.unit==="元"?10000:1)));
}

function buildBook(data,kind){
  const wb=new ExcelJS.Workbook();
  const blue="FF244377", tint="FFEDF4FF", green="FF247461";
  function add(name,heads,rows,shade=blue){
    const ws=wb.addWorksheet(name,{views:[{state:"frozen",xSplit:1,ySplit:1}]});
    [heads,...rows].forEach((r,i)=>r.forEach((v,j)=>{
      if(v!=null)ws.getCell(i+1,j+1).value=v;
    }));
    heads.forEach((head,i)=>ws.getColumn(i+1).width=Math.min(50,Math.max(i===0?24:17,heads[i].length*2+5)));
    ws.getRow(1).height=31;
    ws.getRow(1).eachCell(c=>{
      c.font={name:"Microsoft YaHei",bold:true,color:{argb:"FFFFFFFF"},size:10};
      c.fill={type:"pattern",pattern:"solid",fgColor:{argb:shade}};
      c.alignment={vertical:"middle",horizontal:"center"};
    });
    ws.autoFilter={from:{column:1,row:1},to:{column:heads.length,row:Math.max(1,rows.length+1)}};
    return ws;
  }
  const exportMode=kind==="export";
  const fields=fieldCatalog().filter(c=>c.group&&!c.derived&&(kind==="all"||exportMode||kind==="retail"&&["actual","target"].includes(c.group)||kind===c.group));
  const raw=exportMode?data.records.map(row=>[storeNameFor(data,row),data.stores.find(s=>s.id===row.store).type,row.month,
    ...fields.map(c=>!hasGroup(row,c.group)||row[c.group][c.id]===undefined?null:c.unit==="%"?row[c.group][c.id]/100:row[c.group][c.id])]):[];
  const ws=add("月报数据",[...baseHeaders,...fields.map(f=>f.title)],exportMode?raw:[]);
  ws.views=[{state:"frozen",xSplit:3,ySplit:1}];
  fields.forEach((c,i)=>{
    const col=ws.getColumn(i+4);
    if(c.unit==="%")col.numFmt="0.00%";
    else if(c.id!=="evidence")col.numFmt=c.def?.[3]===1?"#,##0":"#,##0.00";
    if(c.optional) ws.getCell(1,i+4).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF55798B"}};
  });
  if (!exportMode){
    for(let i=2;i<=101;i++){
      ws.getCell(i,2).dataValidation={type:"list",allowBlank:true,formulae:['"'+Object.keys(storeTypes).join(",")+'"'],showErrorMessage:true,error:"请从列表选择店型"};
      ws.getCell(i,3).numFmt="@";
      for(let j=1;j<=fields.length+3;j++){
        const cell=ws.getCell(i,j);
        cell.font={color:{argb:"FF245BA8"}};
        if(i%2===0) cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:tint}};
        const c=fields[j-4];
        if(c?.def) cell.dataValidation={type:c.def[3]===1?"whole":"decimal",operator:"between",allowBlank:true,formulae:[c.def[5]??0,c.unit==="%"?1:c.def[4]??1e12],showErrorMessage:true,error:"请填写有效数值。百分数请带 %。"};
      }
    }
    const guide=add("填写说明",["项目","填写方法"],[
      ["每行一店一月","在月报数据中填写，月份例如 2026-11。新门店请选择店型。"],
      ["金额与比例","金额单位为元，输入百分数时请带 %，例如 18%。无发生额填 0。"],
      ["可选模块","整组留空会跳过该组，已填模块需填齐必填项。选填列留空保留旧值。"],
      ["导入前核对","保存为 .xlsx 后直接上传。蓝色文字为输入值。请勿合并表头。"],
      ...fields.map(c=>[c.title,c.optional?"选填":fieldGroups[c.group][0]+"模块必填 · "+c.unit])
    ]);
    guide.getColumn(1).width=49;guide.getColumn(2).width=90;
    return wb;
  }
  const records=data.records.filter(r=>hasGroup(r,"actual"));
  const rowName=r=>[storeNameFor(data,r),r.month];
  const groups=[...new Set(records.map(r=>r.month))].sort().map(month=>{
    const rows=records.filter(r=>r.month===month),a=retailSummary(rows);
    return [month,rows.length,a.sales,a.cost,a.gross,a.expenses,a.profit,a.margin,a.profitRate];
  });
  const total=add("集团经营总览",["月份","已报门店","销售额","销售成本","毛利额","费用","经营利润","毛利率","利润率"],groups,green);
  groups.forEach((g,i)=>{
    const n=i+2;
    for(const [k,formula] of [[5,"C"+n+"-D"+n],[7,"E"+n+"-F"+n],[8,"E"+n+"/C"+n],[9,"G"+n+"/C"+n]]){
      if(g[k-1]!=null)total.getCell(n,k).value={formula,result:g[k-1]};
    }
  });
  const addReport=(name,heads,fn)=>add(name,["门店","月份",...heads],records.map(r=>{
    const v=fn(r,retail(r.actual));return v?[...rowName(r),...v]:null;
  }).filter(Boolean),green);
  addReport("门店经营对标",["销售额","毛利额","经营利润","目标利润","利润差额"],(r,a)=>{
    const t=hasGroup(r,"target")?retail(r.target):null;return [a.sales,a.gross,a.profit,t?.profit,t?a.profit-t.profit:null];
  });
  addReport("零售经营分析",["进店量","成交单数","成交件数","组均单数","件单价","连带率","客单价","毛利率","费用率"],(r,a)=>[a.visits,a.orders,a.units,a.conversion,a.unitPrice,a.attachment,a.atv,a.margin,a.expenseRate]);
  addReport("利润差异归因",["进店量贡献","组均单数贡献","件单价贡献","连带率贡献","毛利率贡献","费用贡献","零销售成本调整"],(r,a)=>hasGroup(r,"target")?retailGap(a,retail(r.target)).map(g=>g.value):null);
  addReport("黄金经营结构",["新品毛利","换新毛利","黄金毛利","资金成本","经营利润","敞口损益"],(r,a)=>{
    if(!hasGroup(r,"gold"))return;const g=gold(r.gold,a.expenses);return [g.fresh,g.trade,g.gramGross,g.carry,g.operating,g.capital];
  });
  addReport("风险监测",["评级","年化ROI","现金安全天数","安全边际率","人才流失风险分"],r=>{
    if(!ready(r,"gold","risk"))return;const v=risk(r,r.month,data.stores.find(s=>s.id===r.store).type);return [v.grade,v.roi,v.cashDays,v.safety,v.talent];
  });
  addReport("竞品分析",["我方实付","竞品实付","PCI","份额","威胁度","预计毛利影响"],(r,a)=>{
    if(!ready(r,"gold","competition"))return;const c=competition(r.competition,gold(r.gold,a.expenses),r.gold.buyback);
    return [c.ourPaid,c.theirPaid,c.pci,c.share,c.tpi,c.profitImpact];
  });
  add("管理行动",["门店","月份","事项","责任人","截止","状态","指标","结果"],data.tasks.map(t=>[...rowName(t),t.title,t.owner,t.due,t.status,t.metric,t.result]),green);
  wb.worksheets.slice(1).forEach(s=>s.eachRow((row,i)=>{
    if(i===1)return;
    row.eachCell(c=>{
      if(typeof c.value==="number"||c.value?.formula)c.numFmt=/^(毛利率|利润率|成交率|费用率|年化ROI|安全边际率|份额)$/.test(s.getCell(1,c.col).value)?"0.00%":"#,##0.00;[Red](#,##0.00);0";
      if(i%2===0)c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF1F6FB"}};
    });
  }));
  return wb;
}
function storeNameFor(data,r){return data.stores.find(s=>s.id===r.store).name;}

// Known model layouts. Read the workbook's saved values only, never execute Excel formulas.
function modelChoices(w){
  const has=(...names)=>names.every(n=>w.getWorksheet(n));
  const items=[];
  if(has("03_经营计算器","04_月度仪表盘","07_门店对标"))items.push(["benchmark","零售 · 门店对标"],["dashboard","零售 · 月度仪表盘"],["calculator","零售 · 经营计算器"]);
  if(has("01_克毛利引擎","03_换新漏斗","04_敞口与资金","05_经营合并损益"))items.push(["gold","黄金 · 价格、交付与资金"]);
  if(has("01_ROI引擎","02_周转与现金","04_人才流失","05_风险仪表盘"))items.push(["risk","风险 · 资本、现金与人才"]);
  if(has("01_情报采集单","02_价格翻译表","03_份额与四因子","04_威胁度与对手反应","05_应战测算器"))items.push(["competition","竞品 · 价格、商圈与威胁"]);
  return items;
}
function modelDraft(w,kind){
  const get=(id,address)=>{
    const sheet=w.worksheets.find(s=>s.name.startsWith(id+"_"));
    const v=rawCell(sheet.getCell(address));
    return typeof v==="number"?v:v===""?"":String(v);
  };
  const read=ref=>{
    if (!ref)return "";
    const [s,cell,factor]=ref.split(":");
    const v=get(s,cell);
    return typeof v==="number"?String(roundSheet(v*Number(factor||1))):v;
  };
  const check=(s,cell,label)=>{
    if(!String(get(s,cell)).includes(label))throw Error("原表布局已变更，请改用工作表匹配。");
  };
  const rows=[],fields=fieldCatalog();
  const add=(n,obj)=>rows.push({n,obj:{"门店":"","店型":"","月份":"",...obj}});
  const from=(group,ids,values)=>Object.fromEntries(ids.split(" ").map((k,i)=>[group+"."+k,values[i]??""]));
  const indicators="visits conversion unitPrice attachment margin expenses";
  let note="";
  if(kind==="benchmark"){
    check("07","A4","门店");check("07","G4","万元");
    const sheet=w.getWorksheet("07_门店对标");
    for(let n=5;n<=sheet.rowCount;n++){
      const name=get("07","A"+n);
      if(!name || /合计|均值|汇总|总计/.test(name))continue;
      add(n,{"门店":String(name),...from("actual",indicators+" sales gross profit",Array.from("BCDEFGHIJ",(c,i)=>read("07:"+c+n+([1,4].includes(i)?":100":i>=5?":10000":""))))});
    }
    note="跳过合计行。只导入实际经营指标，单独的目标利润无法还原整套目标。";
  }else if(kind==="calculator"||kind==="dashboard"){
    const calc=kind==="calculator";
    check(calc?"03":"04","A5","进店");
    const basis=(group,letter)=>from(group,indicators,Array.from({length:6},(_,i)=>read((calc?"03":"04")+":"+letter+(5+i)+([1,4].includes(i)?":100":i===5?":10000":""))));
    add(5,calc?{...basis("actual","B"),...from("actual","fixedRate area inventory",["03:B11:100","03:B12","03:B14"].map(read))}:{...basis("actual","D"),...basis("target","C")});
    note=calc?"按计算器参数模拟，门店编制不等同于在岗人数。":"实际与目标分别测算，原表管理动作不自动登记。";
  }else{
    let refs=[];
    if(kind==="gold"){
      check("01","A5","基础金价"); check("04","A5","黄金库存");check("03","A28","抵扣");
      refs=["01:B5","04:C12","01:B6","01:B7","01:B8","01:B27","01:B28","03:C28","01:B11","01:B9","01:B10",null,"05:C10",null,"04:C7","04:C10:100","04:C5","04:C15:100"];
      note="期末金价来自情景值，库存克重为折算值。请核对并补填质量成本、服务贡献。";
    }else if(kind==="risk"){
      check("01","A5","预算金价");check("02","A6","现金");check("04","A7","核心员工");
      refs=["01:B5","01:B8","01:B9","01:B10","02:B16","02:B20","02:B5","02:B6",null,"05:B9:100","04:B7","04:B10","04:B11","04:B12","04:B13","04:B14:100","04:B16","04:B17","04:B18:100","04:B20",...Array.from({length:6},(_,i)=>"04:C"+(27+i))];
      note="月现金支出按月费用减折旧计算。风险评估还需同店同月的零售和黄金填报。";
    }else if(kind==="competition"){
      check("02","A5","我方");check("03","A5","客流");check("04","A5","价差");
      refs=["02:B5","02:B6","02:B7","02:B8","02:B9","02:B10","02:B12","03:C5","03:D5:100","03:E5","03:C6","03:D6","03:E6","03:D7:100","03:D16:100","05:B11","01:G24:100",...Array.from({length:5},(_,i)=>"04:C"+(5+i))];
      note="提取竞品 A，弹性取绝对值。请核对并补填情报证据，竞品测算还需要零售和黄金数据。";
    }else throw Error("未识别模型。");
    const values=refs.map(read);
    if(kind==="risk" && [get("01","B17"),get("02","B7")].every(Number.isFinite))values[8]=String(roundSheet(get("01","B17")-get("02","B7")));
    if(kind==="competition"&&values[15]!==""&&Number.isFinite(+values[15]))values[15]=String(Math.abs(+values[15]));
    const obj=Object.fromEntries(fieldGroups[kind][1].map(([id],i)=>[kind+"."+id,values[i]]));
    if(kind==="competition")obj["competition.evidence"]="";
    add(1,obj);
  }
  const keys=fields.filter(c=>rows.some(r=>Object.hasOwn(r.obj,c.key))).map(c=>c.key);
  return {keys,rows,note,model:kind};
}

function estimateInputs(values,group,issues,notes) {
  const label=fieldGroups[group][0];
  const isDerived=["conversion","unitPrice","attachment","margin"].some(id=>values[id]!=null);
  if(!isDerived)return false;
  const approximate=["orders","units","sales","cost"].some(id=>values[id]==null);
  if(!approximate){
    const result=retail(values);
    for(const k of ["conversion","margin","unitPrice","attachment"])if(values[k]!=null&&(!Number.isFinite(result[k])||Math.abs(result[k]*(["conversion","margin"].includes(k)?100:1)-values[k])>.011))notes.push(label+"的"+metricSpecs[k][0]+"与原始数据不符，以原始数据为准");
    return false;
  }
  const {visits,conversion,unitPrice,attachment,margin}=values;
  if(![visits,conversion,unitPrice,attachment,margin].every(Number.isFinite)||conversion<0||conversion>100||attachment<1||margin>100||unitPrice<0){
    issues.push(label+"指标模式需进店量、成交率（0–100%）、件单价、连带率（≥1）、毛利率（≤100%）");return true;
  }
  const sales=visits*conversion/100*unitPrice*attachment;
  if(values.sales!=null && Math.abs(values.sales-sales)>.02)notes.push("销售额与指标乘积不一致，采用已填销售额");
  values.orders??=Math.round(visits*conversion/100);
  values.units??=Math.round(visits*conversion/100*attachment);
  values.sales??=sales;
  values.cost??=values.sales*(1-margin/100);
  return true;
}
function checkDraft(source,draft){
  const next=JSON.parse(JSON.stringify(source)),changes=[],seen=new Set(),errors=[],warnings=[];
  const catalog=fieldCatalog(),ids=new Map(catalog.map(c=>[c.key,c]));
  let estimated=false;
  for(const {n,obj} of draft.rows){
    const issues=[],notes=[];
    const name=obj["门店"]?.trim(),type=obj["店型"]?.trim(),month=valueInUnits(obj["月份"],ids.get("月份"));
    if(!name||name.length>60)issues.push("请填写门店名称（最多60字）");
    if(!monthValid(month))issues.push("请填写月份，如 2026-11");
    const matches=next.stores.filter(s=>s.name===name);
    let store=matches[0];
    if(matches.length>1)issues.push("存在同名门店，请先核对档案");
    if(!store){
      if(!Object.hasOwn(storeTypes,type))issues.push("新门店请选择店型");
      else if(name){
        if(next.stores.some(s=>s.name.replace(/\s|店$/g,"")===name.replace(/\s|店$/g,"")))notes.push("有近似店名，将新建门店，请核对");
        store={id:newId(),name,type};next.stores.push(store);
      }
    }else if(type&&store.type!==type)issues.push("店型与现有档案不符");
    const key=JSON.stringify([name,month]);
    if(seen.has(key))issues.push("文件内同店同月重复");
    seen.add(key);
    let row=store&&next.records.find(r=>r.store===store.id&&r.month===month);
    const action=row?"更新":"新增";
    if(!row){row={store:store?.id,month,...emptyRecord(),included:[]};next.records.push(row);}
    const names=[];
    for(const group of Object.keys(fieldGroups)){
      const vals={};
      for(const k of draft.keys){
        const c=ids.get(k);
        if(c?.group!==group)continue;
        const v=valueInUnits(obj[k],c);
        if(v==="")continue;
        if(c.id==="evidence")vals[c.id]=v;
        else if(!Number.isFinite(Number(v)))issues.push(c.title+" 应为数字");
        else vals[c.id]=Number(v);
      }
      if(!Object.keys(vals).length)continue;
      if(["actual","target"].includes(group)){
        if(estimateInputs(vals,group,issues,notes))estimated=true;
        if(vals.expenses!=null){
          if(vals.fixedRate!=null && (vals.fixedRate<0||vals.fixedRate>100))issues.push("固定费用占比应在 0–100% 内");
          if(vals.fixed==null && vals.variable==null){
            if(vals.fixedRate==null){estimated=true;notes.push("无费用拆分，仅试算时将费用暂列固定项");}
            vals.fixed=vals.expenses*(vals.fixedRate??100)/100;
          }
          vals.fixed??=vals.expenses-vals.variable;
          vals.variable??=vals.expenses-vals.fixed;
          if(Math.abs(vals.fixed+vals.variable-vals.expenses)>.01)issues.push("费用合计与分类不一致");
        }
        const result=retail(vals);
        for(const [k,title] of [["gross","毛利额"],["profit","利润额"]])if(vals[k]!=null&&Math.abs(result[k]-vals[k])>.02)notes.push(title+"与复算不符，将按成本和费用重算");
      }
      const missing=fieldGroups[group][1].filter(([id])=>vals[id]==null).map(f=>f[1]);
      if(missing.length)issues.push(fieldGroups[group][0]+"缺少"+missing.join("、"));
      else{
        const v=row[group];
        for(const [id] of [...fieldGroups[group][1],...(["actual","target"].includes(group)?retailExtras:[])])if(vals[id]!=null)v[id]=roundSheet(vals[id]);
        if(vals.evidence)v.evidence=vals.evidence;
        try{validateGroup(group,v);}catch(e){issues.push(e.message);}
        if(row.included&&!row.included.includes(group))row.included.push(group);
        names.push(fieldGroups[group][0]);
      }
    }
    if(!names.length&&!issues.length)issues.push("请填写至少一个模块");
    if(!hasGroup(row,"actual"))notes.push("缺少同月经营实际，暂不计入集团总览");
    if((hasGroup(row,"risk")||hasGroup(row,"competition"))&&!hasGroup(row,"gold"))notes.push("需补录黄金数据才能完成专项测算");
    if(issues.length)errors.push({n,text:issues.join(" · ")});
    if(notes.length)warnings.push({n,text:[...new Set(notes)].join(" · ")});
    changes.push([name,month,action,names.join("、")]);
  }
  if(!changes.length)errors.push({n:0,text:"没有可导入的数据"});
  if(!errors.length)validateWorkspace(next);
  return {next,changes,month:changes.map(r=>r[1]).sort().at(-1),errors,warnings,estimated};
}
