"use strict";

const scopeKinds={month:"月度",quarter:"季度",year:"年度",range:"自定义区间"};
const scopeModes={both:"经营实际与目标",actual:"经营实际",target:"经营目标"};
const reportMonth=r=>r?.scope?.kind==="month"?r.scope.end.slice(0,7):"";
const reportKey=r=>JSON.stringify([r.file,r.scope?.start,r.scope?.end,r.scope?.mode]);
const scopeName=r=>!r.scope?"待确认周期":(!r.scope.calendar&&r.scope.kind!=="range"?"原自然期 · ":"")+(reportMonth(r)||r.scope.start+" 至 "+r.scope.end)+" · "+scopeModes[r.scope.mode];
const dateOK=d=>typeof d==="string"&&validDate(d)&&d.slice(0,4)>="1900"&&d.slice(0,4)<="9999";
const lastDay=m=>m+"-"+new Date(+m.slice(0,4),+m.slice(5),0).getDate();
function detectPeriod(file){
  const dates=Array.from(file.matchAll(/(?<!\d)(\d{4}|\d{2})[年.\/-](\d{1,2})[月.\/-](\d{1,2})(?!\d)/g),
    ([,y,m,d])=>(y.length===2?"20"+y:y)+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0")).filter(dateOK);
  const month=file.match(/(?<!\d)(\d{4})[年.\/-]?(0?[1-9]|1[0-2])(?!\d)/);
  const start=dates[0],end=dates[1];
  if(end&&start<=end)return {start,end,kind:start===previousMonth(end.slice(0,7))+"-26"&&end.endsWith("-25")?"month":"range"};
  const m=(start?businessMonth(start):"")||(month?month[1]+"-"+month[2].padStart(2,"0"):"");
  return {kind:"month",start:m?previousMonth(m)+"-26":"",end:m?m+"-25":""};
}
function scopeDraft(report){
  const hint=detectPeriod(report.file);
  const month=hint.kind==="month"?hint.end.slice(0,7):hint.start?businessMonth(hint.start):"";
  return {kind:hint.kind,mode:"both",month,year:(month||selection.month).slice(0,4),
    quarter:Math.ceil(Number((month||selection.month).slice(5))/3),start:hint.start,end:hint.end,
    type:"",types:{},action:"auto",orders:false,update:false,confirm:false,hint};
}
function scopeDates(d){
  if(d.kind==="range")return [d.start,d.end];
  if(d.kind==="month")return monthValid(d.month)?[previousMonth(d.month)+"-26",d.month+"-25"]:["",""];
  const q=d.kind==="quarter",pad=n=>String(n).padStart(2,"0");
  return [previousMonth(d.year+"-"+pad(q?d.quarter*3-2:1))+"-26",d.year+"-"+pad(q?d.quarter*3:12)+"-25"];
}
function validateScope(s){
  if(!Object.hasOwn(scopeKinds,s?.kind)||!Object.hasOwn(scopeModes,s.mode)||!dateOK(s.start)||!dateOK(s.end)||s.start>s.end||
      typeof s.orders!=="boolean")throw Error("请选择有效的统计周期，结束日期不能早于开始日期。");
  if(!s.calendar&&s.kind!=="range"&&s.start.endsWith("-01")&&s.end===lastDay(s.end.slice(0,7))){
    const m=s.start.slice(0,7),n=s.end.slice(0,7);
    if(s.kind==="month"?m===n:m.slice(0,4)===n.slice(0,4)&&(s.kind==="year"?m.endsWith("01")&&n.endsWith("12"):+n.slice(5)%3===0&&+n.slice(5)- +m.slice(5)===2))return;
  }
  const month=s.end.slice(0,7);
  const [start,end]=scopeDates({...s,month,year:month.slice(0,4),quarter:Math.ceil(Number(month.slice(5))/3)});
  if(s.start!==start||s.end!==end)throw Error("报表日期与统计周期不一致。");
}
function scopeFields(d){
  const select=(k,title,opts)=>`<label>${title}<select data-scope-field="${k}">${Object.entries(opts).map(([v,t])=>optionX(v,t,String(d[k]))).join("")}</select></label>`;
  const input=(k,title,type)=>`<label>${title}<input type="${type}" data-scope-field="${k}" value="${esc(d[k])}" ${type==="number"?'min="1900" max="9999"':""}></label>`;
  const check=(k,t)=>`<label><input type="checkbox" data-scope-field="${k}" ${d[k]?"checked":""}>${t}</label>`;
  const monthly=d.kind==="month",hint=d.hint;
  const known=new Set(state.stores.map(s=>s.name));
  const added=monthly?session.pending.ops.rows.map((r,i)=>({name:r.name,i})).filter(r=>!known.has(r.name)):[];
  const newCount=added.length;
  const overrides=newCount>1?`<details class="scope-types"><summary>逐店调整店型</summary><div class="x-controls">${added.map(({name,i})=>
    `<label>${esc(name)}<select data-type-index="${i}">${optionX("","沿用批量店型",d.types[i])+Object.keys(storeTypes).map(t=>optionX(t,t,d.types[i])).join("")}</select></label>`).join("")}</div></details>`:"";
  const dateFields=monthly?input("month","归属月份","month"):d.kind==="range"?input("start","开始日期","date")+input("end","结束日期","date"):
    input("year","年份","number")+(d.kind==="quarter"?select("quarter","季度",{1:"第一季度",2:"第二季度",3:"第三季度",4:"第四季度"}):"");
  return `<section class="scope-fields">
    <div class="x-controls">${select("kind","统计周期",scopeKinds)}${dateFields}${select("mode","模型取数",scopeModes)}${select("action","导入方式",{auto:"自动匹配",create:"仅新增",replace:"仅更新已有表"})}
    ${newCount?select("type","新门店店型 · "+newCount+" 家",{"":"请选择",...Object.fromEntries(Object.keys(storeTypes).map(t=>[t,t]))}):""}</div>
    ${overrides}<p class="x-tip">${hint.start?"文件名推测 "+hint.start+" 至 "+hint.end+"。":""}${monthly?"经营月为上月 26 日至本月 25 日。进店、成交按组统计，开单数须来自销售明细。":"保留整段数据，仅做区间统计，不拆分或写入单月模型。"}</p>
    <div class="scope-checks">
    ${monthly?check("update","允许用原表匹配字段更新已填月报"):""}
    ${monthly&&hint.kind==="range"?check("confirm","已核实文件内容仅为所选单月，忽略文件名区间"):""}</div>
    <div id="scope-status" class="x-tip">${scopeStatus(d)}</div></section>`;
}
function scopeStatus(d){
  const [start,end]=scopeDates(d);
  if(!dateOK(start)||!dateOK(end))return "请先选择归属周期。";
  const dates=start+" 至 "+end+" · ";
  const key=reportKey({file:session.pending.ops.file,scope:{start,end,mode:d.mode}});
  const replacing=state.periodData?.reports.some(r=>r!==session.original&&reportKey(r)===key);
  if(replacing&&d.action==="create")return "同周期报表已存在，请切换为更新或更改统计周期。";
  if(!replacing&&d.action==="replace")return "未找到同名、同周期、同口径的报表，请核对或选择新增。";
  if(!replacing)return dates+"新增经营表 · 按文件名、周期和取数口径分别保存。";
  return dates+"更新同文件、同周期、同口径的经营表 · 已填月报"+(d.update&&d.kind==="month"?"同步更新匹配字段":"保持原值")+"。";
}
function scopeChange(el){
  const d=session.scopeDraft,k=el.dataset.scopeField;
  d[k]=el.type==="checkbox"?el.checked:el.value;
  if(k==="kind"||k==="mode"){d.confirm=false;showPeriod();}
  else {
    if(k==="month"){d.confirm=false;const box=$('[data-scope-field="confirm"]');if(box)box.checked=false;}
    $("#scope-status").textContent=scopeStatus(d);
  }
}
function reportDraft(source,report,group){
  const s=report.scope;
  if(!s||s.kind!=="month"||s.mode==="target"&&group!=="target"||s.mode==="actual"&&group==="target")return {};
  const values={...source.inputs?.[group]};
  if(group==="actual"){
    if(source.visits!=null)values.visits=source.visits;
    // 成交组数与开单数独立保存。
  }
  if(group==="target"&&source.visitPlan!=null)values.visits=source.visitPlan;
  return values;
}
const reportIndices=new WeakMap();
function linkedReport(workspace,store,month,group){
  for(const report of workspace.periodData?.reports||[]){
    if(reportMonth(report)!==month)continue;
    if(!reportIndices.has(report))reportIndices.set(report,new Map(report.rows.map(r=>[r.storeId,r])));
    const row=reportIndices.get(report).get(store);
    if(row&&!(report.scope.mode==="target"&&group!=="target")&&!(report.scope.mode==="actual"&&group==="target"))
      return {row,report,values:reportDraft(row,report,group)};
  }
  return null;
}
function linkReport(source,pending,d,original,time){
  const next={...source,stores:[...source.stores],records:[...source.records]};
  const existing=source.periodData;
  const base=original?{...existing,reports:existing.reports.filter(r=>r!==original)}:existing;
  if(!pending.ops){next.periodData=mergePeriods(base,pending,time);return next;}
  const [start,end]=scopeDates(d);
  const scope={kind:d.kind,mode:d.mode,start,end,orders:false,calendar:"26-25"};
  validateScope(scope);
  if(d.kind==="month"&&d.hint.kind==="range"&&!d.confirm)throw Error("文件名包含日期区间，请核对数据确属所选单月后再勾选确认。");
  const ops={...pending.ops,scope,rows:pending.ops.rows.map(r=>({...r}))};
  const exists=base?.reports.some(r=>reportKey(r)===reportKey(ops));
  if(exists&&d.action==="create")throw Error("同名、同周期、同口径的报表已存在。");
  if(!exists&&d.action==="replace")throw Error("未找到可更新的同名、同周期、同口径报表。");
  const month=reportMonth(ops);
  if(month){
    const other=(base?.reports||[]).filter(r=>reportMonth(r)===month&&reportKey(r)!==reportKey(ops)&&
      (scope.mode==="both"||r.scope.mode==="both"||r.scope.mode===scope.mode));
    const conflicts=new Set(other.flatMap(r=>r.rows.map(row=>row.storeId)));
    const byName=new Map();
    for(const s of next.stores)byName.set(s.name,[...(byName.get(s.name)||[]),s]);
    for(const [index,row] of ops.rows.entries()){
      const stores=byName.get(row.name)||[];
      if(stores.length>1)throw Error("存在重名档案，请先核对门店："+row.name);
      let store=stores[0];
      if(!store){
        const type=d.types?.[index]||d.type;
        if(!Object.hasOwn(storeTypes,type))throw Error("请选择新增门店的店型，已有档案沿用原店型。");
        store={id:newId(),name:row.name,type};
        next.stores.push(store);
      }
      row.storeId=store.id;
      if(conflicts.has(store.id))throw Error(row.name+" 已有同月同口径经营表。请使用原文件名更新，或先移除旧经营表。");
      const idx=next.records.findIndex(r=>r.store===store.id&&r.month===month);
      const old=next.records[idx];
      const record=old?{...old,included:old.included?[...old.included]:undefined}:{store:store.id,month,...emptyRecord(),included:[]};
      let changed=false;
      for(const group of Object.keys(fieldGroups)){
        const mapped=reportDraft(row,ops,group);
        if(!Object.keys(mapped).length)continue;
        const filled=old&&hasGroup(old,group);
        if(filled&&!d.update)continue;
        const values={...(filled?old[group]:{}),...mapped};
        if(!fieldGroups[group][1].every(([k])=>Number.isFinite(values[k])))continue;
        if(group==="competition")values.evidence??="";
        try{validateGroup(group,values);}catch(e){throw Error(row.name+" · "+e.message);}
        record[group]=values;
        if(!filled)record.included.push(group);
        changed=true;
      }
      if(changed){if(old)next.records[idx]=record;else next.records.push(record);}
    }
  }
  next.periodData=mergePeriods(base,{...pending,ops},time);
  return validateWorkspace(next);
}

// Optional model columns can be appended to the original report. Only explicit
// base fields are accepted. Online conversion revenue is never total sales.
function reportColumns(row,headers,schema){
  const catalog=fieldCatalog().filter(c=>c.group&&!c.derived);
  const columns=[],used=new Set();
  for(const [name,index] of headers){
    if(!name||Object.values(schema).includes(name))continue;
    const label=String(rawCell(row.getCell(index)));
    const key=matchColumn(label.replace(/[(（]万[)）]/,"万元"));
    const field=catalog.find(c=>c.key===key);
    if(!field||field.id==="visits")continue;
    if(used.has(key))throw Error("模型补充列重复："+label);
    used.add(key);
    columns.push({index,field,tenK:/万元|[(（]万[)）]/.test(label)});
  }
  return columns;
}
function reportInputs(row,columns){
  const inputs={};
  for(const {index,field,tenK} of columns){
    const cell=row.getCell(index);
    let raw=rawCell(cell);
    if(typeof raw==="number"&&cell.numFmt?.includes("%"))raw=roundSheet(raw*100)+"%";
    const text=valueInUnits(raw,field,tenK);
    if(text==="")continue;
    const val=field.id==="evidence"?text:Number(text);
    if(!validInput(field,val))throw Error("第 "+row.number+" 行的"+field.title+"无效。");
    (inputs[field.group]??={})[field.id]=val;
  }
  return inputs;
}
function validInput(field,v){
  if(field.id==="evidence")return validText(v,250,true);
  const [,,,step,max=1e12,min=0]=field.def;
  return Number.isFinite(v)&&v>=min&&v<=max&&(step!==1||Number.isInteger(v));
}
function validateInputs(inputs){
  const catalog=fieldCatalog().filter(c=>c.group&&!c.derived);
  for(const [group,values] of Object.entries(inputs)){
    if(!Object.hasOwn(fieldGroups,group))throw Error("模型输入分组无效。");
    for(const [key,v] of Object.entries(values)){
      const field=catalog.find(c=>c.id===key&&c.group===group);
      if(!field||!validInput(field,v))throw Error("经营表补充字段无效。");
    }
  }
}
function monthlyInputs(store,month,group,record){
  const source=linkedReport(state,store,month,group);
  const filled=!!record&&hasGroup(record,group);
  const values=filled?record[group]:source?.values||{};
  const missing=fieldGroups[group][1].filter(([k])=>!Number.isFinite(values[k])).map(f=>f[1]);
  return {source,values,filled,missing};
}
function linkedForm(group,data){
  const row=selectedMonthlyRecord();
  const input=monthlyInputs(selection.store,selection.month,group,row);
  if(!input.source&&!linkedReport(state,selection.store,selection.month,"actual")&&
     !linkedReport(state,selection.store,selection.month,"target"))return {data,note:""};
  const from=input.source?.report.file;
  const info=input.filled?"已采用本月保存值。":input.missing.length?"尚缺 "+input.missing.join("、")+"。":"保存后参与核算。";
  return {data:{...data,[group]:input.values},note:`<p class="x-note">${from?"关联经营表 · "+esc(from)+"　":""}${info}</p>`};
}
function periodRows(report,area){
  const directory=new Map((report.directory||state.periodData?.people)?.rows.map(r=>[r.name,r.area]));
  return report.rows.filter(r=>!area||directory.get(r.name)===area);
}
function linkStatus(store,month,model){
  const row=state.records.find(r=>r.store===store&&r.month===month);
  const required=model==="target"?["target"]:models[model].required;
  const parts=required.map(group=>({...monthlyInputs(store,month,group,row),group}));
  const count=required.reduce((t,g)=>t+fieldGroups[g][1].length,0);
  const missing=parts.flatMap(v=>v.missing);
  const next=parts.find(p=>!p.filled)?.group;
  return {row,next,count,done:count-missing.length,missing,parts};
}
function reportSummary(report,key){
  const month=reportMonth(report);
  if(!month){
    const t=report.scope?scopeName(report):"历史经营表 · 尚未设置周期";
    return part(t,report.scope?"已按原表汇总。财务模型需导入独立经营月，区间数据不拆分。":"确认统计周期后，可以关联对应月份的模型。",report.scope?"":buttonX("assign-"+key,"设置周期",true));
  }
  const rows=periodRows(report,periodBoard.area);
  const choices=[...Object.keys(models),"target"];
  const cards=choices.map(k=>{
    const stats=rows.map(r=>linkStatus(r.storeId,month,k));
    const done=stats.reduce((n,v)=>n+v.done,0),count=stats.reduce((n,v)=>n+v.count,0);
    const n=stats.filter(v=>!v.next).length;
    return `<button type="button" class="link-stat" data-x="check-${k}">
      <span>${models[k]?.name||"经营目标"} ${icon("arrow")}</span>
      <strong>${pct(divide(done,count))}</strong><progress max="${count||1}" value="${done}"></progress>
      <small>${n} / ${rows.length} 家已填齐</small></button>`;
  }).join("");
  return `<section class="card pane link-overview"><div class="section-head"><div><h2>${esc(scopeName(report))}</h2>
    <p>模型必填项完成度 · 点击查看缺项、补录或核对结果。已填月报优先，原表净毛利与模型经营利润分开统计。</p></div>${buttonX("to-month","查看月报")}</div>
    <div class="link-cards">${cards}</div>${reportTrend(report,rows)}</section>`;
}
function showLinkStatus(key){
  const report=periodBoard.pair.ops,month=reportMonth(report);
  const rows=periodRows(report,periodBoard.area);
  const body=rows.map(r=>{
    const {row,next,done,count,parts}=linkStatus(r.storeId,month,key);
    const a=retail(parts[0].values);
    let metric="—";
    if(key==="retail"||key==="target"){
      const labels=[["进店",fmt(a.visits)],["组均单数",fmt(a.conversion)],["毛利",money(a.gross)],["利润",money(a.profit)]];
      metric=labels.filter(([,v])=>v!=="—").map(([k,v])=>k+" "+v).join(" · ")||"—";
    }else if(!next){
      const g=gold(row.gold,a.expenses);
      if(key==="gold")metric="经营利润 "+money(g.operating);
      if(key==="risk")metric="年化 ROI "+pct(risk(row,month,state.stores.find(s=>s.id===r.store).type).roi);
      if(key==="competition")metric="实付价差 "+money(competition(row.competition,g,row.gold.buyback).gap);
    }
    const missing=parts.filter(v=>v.missing.length).map(v=>fieldGroups[v.group][0]+" · "+v.missing.join("、")).join("；");
    const action=next||key==="target"?`<button class="text-button" data-x="fill-store" data-unit="${esc(r.storeId)}" data-scope="${next||"target"}">${next?"补录"+fieldGroups[next][0]:"查看目标"}</button>`:
      `<button class="text-button" data-x="linked-result" data-unit="${esc(r.storeId)}" data-model="${key}">查看结果</button>`;
    return [esc(r.name),done+" / "+count,metric,missing?`<details><summary>${count-done} 项待补</summary><small>${missing}</small></details>`:badge("green","已填齐"),action];
  });
  sheetWindow(month+" · "+(models[key]?.name||"经营目标"),`<p class="x-tip">按同店同月计算。仅显示已有数据可核算的指标，展开待补项查看全部字段。</p><div class="x-table link-table">${table(["门店","已填字段","当前可算指标","缺失明细","操作"],body)}</div>`,buttonX("close","关闭"));
}
function reportTrend(report,rows){
  const month=reportMonth(report),ids=new Set(rows.map(r=>r.storeId));
  const target=report.scope.mode==="target",metric=target?"plan":"net";
  const byMonth=new Map();
  for(const r of state.periodData.reports){
    const m=reportMonth(r);
    if(!m||m>month||(target?r.scope.mode==="actual":r.scope.mode==="target"))continue;
    if(!byMonth.has(m))byMonth.set(m,new Map());
    for(const row of r.rows)if(ids.has(row.storeId))byMonth.get(m).set(row.storeId,row[metric]);
  }
  const totals=new Map();
  for(const [m,data] of byMonth){
    if(ids.size&&data.size===ids.size&&[...data.values()].every(Number.isFinite))totals.set(m,[...data.values()].reduce((v,n)=>v+n,0));
  }
  const months=Array.from({length:12},(_,i)=>previousMonth(month,11-i));
  const max=Math.max(1,...months.map(m=>Math.abs(totals.get(m)||0)));
  const bars=months.map(m=>{
    const v=totals.get(m);
    return `<div><small>${fmt(v)}</small><span><i class="${v<0?"loss":""}" style="height:${Math.abs(v||0)*100/max}%"></i></span><small>${m.slice(2)}</small></div>`;
  }).join("");
  return historyStrip(month,totals,(target?"净任务":"净毛利")+" · 同店",v=>fmt(v)+" 万")+
    `<details class="link-series"><summary>近 12 个月同店趋势 · 万元</summary><p class="x-tip">仅统计所选门店数据齐全的月份。缺失显示 —，年内累计只计有数据的月份。</p><div class="link-bars">${bars}</div></details>`;
}
function monthReports(){
  if(trial||!state.periodData)return "";
  const links=state.periodData.reports.map((r,i)=>reportMonth(r)===selection.month?
    buttonX("saved-"+i,esc(r.file)+" · "+r.rows.length+" 家"):"").filter(Boolean);
  return links.length?part("本月关联经营表","点击查看原表、各模型缺项与补录入口。月报只统计经营实际已填齐的门店。",'<div class="button-row">'+links.join("")+'</div>'):"";
}
function historyStrip(month,totals,label,format){
  const current=totals.get(month);
  const change=offset=>{
    const base=totals.get(previousMonth(month,offset));
    if(!Number.isFinite(current)||!base)return "—";
    const n=(current-base)/Math.abs(base);
    return (n>0?"+":"")+pct(n);
  };
  const months=[...totals.keys()].filter(m=>m.slice(0,4)===month.slice(0,4)&&m<=month).sort();
  const cumulative=months.reduce((v,m)=>v+totals.get(m),0);
  return `<div class="link-history"><b>${label}</b><span>环比 <strong>${change(1)}</strong></span><span>同比 <strong>${change(12)}</strong></span>
    <span>年内累计（${months.length} 个月） <strong>${months.length?format(cumulative):"—"}</strong></span></div>`;
}
function historyPanel(){
  const totals=new Map();
  for(const r of state.records)if(hasGroup(r,"actual")&&r.month<=selection.month)
    totals.set(r.month,(totals.get(r.month)||0)+retail(r.actual).profit);
  return historyStrip(selection.month,totals,"经营利润 · 各月已填门店",money);
}
