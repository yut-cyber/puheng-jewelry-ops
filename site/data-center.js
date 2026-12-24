"use strict";

let session=null;
const xDialog=()=>$("#sheet-dialog");
const buttonX=(id,title,primary=false)=>`<button type="button" class="button ${primary?"primary":""}" data-x="${id}">${title}</button>`;
const optionX=(v,t,sel)=>`<option value="${esc(v)}" ${v===sel?"selected":""}>${esc(t)}</option>`;
const fieldOpts=(sel="")=>optionX("","跳过该列",sel)+fieldCatalog().map(c=>optionX(c.key,c.title,sel)).join("");
const typeOpts=sel=>optionX("","已有店可留空",sel)+Object.keys(storeTypes).map(t=>optionX(t,t,sel)).join("");
function loadExcel(){
  if(window.ExcelJS)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="./vendor/exceljs/dist/exceljs.min.js";
    script.onload=()=>window.ExcelJS?resolve():reject(Error("Excel 组件不可用。"));
    script.onerror=()=>reject(Error("Excel 组件加载失败，请刷新页面。"));
    document.head.appendChild(script);
  });
}

function importTools(){
  const names={retail:"零售经营",gold:"黄金结构",risk:"风险运营",competition:"竞品应对",all:"全模块"};
  return (trial?'<p class="notice">当前处于临时模拟，请先退出再导入新文件。</p>':`
    <div id="drop-zone">${icon("data")}<strong>将 Excel 文件拖到这里</strong>
      <div class="button-row">${buttonX("choose","选择文件",true)}${buttonX("paste","粘贴表格")}</div>
      <small>经营表和店经理名单可分别或一起选择，核对后确认导入。<br>月报支持单个 .xlsx 或 CSV 文件。</small>
      <input type="file" id="excel-file" hidden multiple accept=".xlsx,.csv">
    </div>`)+`<div class="x-row"><b>下载 Excel 模板</b><div class="button-row">${Object.entries(names).map(([k,v])=>buttonX("save-"+k,v)).join("")}</div></div>`;
}
function centerPanel(){
  return part("导入数据","经营表和名单请选择 Excel 文件。月报也可粘贴含表头的数据。文件仅在当前浏览器处理。",
    importTools()+`<div class="x-row"><b>导出数据</b><div class="button-row">${buttonX("save-export","全部月报与经营分析.xlsx",true)}${buttonX("history","导入历史与回滚")}</div></div>
    <div id="excel-message" role="status"></div>`);
}
function lastImportLabel(workspace){
  try {
    const last=workspace.lastImportAt || getHistory(workspace.mode).find(item=>item.kind==="import" || (!item.kind&&!item.title.startsWith("回滚至 ")))?.time;
    return last ? "工作区最近导入 · "+last : "当前工作区暂无导入记录";
  }catch {return "导入时间暂不可用";}
}
function filingSummary(stores,rows){
  const reports=new Map(rows.map(r=>[r.store,r]));
  const filed=[],missing=[];
  for(const store of stores){
    const row=reports.get(store.id);
    (row&&hasGroup(row,"actual")?filed:missing).push({store,row});
  }
  return {filed,missing};
}
function monthFilings(){
  return filingSummary(state.stores,state.records.filter(r=>r.month===selection.month));
}
function boardProgress(){
  const {filed,missing}=monthFilings();
  const status=!state.stores.length?"暂无门店":missing.length?missing.length+" 家待补充":"全部完成";
  return `<div class="board-crumb">集团管理　›　<b>经营总览</b></div>
    <div class="board-actions"><button class="filing-link" data-x="progress" aria-haspopup="dialog" type="button"><i class="${missing.length?"waiting":""}"></i>${filed.length} / ${state.stores.length} 家已填报 · ${status} ${icon("arrow")}</button>
    <button type="button" class="text-button" id="board-help">ⓘ 指标口径</button></div>`;
}
function showFilings(){
  const {filed,missing}=monthFilings();
  const entries=[...missing,...filed];
  const contents=entries.length?table(["门店","经营实际","月度目标","操作"],entries.map(({store,row})=>{
    const actual=row&&hasGroup(row,"actual"),target=row&&hasGroup(row,"target");
    const group=!actual?"actual":!target?"target":"actual";
    return [esc(store.name),badge(actual?"green":"amber",actual?"已填报":"待填报"),target?"已填报":"未填报",
      `<button class="text-button" type="button" data-x="fill-store" data-unit="${esc(store.id)}" data-scope="${group}">${!actual?"补录实际":!target?"补录目标":"查看填报"}</button>`];
  })):'<p class="notice">还没有门店，可通过批量导入建立门店档案。</p>';
  sheetWindow(selection.month+" · 门店填报进度",`<p class="x-tip">以本月经营实际为准。已填报 ${filed.length} 家，待填报 ${missing.length} 家。</p>${contents}`,
    buttonX("close","关闭")+(trial?"":buttonX("quick","导入数据",true)));
}

function sheetWindow(title,body,footer){
  const dlg=xDialog();
  dlg.classList.toggle("quick-import",title==="导入数据"||title.endsWith("门店填报进度"));
  dlg.innerHTML=`<div class="dialog-title"><h2 id="sheet-title">${title}</h2><button class="close" type="button" aria-label="关闭" data-x="close">×</button></div>
    <div class="x-body">${body}</div><div id="x-error" role="alert"></div><div class="x-bottom">${footer}</div>`;
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0;
}
function messageX(text){
  const el=xDialog()?.open?$("#x-error"):$("#excel-message");
  if(el)el.textContent=text;else notify(text);
}
function mappingKey(){
  return "v1-sheet-map-"+state.mode+"-"+JSON.stringify([session.scope,session.headers]);
}
function setSource(which){
  session.which=which;
  if(which.startsWith("model:")){
    session.draft=modelDraft(session.wb,which.slice(6));
    return;
  }
  const sheet=session.wb?.worksheets[Number(which)];
  session.grid=sheet?readGrid(sheet):session.raw;
  if(session.grid.length<2)throw Error("没有可用的明细行，请切换工作表。");
  const score=line=>line.cells.filter(h=>matchColumn(h,session.scope)).length;
  session.header=session.grid.slice(0,30).reduce((best,line,i)=>score(line)>score(session.grid[best])?i:best,0);
  setHeaders();
}
function setHeaders(){
  const {grid,header,scope}=session;
  const width=grid.reduce((n,r)=>Math.max(n,r.cells.length),0);
  if(width>180||grid.length>10000)throw Error("请分批导入，每次不超过 10,000 行、180 列。");
  session.headers=Array.from({length:width},(_,i)=>grid[header].cells[i]||"未命名列 "+(i+1));
  let stored;
  try{stored=JSON.parse(localStorage.getItem(mappingKey()));}catch{}
  session.mapped=session.headers.map((h,i)=>stored?.[i]??matchColumn(h,scope));
  session.saved=!!stored;
}
function showSource(){
  const {wb,which,scope,models}=session;
  const isModel=which.startsWith("model:");
  const opts=models.map(([v,t])=>optionX("model:"+v,"专用识别 · "+t,which)).join("")+
    (wb?wb.worksheets.map((s,i)=>optionX(String(i),s.name,String(which))).join(""):optionX("0",session.file,"0"));
  sheetWindow("选择数据与匹配字段",`<div class="x-controls"><label>数据来源<select id="x-source">${opts}</select></label>
    ${isModel||!session.grid?.length?"":`<label>表头所在行<select id="x-head">${session.grid.slice(0,-1).map((r,i)=>optionX(i,"第 "+r.n+" 行",session.header)).join("")}</select></label>
      <label>普通列归属<select id="x-group">${Object.entries(fieldGroups).map(([k,v])=>optionX(k,v[0],scope)).join("")}</select></label>`}</div>
    <p class="x-tip">公式只读取上次保存的结果。若 Excel 中有修改，请先重新计算并保存。每次导入一个工作表或一个专项组合。</p>
    ${isModel?`<div class="x-note">已识别原始模型 · ${session.draft?.rows.length??0} 条记录。${esc(session.draft?.note)}请核对样例、情景值和归属门店。</div>`:session.grid?.length?mappingList():""}`,
    buttonX("close","取消")+buttonX("mapped","预览并纠错",true));
}
function mappingList(){
  const {headers,mapped,grid,header}=session;
  const sample=grid[header+1]?.cells||[];
  return `<div class="end-x"><b>已匹配 ${mapped.filter(Boolean).length} / ${headers.length} 列</b><label><input type="checkbox" id="x-remember" checked> ${session.saved?"已应用上次匹配 · ":""}记住此表头的匹配规则</label></div>
    <p class="x-tip">跳过的列不会写入。表头标明万元将换算为元。普通数字 15 表示 15%，带百分号的值直接识别。</p>
    <div class="x-table">${table(["原始列","示例","导入到"],headers.map((h,i)=>[esc(h),esc(String(sample[i]??"").slice(0,50)),
      `<select data-map="${i}" aria-label="${esc(h)}">${optionX(mapped[i],fieldCatalog().find(c=>c.key===mapped[i])?.title||"跳过该列",mapped[i])}</select>`]))}</div>`;
}
function mappedDraft(){
  const {grid,header,mapped,headers}=session;
  const keys=mapped.filter(Boolean);
  if(!keys.length || new Set(keys).size!==keys.length)throw Error("请至少匹配一列，每个系统字段只能选一次。");
  const specs=fieldCatalog(),byKey=new Map(specs.map(c=>[c.key,c]));
  const rows=[];
  for(const r of grid.slice(header+1)){
    const obj={};
    mapped.forEach((k,i)=>{
      if(!k)return;
      const f=byKey.get(k);
      if(!f)throw Error("已保存的规则过期，请重新匹配。");
      let raw=r.cells[i]??"";
      if(session.csv && /^'\s*[=+@'\-]/.test(raw))raw=raw.slice(1);
      obj[k]=valueInUnits(raw,f,headers[i].includes("万元"));
    });
    if(Object.values(obj).some(Boolean))rows.push({n:r.n,obj});
  }
  const used=keys.filter(k=>!baseHeaders.includes(k)&&rows.some(r=>r.obj[k]!==""));
  if(!used.length)throw Error("没有已匹配的经营数值，请检查表头和匹配关系。");
  const active=new Set(used.map(k=>byKey.get(k).group));
  for(const group of active){
    const rates=used.some(k=>byKey.get(k).group===group&&byKey.get(k).derived);
    if(rates)continue;
    for(const c of specs)if(c.group===group&&!c.optional&&!c.derived&&!used.includes(c.key))used.push(c.key);
  }
  return {keys:[...baseHeaders,...used],rows,note:headers.some(h=>h.includes("万元"))?"已将万元金额换算为元。":""};
}
const pageSize=40;
function showEditor(){
  const {draft,page}=session,defs=fieldCatalog();
  const pages=Math.max(1,Math.ceil(draft.rows.length/pageSize));
  const start=page*pageSize;
  const columns=draft.keys.map(k=>defs.find(c=>c.key===k));
  const preview=draft.rows.slice(start,start+pageSize).map(({n,obj},j)=>{
    const cells=columns.map(c=>{
      const value=obj[c.key]??"";
      const attrs=`data-edit="${start+j}" data-field="${esc(c.key)}" aria-label="第 ${n} 行 ${esc(c.title)}"`;
      return c.key==="店型"?`<select ${attrs}>${typeOpts(value)}</select>`:`<input ${attrs} ${c.key==="门店"?'list="known-stores"':""} value="${esc(value)}">`;
    });
    return [`<b>${n}</b> <button data-x="omit-${start+j}" type="button" class="text-button">移除</button>`,...cells];
  });
  sheetWindow("核对月报数据",`<p class="x-tip">${esc(draft.note)}可直接修改单元格。金额为元，百分数填 15 表示 15%。同店同月只更新填入的模块，选填项留空保留旧值。</p>
    <datalist id="known-stores">${state.stores.map(s=>optionX(s.name,s.name,null)).join("")}</datalist>
    <div class="x-controls"><label>归属月份<input id="x-month" type="month" value="${esc(selection.month)}"></label>
    <label>新门店类型<select id="x-type">${typeOpts("")}</select></label>${buttonX("fill","填入空白项")}
    <label>补充字段<select id="x-add">${fieldOpts()}</select></label>${buttonX("append","添加列")}</div>
    <div class="end-x"><b>共 ${draft.rows.length} 行 · 第 ${page+1} / ${pages} 页</b><div>${page?buttonX("prev","上一页"):""}${page+1<pages?buttonX("next","下一页"):""}</div></div>
    <div class="x-table x-preview">${table(["原行号",...columns.map(c=>esc(c.title))],preview)}</div><div id="x-issues"></div>`,
    buttonX("back","重新匹配")+buttonX("validate","检查并继续",true));
  diagnose();
}
function diagnose(){
  const batch=checkDraft(session.source,session.draft);
  const {errors,warnings,estimated}=batch;
  const issues=[...errors,...warnings];
  $("#x-issues").innerHTML=`<b>${errors.length} 行错误 · ${warnings.length} 行提醒</b>
    ${estimated?'<div class="x-note">指标模式仅用于模拟。按比率反推的订单、件数取整，核算值可能有细微差异。缺少费用拆分时，模拟暂将费用计作固定项。</div>':""}
    <div class="issue-list">${issues.map((item,i)=>`<button data-x="jump-${item.n}" class="${i<errors.length?"bad":"attention"}">第 ${item.n} 行 · ${esc(item.text)}</button>`).join("")}</div>`;
  const bad=new Set(errors.map(e=>e.n));
  xDialog().querySelectorAll(".x-preview tbody tr").forEach(tr=>tr.classList.toggle("bad-row",bad.has(Number(tr.querySelector("b").textContent))));
  return batch;
}
function chooseSource(value){
  session.grid=null;session.draft=null;
  try{setSource(value);showSource();}
  catch(e){session.grid=null;showSource();messageX(e.message);}
}
function beginSheet(wb,file,raw,csv=false){
  const models=wb?modelChoices(wb):[];
  session={wb,file,raw,models,scope:"actual",source:state,csv};
  if(wb&&!wb.worksheets.length)throw Error("没有可用工作表。");
  chooseSource(models.length?"model:"+models[0][0]:"0");
}
async function openSheets(files,picker){
  if(!files.length||trial)return;
  if(files.length>2||files.length===2&&!files.every(f=>/\.xlsx$/i.test(f.name)))throw Error("可同时选择一份经营表和一份店经理名单（.xlsx），其他文件请单独导入。");
  if(files.some(f=>f.size>10*1024*1024))throw Error("文件超过 10 MB，请分批导入。");
  const origin=state, [file]=files;
  const active=()=>origin===state&&!trial&&picker?.isConnected&&!picker.closest("dialog:not([open])");
  if(picker.disabled)return;
  picker.disabled=true;
  messageX("正在读取工作簿…");
  try{
  if(/\.xlsx$/i.test(file.name)){
    await loadExcel();
    const pair=picker.id==="period-file"?{...session.pending}:{};
    for(const input of files){
      const wb=new ExcelJS.Workbook();
      try{await wb.xlsx.load(await input.arrayBuffer(),{ignoreNodes:["mergeCells","dataValidations","drawing","hyperlinks","conditionalFormatting"]});}
      catch{throw Error("无法读取工作簿。请检查文件是否加密或损坏，并用 Excel 另存为 .xlsx。");}
      if(!active())return;
      const report=periodFile(wb,input.name);
      if(!report){
        if(files.length>1||picker.id==="period-file")throw Error("未识别出经营表或店经理名单。普通月报请单独导入。");
        messageX("");return beginSheet(wb,file.name);
      }
      if(pair[report.kind])throw Error("同类报表只能选择一份，请补选另一类表格。");
      pair[report.kind]=report;
    }
    messageX("");
    previewPeriods(pair);
  }else if(/\.csv$/i.test(file.name)){
    if(picker.id==="period-file")throw Error("请补选 .xlsx 文件。");
    const rows=parseSheet(await file.text()).map((cells,i)=>({n:i+1,cells}));
    if(!active())return;
    messageX("");beginSheet(null,file.name,rows,true);
  }else throw Error("请选择 .xlsx 工作簿或 CSV。旧版 .xls 请先另存为 .xlsx。");
  }finally{picker.disabled=false;}
}

const backupKey=mode=>"v1-import-history-"+mode;
function getHistory(mode){
  return JSON.parse(localStorage.getItem(backupKey(mode))||"[]");
}
function importCommit(source,next,title,kind="import"){
  if(trial||source!==state)throw Error("工作区已变化，请重新核对。");
  const key=backupKey(source.mode);
  const before=localStorage.getItem(key);
  const list=getHistory(source.mode);
  const time=new Date().toLocaleString("zh-CN",{hour12:false});
  list.unshift({time,title,source,kind});
  if(kind==="import")next={...next,lastImportAt:time};
  try{localStorage.setItem(key,JSON.stringify(list.slice(0,5)));}
  catch{throw Error("自动备份空间不足，已停止写入。请先导出备份，并清理浏览器存储空间。");}
  if(!commit(next,"已更新并保存操作前备份。")){
    if(before===null)localStorage.removeItem(key);else localStorage.setItem(key,before);
    throw Error("未写入。请检查存储空间或刷新后重试。");
  }
}
function showHistory(){
  if(trial)throw Error("请先退出模拟。");
  const history=getHistory(state.mode);
  sheetWindow("导入历史与回滚",`<p class="x-tip">仅保留本浏览器当前工作区最近 5 次批量写入或回滚前的完整快照。回滚会替换整个工作区，包括后续手工修改和行动。</p>${history.length?table(["操作时间","操作","操作前月报","备份"],history.map((h,i)=>[esc(h.time),esc(h.title),h.source.records.length,buttonX("copy-"+i,"下载")+buttonX("restore-"+i,"回滚")])):"暂无导入记录。"}`,buttonX("close","关闭"));
}
async function sheetAction(key,button){
  if(key==="quick"){
    if(trial)throw Error("请先退出模拟。");
    session=null;
    return sheetWindow("导入数据",`<p class="x-tip">${state.mode==="demo"?"演示":"正式"}工作区 · 确认导入后保存在当前浏览器。经营表可直接分析，经营月从上月 26 日至本月 25 日。</p>${importTools()}`,buttonX("history","导入历史与回滚")+buttonX("close","关闭"));
  }
  if(key==="progress")return showFilings();
  if(key==="fill-store"){
    if(button.closest(".link-table"))selection.month=reportMonth(periodBoard.pair.ops);
    selection.store=button.dataset.unit;
    selection.filingTab=button.dataset.scope;
    xDialog().close();
    location.hash="input";
    return;
  }
  if(key==="close"){session=null;return xDialog().close();}
  if(key==="recheck" && session?.source===state){
    $("#dialog").close();
    return showEditor();
  }
  if(key==="history")return showHistory();
  if(key.startsWith("save-")){
    const kind=key.slice(5),data=state;
    await loadExcel();
    const name=kind==="export"?"经营月报与分析":({retail:"零售经营",all:"全模块",gold:"黄金结构",risk:"风险运营",competition:"竞品应对"})[kind]+"填报模板";
    messageX("正在生成 "+name+"…");
    const bytes=await buildBook(data,kind).xlsx.writeBuffer();
    download(name+(trial?"-模拟":"")+".xlsx",bytes,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    return messageX("已生成 "+name+".xlsx");
  }
  if(key==="choose")return $("#excel-file").click();
  if(key==="period-save")return savePeriods();
  if(key.startsWith("reportnav-"))return switchReportView(key.slice(10));
  if(key.startsWith("bind-"))return assignDirectory(key.slice(5));
  if(key.startsWith("assign-")&&!trial){
    const report=state.periodData.reports[Number(key.slice(7))];
    if(!report||report.scope)throw Error("请重新选择未设置周期的经营表。");
    previewPeriods({ops:report});session.original=report;showPeriod();return;
  }
  if(key.startsWith("check-"))return showLinkStatus(key.slice(6));
  if(key==="linked-result"){
    selection.month=reportMonth(periodBoard.pair.ops);
    selection.store=button.dataset.unit;
    xDialog().close();location.hash=button.dataset.model;return;
  }
  if(key==="to-month"){
    selection.month=reportMonth(periodBoard.pair.ops);selectPeriod("monthly");render();return;
  }
  if(key.startsWith("saved-")&&state.periodData&&!trial){
    selectPeriod(key.slice(6));location.hash="overview";render();window.scrollTo(0,0);return;
  }
  if(key.startsWith("remove-")&&state.periodData&&!trial)return removePeriod(key.slice(7));
  if(key.startsWith("board-")&&periodBoard){
    periodBoard.view=key.slice(6);
    if(periodBoard.view==="missing")periodBoard.area="";
    render();return;
  }
  if(key==="period-add")return $("#period-file").click();
  if(key.startsWith("period-")&&session?.pair){
    session.view=key.slice(7);
    if(session.view==="missing")session.area="";
    return showPeriod();
  }
  if(key==="paste"){
    sheetWindow("从 Excel 粘贴",'<p class="x-tip">在 Excel 选中表头及数据并复制，粘贴到下方。</p><textarea id="x-paste" rows="9" placeholder="在此粘贴表格"></textarea>',buttonX("close","取消")+buttonX("accept-paste","开始匹配",true));
    return $("#x-paste").focus();
  }
  if(key==="accept-paste"){
    const text=$("#x-paste").value;
    const rows=parseSheet(text,"\t").map((cells,i)=>({n:i+1,cells}));
    if(rows.length<2)throw Error("请粘贴表头和至少一行数据。");
    return beginSheet(null,"剪贴板",rows);
  }
  const [act,index]=key.split("-");
  if(act==="copy"||act==="restore"){
    const h=getHistory(state.mode)[+index];
    if(act==="copy")return download("操作前备份.json",JSON.stringify(h.source),"application/json");
    const source=state;
    xDialog().close();
    return modal("确认回滚工作区",`<p>将恢复至 ${esc(h.time)} 操作前，后续修改将被替换。回滚前会再保存一份快照。</p>`,"确认回滚",()=>{
      importCommit(source,validateWorkspace(h.source),"回滚至 "+h.time,"rollback");
      selection={...selection,store:"all",month:initialMonth()};render();return true;
    });
  }
  if(!session||session.source!==state||trial)throw Error("工作区有变动，请重新选择文件。");
  if(key==="mapped"){
    if(!session.which.startsWith("model:")){
      if(!session.grid)throw Error("请先选择有效工作表。");
      session.draft=mappedDraft();
      try{if($("#x-remember").checked)localStorage.setItem(mappingKey(),JSON.stringify(session.mapped));else localStorage.removeItem(mappingKey());}catch{notify("字段规则无法保存，本次仍可导入。");}
    }
    if(!session.draft?.rows.length)throw Error("没有可导入的记录。");
    session.page=0;return showEditor();
  }
  if(key==="back"){
    if(!window.confirm("返回字段匹配会放弃当前预览修改，继续吗？"))return;
    if(session.which.startsWith("model:"))return chooseSource(session.which);
    return showSource();
  }
  const {draft}=session;
  if(key==="validate"){
    const batch=diagnose();
    if(batch.errors.length)throw Error("请先处理下方错误，可点击提示定位到原行。");
    batch.file=session.file;
    xDialog().close();
    return previewBatch(state,batch);
  }
  if(key==="append"){
    const v=$("#x-add").value;
    if(!v||draft.keys.includes(v))throw Error("请选一个尚未显示的字段。");
    draft.keys.push(v);showEditor();
    const box=$(".x-preview .table-wrap");box.scrollLeft=box.scrollWidth;return;
  }
  if(key==="fill"){
    for(const {obj} of draft.rows){
      if(!obj["月份"])obj["月份"]=$("#x-month").value;
      if(!obj["店型"])obj["店型"]=state.stores.find(s=>s.name===obj["门店"])?.type||$("#x-type").value;
    }
  }
  if(act==="omit"){
    if(draft.rows.length===1)throw Error("至少保留一行。");
    draft.rows.splice(+index,1);session.page=Math.min(session.page,Math.floor((draft.rows.length-1)/pageSize));
  }
  if(key==="prev")session.page--;
  if(key==="next")session.page++;
  if(act==="jump"){
    const i=draft.rows.findIndex(r=>r.n===+index);
    session.page=Math.floor(i/pageSize);showEditor();
    const inputs=[...xDialog().querySelectorAll('[data-edit="'+i+'"]')];
    const missing=inputs.find(el=>!el.value && el.dataset.field!=="店型");
    return (missing||inputs[0]).focus();
  }
  showEditor();
}
document.addEventListener("click",event=>{
  const b=event.target.closest("[data-x]");
  if(b)sheetAction(b.dataset.x,b).catch(e=>messageX(e.message));
});
document.addEventListener("focusin",event=>{
  const el=event.target;
  if(el.matches?.("[data-map]")&&el.options.length===1)el.innerHTML=fieldOpts(session.mapped[+el.dataset.map]);
});
document.addEventListener("change",event=>{
  const el=event.target;
  try{
    if(el.dataset.scopeField)return scopeChange(el);
    if(el.dataset.typeIndex!==undefined){session.scopeDraft.types[el.dataset.typeIndex]=el.value;return;}
    if(el.id==="excel-file"||el.id==="period-file"){const files=[...el.files];el.value="";openSheets(files,el).catch(e=>messageX(e.message));}
    if(el.id==="period-area"){session.area=el.value;showPeriod();$("#period-area").focus();}
    if(el.id==="overview-source"){selectPeriod(el.value);render();}
    if(el.id==="board-area"){periodBoard.area=el.value;render();$("#board-area").focus();}
    if(el.id==="x-source")chooseSource(el.value);
    if(el.id==="x-head"||el.id==="x-group"){
      if(el.id==="x-group")session.scope=el.value;else session.header=+el.value;
      setHeaders();showSource();
    }
    if(el.dataset.map!==undefined){
      session.mapped[+el.dataset.map]=el.value;
      $(".end-x b").textContent="已匹配 "+session.mapped.filter(Boolean).length+" / "+session.headers.length+" 列";
    }
    if(el.dataset.edit!==undefined){session.draft.rows[+el.dataset.edit].obj[el.dataset.field]=el.value;diagnose();}
  }catch(e){messageX(e.message);}
});
document.addEventListener("input",event=>{
  const el=event.target;
  if(el.dataset.edit!==undefined && session?.draft)session.draft.rows[+el.dataset.edit].obj[el.dataset.field]=el.value;
});
for(const type of ["dragover","drop","dragleave"])document.addEventListener(type,e=>{
  const area=e.target.closest("#drop-zone");if(!area)return;
  e.preventDefault();area.classList.toggle("drag",type==="dragover");
  if(type==="drop"){
    openSheets([...e.dataTransfer.files],area.querySelector("input")).catch(err=>messageX(err.message));
  }
});

// Discard old modal controls so a later visit to Data Management has only one file picker.
document.addEventListener("close",event=>{
  if(event.target.id==="sheet-dialog"&&!event.target.open){
    if(session?.pair)session=null;
    event.target.replaceChildren();
  }
},true);
