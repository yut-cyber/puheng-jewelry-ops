"use strict";

// Keep period totals and the latest directory separate from monthly inputs.
const periodColumns = {
  ops: {name:"店铺名称",visitPlan:"进店任务",visits:"进店量",visitRate:"进店率",offline:"线下成交量",
    dealRate:"成交率",online:"线上成交量",conversions:"转化量",conversionRate:"转化率",
    revenue:"转化额(万)",gross:"转化毛利(万)",plan:"净任务(万)",net:"净毛利(万)",rate:"净完成率",
    rank:"排名",rank2:"排名1",margin:"毛利率"},
  people: {name:"店铺",area:"区域",manager:"店经理",serial:"序号"}
};
function periodNumber(cell,rate){
  const raw=rawCell(cell);
  const text=String(raw).trim().replace(/％/g,"%").replace(/,/g,"");
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(text))return null;
  const percent=text.endsWith("%");
  const n=Number(text.replace("%",""));
  if(!Number.isFinite(n)||percent&&!rate)return null;
  return percent?n/100:n;
}
function periodFile(wb,file){
  // The roster can contain formatting through column XFC. Only inspect the header band.
  const norm=v=>String(v).normalize("NFKC").replace(/\s/g,"").replace(/\(万元\)/g,"(万)");
  for(const sheet of wb.worksheets){
    for(let n=1;n<=Math.min(15,sheet.rowCount);n++){
      const row=sheet.findRow(n);
      if(!row)continue;
      const headers=new Map();
      for(let j=1;j<=Math.min(180,row.cellCount);j++){
        const cell=row.findCell(j);
        if(cell)headers.set(norm(rawCell(cell)),j);
      }
      const has=h=>headers.has(h);
      const kind=["店铺名称","净毛利(万)","净任务(万)","线下成交量","转化量"].every(has)?"ops":
        ["区域","店铺","店经理"].every(has)?"people":null;
      if(!kind)continue;
      const schema=periodColumns[kind],rows=[],seen=new Map();
      const extras=kind==="ops"?reportColumns(row,headers,schema):[];
      const missing=Object.values(schema).filter(h=>!has(h)&&h!=="序号");
      if(missing.length)throw Error("报表缺少列："+missing.join("、"));
      if(sheet.rowCount>10000)throw Error("报表超过 10,000 行，请拆分后预览。");
      let area="",skipped=0;
      for(let i=n+1;i<=sheet.rowCount;i++){
        const line=sheet.findRow(i);
        if(!line)continue;
        const at=k=>line.getCell(headers.get(schema[k]));
        const text=k=>String(rawCell(at(k))).trim();
        const name=text("name");
        if(/^(?:合计|总计|汇总|小计|全区合计|.*小计)$/.test(norm(name))){skipped++;continue;}
        if(kind==="people"&&text("area"))area=text("area");
        if(!name){
          if(kind==="ops"?["visits","plan","net"].some(k=>text(k)):text("manager"))throw Error("第 "+i+" 行缺少店名，请核对原表。");
          continue;
        }
        if(seen.has(name))throw Error("第 "+seen.get(name)+"、"+i+" 行有同名门店，请核对后再预览。");
        seen.set(name,i);
        if(kind==="people"){
          rows.push({name,area,manager:text("manager"),serial:has("序号")?text("serial"):""});
          continue;
        }
        const entry={name};
        if(extras.length)entry.inputs=reportInputs(line,extras);
        for(const key of Object.keys(schema)){
          if(key!=="name")entry[key]=periodNumber(at(key),["visitRate","dealRate","conversionRate","margin","rate"].includes(key));
        }
        // Compute from the two raw amounts, including for workbooks without cached formula values.
        entry.rate=entry.plan>0&&entry.net!=null?entry.net/entry.plan:null;
        rows.push(entry);
      }
      if(!rows.length)throw Error("未找到门店明细。");
      return {kind,file,rows,skipped};
    }
  }
  return null;
}
function periodMatch({ops,people}){
  const directory=new Map(people?.rows.map(r=>[r.name,r]));
  const reports=new Set(ops?.rows.map(r=>r.name));
  const stores=(ops?.rows||[]).map(r=>({...r,...directory.get(r.name),matched:directory.has(r.name)}));
  const roster=(people?.rows||[]).map(r=>({...r,matched:reports.has(r.name)}));
  return {stores,roster,onlyOps:stores.filter(r=>!r.matched),onlyPeople:roster.filter(r=>!r.matched)};
}
function periodTotals(rows){
  const sum=key=>rows.length&&rows.every(r=>Number.isFinite(r[key]))?rows.reduce((t,r)=>t+r[key],0):null;
  const net=sum("net"),plan=sum("plan");
  return {net,plan,rate:plan>0&&net!=null?net/plan:null,visits:sum("visits"),online:sum("online"),
    conversions:sum("conversions"),revenue:sum("revenue"),gross:sum("gross")};
}
function periodBody({pair,view,area},home=false){
  const {ops,people}=pair,both=ops&&people;
  const {stores,roster,onlyOps,onlyPeople}=periodMatch(pair);
  const areas=[...new Set(roster.map(r=>r.area).filter(Boolean))];
  const filtered=rows=>area?rows.filter(r=>r.area===area):rows;
  const results=filtered(stores),directory=filtered(roster);
  const total=periodTotals(results);
  const amount=n=>n==null?"—":fmt(n)+" 万";
  const tile=(label,value)=>`<div><span>${label}</span><strong>${value}</strong></div>`;
  const tabs={};
  if(ops)Object.assign(tabs,{performance:"经营表现",traffic:"客流与成交",online:"线上转化"});
  if(home&&ops)Object.assign(tabs,bizViews);
  if(people)tabs.people="店经理名单";
  if(both)tabs.missing="待核对 "+(onlyOps.length+onlyPeople.length);
  const metric=view==="people"?
    [["名单门店",directory.length+" 家"],["区域",new Set(directory.map(r=>r.area).filter(Boolean)).size+" 个"],["已填店经理",directory.filter(r=>r.manager).length+" 家"],["关联经营表",ops?directory.filter(r=>r.matched).length+" 家":"未选择"]]:
    view==="missing"?[["已匹配",stores.length-onlyOps.length+" 家"],["仅经营表",onlyOps.length+" 家"],["仅名单",onlyPeople.length+" 家"]]:
    view==="online"?[["线上成交量",fmt(total.online)],["转化量",fmt(total.conversions)],["转化额",amount(total.revenue)],["转化毛利",amount(total.gross)]]:
    [["净毛利",amount(total.net)],["净任务",amount(total.plan)],["净完成率",pct(total.rate)],view==="goals"?[total.net>total.plan?"超额":"目标缺口",amount(total.net==null||total.plan==null?null:Math.abs(total.plan-total.net))]:["进店组数",fmt(total.visits)]];
  const org=r=>[esc(r.name),esc(r.area||"—"),esc(r.manager||"—")];
  const label=r=>[esc(r.name),...(people?[esc(r.manager||(r.matched?"—":"待核对"))]:[])];
  const first=["门店",...(people?["店经理"]:[])];
  let heads,rows;
  const detail=Object.hasOwn(bizViews,view)?businessTable(view,results):null;
  if(detail){
    ({heads,rows}=detail);
  }else if(view==="people"){
    heads=["序号","门店","区域","店经理",...(ops?["经营表"]:[])];
    rows=directory.map(r=>[esc(r.serial||"—"),...org(r),...(ops?[r.matched?badge("green","已匹配"):badge("amber","未匹配")]:[])]);
  }else if(view==="missing"){
    heads=["门店","区域","店经理","数据来源"];
    rows=[...onlyOps.map(r=>[...org(r),badge("amber","仅经营表")]),...onlyPeople.map(r=>[...org(r),badge("unknown","仅名单")])];
  }else if(view==="traffic"){
    heads=[...first,"进店任务（组）","进店组数","进店达成率","线下成交组数","成交组率","原表成交率","抖音核销量"];
    rows=results.map(r=>[...label(r),fmt(r.visitPlan),fmt(r.visits),pct(operatingFacts([r]).entry),fmt(r.offline),pct(operatingFacts([r]).deal),pct(r.dealRate),fmt(r.online)]);
  }else if(view==="online"){
    heads=[...first,"抖音核销量","增购量","核销增购率","增购额（万）","增购毛利（万）","每次增购额","每次增购毛利","未增购量","每次核销增购毛利"];
    rows=results.map(r=>[...label(r),fmt(r.online),fmt(r.conversions),pct(operatingFacts([r]).upsell),fmt(r.revenue),fmt(r.gross),money(operatingFacts([r]).perSale),money(operatingFacts([r]).perGain),fmt(operatingFacts([r]).unused),money(operatingFacts([r]).yield)]);
  }else{
    heads=[...first,"净完成率 ↓","净毛利（万）","净任务（万）","毛利率","排名","排名1"];
    const max=results.reduce((v,r)=>Math.max(v,r.rate||0),1);
    const bar=r=>r.rate==null?"—":`<span class="period-meter"><i style="width:${100*Math.max(0,r.rate)/max}%"></i></span>${pct(r.rate)}`;
    rows=[...results].sort((a,b)=>(b.rate??-Infinity)-(a.rate??-Infinity)).map(r=>[...label(r),bar(r),fmt(r.net),fmt(r.plan),pct(r.margin),fmt(r.rank),fmt(r.rank2)]);
  }
  const summary=both?`按店名匹配 ${stores.length-onlyOps.length} 家 · 仅经营表 ${onlyOps.length} 家 · 仅名单 ${onlyPeople.length} 家`:
    ops?"经营表 "+stores.length+" 家 · 添加名单可查看区域和店经理":"名单 "+roster.length+" 家 · 添加经营表可查看经营表现";
  const note=detail?detail.note:view==="online"?"核销增购率＝增购量 ÷ 抖音核销量。增购额及毛利已含在门店业绩中，不重复累计。":view==="traffic"?"成交组率＝线下成交组数 ÷ 总进店组数。原表口径差异见指标核对。":view==="missing"?"仅按完整店名关联，未匹配门店不会自动合并。":view==="people"?"区域沿用原表分组。":
    "净完成率按净毛利合计 ÷ 净任务合计计算。其他比率和排名沿用原表。缺失值以 — 显示。";
  return `<div class="period">
    <div class="period-meta"><b>${summary}</b><span>${[ops,people].filter(Boolean).map(r=>esc(r.file)).join(" · ")}${ops?.skipped?" · 已排除 "+ops.skipped+" 行汇总":""}</span></div>
    <div class="period-tiles">${metric.map(m=>tile(...m)).join("")}</div>
    ${home&&ops&&!["people","missing"].includes(view)?operationsStrip(results,view):""}
    <div class="period-controls"><div class="period-tabs">${Object.entries(tabs).map(([key,title])=>`<button type="button" aria-pressed="${view===key}" data-x="${home?"board":"period"}-${key}">${title}</button>`).join("")}</div>
    ${areas.length&&view!=="missing"?`<select id="${home?"board-area":"period-area"}" aria-label="区域筛选">${optionX("","全部区域",area)+areas.map(a=>optionX(a,a,area)).join("")}</select>`:""}</div>
    <p class="x-tip">共 ${rows.length} ${["issues","managers","regions"].includes(view)?"项":"家"} · ${note}</p>
    ${rows.length?table(heads,rows):`<p class="notice">${view==="missing"?"两份表的门店均已匹配。":view==="issues"?"当前筛选未触发诊断规则。":"该区域暂无匹配的经营数据。"}</p>`}
    ${home&&ops&&!["people","missing"].includes(view)?businessGuide(results,ops)+businessScenario(results)+pacePanel(ops,results):""}
    </div>`;
}

// Old file-only reports remain readable until their period is confirmed.
function validatePeriods(data){
  const invalid=()=>{throw Error("经营表或店经理名单格式无效。");};
  if(!data||!Array.isArray(data.reports)||(!data.reports.length&&!data.people))invalid();
  const files=new Set();
  function check(report,kind){
    if(report?.kind!==kind||!validText(report.file,255)||!validText(report.savedAt,80)||
        !Number.isInteger(report.skipped)||report.skipped<0||!Array.isArray(report.rows)||
        !report.rows.length||report.rows.length>10000)invalid();
    const names=new Set();
    for(const row of report.rows){
      if(!validText(row?.name,200)||names.has(row.name))invalid();
      names.add(row.name);
      for(const k of Object.keys(periodColumns[kind])){
        if(k==="name")continue;
        if(kind==="people"?!validText(row[k],250,true):row[k]!==null&&!Number.isFinite(row[k]))invalid();
      }
      if(kind==="ops"&&row.inputs)validateInputs(row.inputs);
      if(kind==="ops"&&reportMonth(report)&&!validText(row.storeId,64))invalid();
      if(Object.keys(row).some(k=>!Object.hasOwn(periodColumns[kind],k)&&!(kind==="ops"&&["inputs","storeId"].includes(k))))invalid();
    }
  }
  for(const report of data.reports){
    check(report,"ops");
    if(report.scope)validateScope(report.scope);
    if(report.directory)check(report.directory,"people");
    if(files.has(reportKey(report)))invalid();
    files.add(reportKey(report));
  }
  if(data.people)check(data.people,"people");
  return data;
}
function mergePeriods(data,pending,savedAt){
  const reports=data?.reports||[];
  const people=pending.people?{...pending.people,savedAt}:data?.people;
  const ops=pending.ops;
  const archive=r=>r.directory?r:{...r,directory:data?.people||people};
  const old=ops&&reports.find(r=>reportKey(r)===reportKey(ops));
  const stored=reports.filter(r=>!ops||r!==old).map(archive);
  if(ops)stored.unshift({...ops,savedAt,directory:ops.directory||old?.directory||people});
  return validatePeriods({reports:stored,people});
}
function previewPeriods(pending){
  const data=state.periodData;
  const pair={ops:pending.ops||data?.reports[0],people:pending.ops?.directory||pending.people||data?.people};
  const prior=pending.ops&&session?.pending?.ops===pending.ops?session:null;
  session={source:state,pair,pending,area:"",view:pending.ops?"performance":"people",
    original:prior?.original,scopeDraft:pending.ops?(prior?.scopeDraft||scopeDraft(pending.ops)):null};
  showPeriod();
}
function showPeriod(){
  const {pending,pair}=session;
  const data=state.periodData;
  const notes=[];
  if(pending.ops)notes.push("经营表 "+pending.ops.rows.length+" 家");
  else if(pair.ops)notes.push("已归档的人员归属不变");
  if(pending.ops&&pair.people)notes.push("更新已有报表沿用原归属");
  if(pending.people)notes.push((data?.people?"更新当前名单，保留历史归属":"新增店经理名单")+" "+pending.people.rows.length+" 家");
  else if(pair.people)notes.push("沿用已存名单");
  const add=pending.ops&&pending.people?"":'<input type="file" id="period-file" hidden accept=".xlsx">'+buttonX("period-add",pending.ops?(pair.people?"更换名单":"添加名单"):(pair.ops?"另选经营表":"添加经营表"));
  sheetWindow("核对导入数据",(pending.ops?scopeFields(session.scopeDraft):"")+periodBody(session),`<span class="period-privacy">${notes.join(" · ")}<br>保存至本浏览器的${state.mode==="demo"?"演示":"正式"}工作区，写入前自动备份。</span>
    ${add}${buttonX("close","取消")}${buttonX("period-save","确认导入",true)}`);
}
function savePeriods(){
  if(!session?.pending||state!==session.source||trial)throw Error("工作区已变化，请重新选择文件。");
  if($("#period-file")?.disabled)throw Error("请等待文件读取完成。");
  const next=linkReport(state,session.pending,session.scopeDraft,session.original,new Date().toLocaleString("zh-CN",{hour12:false}));
  const report=session.pending.ops&&next.periodData.reports[0];
  const title=Object.values(session.pending).map(r=>r.file+" · "+r.rows.length+" 家").join(" / ")+(report?" · "+scopeName(report):"");
  importCommit(state,next,title);
  if(reportMonth(report))selection.month=reportMonth(report);
  session=null;
  xDialog().close();
  location.hash="overview";
  render();
  window.scrollTo(0,0);
  notify("导入成功，已保存在当前浏览器。");
}

let periodBoard=null;
function selectPeriod(key){
  const data=state.periodData;
  const ops=key==="monthly"||key==="people"?null:data.reports[Number(key)]||data.reports[0];
  if(key!=="people"&&reportMonth(ops))selection.month=reportMonth(ops);
  periodBoard={data,key,pair:{ops,people:ops?.directory||data.people},area:"",view:key==="people"?"people":"performance"};
}
function periodDashboard(){
  const data=state.periodData;
  if(!periodBoard||periodBoard.data!==data)selectPeriod(data.preferMonthly?"monthly":data.reports.length?"0":"people");
  const {key,pair}=periodBoard;
  const select=$("#overview-source");
  select.innerHTML=optionX("monthly","月度经营总览",key)+
    data.reports.map((r,i)=>optionX(String(i),scopeName(r)+" · "+r.file,key)).join("")+
    (data.people?optionX("people","店经理名单",key):"");
  if(key==="monthly")return null;
  const report=key==="people"?pair.people:pair.ops;
  return {
    stamp:report.savedAt,
    content:(key==="people"||reportMonth(report)?"":reportSummary(report,key))+'<section class="card pane period-board">'+(key==="people"?"":directoryNotice(report,key))+periodBody(periodBoard,true)+'</section>'+(reportMonth(report)?reportSummary(report,key):"")
  };
}
function periodPanel(){
  const data=state.periodData;
  if(!data||trial)return "";
  const row=(r,key)=>[esc(r.file),r.kind==="ops"?esc(scopeName(r)):"店经理名单",r.rows.length,esc(r.savedAt),
    buttonX("saved-"+key,"查看")+(r.kind==="ops"&&!r.scope?buttonX("assign-"+key,"设置周期"):"")+buttonX("remove-"+key,"移除")];
  const rows=data.reports.map(row);
  if(data.people)rows.push(row(data.people,"people"));
  return part("已导入的经营表与名单","保存在此浏览器，JSON 备份包含这些数据。同名文件可按不同周期分别保存。",table(["文件","周期与口径","门店数","导入时间","操作"],rows));
}
function removePeriod(key){
  const source=state,data=source.periodData;
  const report=key==="people"?data.people:data.reports[Number(key)];
  modal("移除已导入数据",`<p>将从当前工作区移除「${esc(report.file)}」${report.kind==="ops"?esc(scopeName(report)):""}。已归档的历史名单、已建档门店和已填月报保留，未补齐的预填数据随表移除。操作前自动备份。</p>`,"确认移除",()=>{
    const reports=data.reports.filter(r=>r!==report);
    const people=key==="people"?undefined:data.people;
    const next={...source};
    if(reports.length||people)next.periodData={reports,people};
    else delete next.periodData;
    importCommit(source,next,"移除 "+report.file,"remove");
    return true;
  });
}
