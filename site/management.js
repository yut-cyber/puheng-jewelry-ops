"use strict";
let trial = null;

function companySummary(rows, a, risks, pending) {
  const matched = rows.filter(r=>hasGroup(r,"target"));
  const goldRows = rows.filter(r=>hasGroup(r,"gold"));
  const grams = goldRows.reduce((n,r)=>n+r.gold.newGrams+r.gold.tradeGrams,0);
  const rivals = goldRows.filter(r=>hasGroup(r,"competition"));
  const threats = rivals.filter(r=>competition(r.competition,gold(r.gold,retail(r.actual).expenses),r.gold.buyback).tpi>=60);
  const alerts = risks.filter(r=>r.report.grade.endsWith("预警"));
  const profit = matched.length ? retailSummary(matched).profit-retailSummary(matched,"target").profit : null;
  const links = [
    ["retail","经营利润差额",signed(profit,compact),matched.length+" 家有可比目标"],
    ["gold","黄金交付",goldRows.length?fmt(grams)+" 克":"—",goldRows.length+" 家已填报"],
    ["risk","红橙预警",risks.length?alerts.length+" 家":"—",risks.length+" 家完成评估"],
    ["competition","A级竞争威胁",rivals.length?threats.length+" 家":"—",rivals.length+" 家有竞品数据"],
    ["actions","待跟进",pending.length+" 项","查看行动台账"]
  ];
  return `<div class="company-links">${links.map(([key,title,value,detail])=>`<a class="card" href="#${key}"><span>${title} ${icon("arrow")}</span><b>${value}</b><small>${detail}</small></a>`).join("")}</div>` +
    part("公司损益与门店贡献",`毛利额 ${compact(a.gross)}　·　费用 ${compact(a.expenses)}　·　利润率 ${pct(a.profitRate)}　·　点击门店查看零售经营`,
      storeResults(rows));
}

function storeResults(rows) {
  const stores = rows.map(row=>({...row,a:retail(row.actual)})).sort((x,y)=>y.a.profit-x.a.profit);
  return table(["门店","销售额","毛利额","费用","经营利润","利润率","目标差额"],stores.map(r=>[
        `<button type="button" class="text-button" data-drill="${esc(r.store)}">${esc(storeName(r.store))} ↗</button>`,
        money(r.a.sales),money(r.a.gross),money(r.a.expenses),money(r.a.profit),pct(r.a.profitRate),
        hasGroup(r,"target")?retailDelta(r.a.profit,retail(r.target).profit,money):"—"
      ]));
}

function importPanel() {
  let classic = "";
  try {
    for (const mode of ["live","demo"]) if (localStorage.getItem("puheng-classic-v1-"+mode))
      classic += `<button class="button" data-classic="${mode}">导出原经典版${mode==="live"?"正式":"演示"}备份</button>`;
  } catch {}
  return centerPanel()+`<details class="card pane batch-help"><summary>兼容工具 · CSV 与旧版数据迁移</summary><div class="batch-actions">
    <button class="button" data-sheet="retail">零售 CSV 模板</button><button class="button" data-sheet="all">全模块 CSV 模板</button>
    <button class="button" data-sheet="export">导出全部月报 CSV</button>${classic}</div></details>`;
}

function sheetColumns(retailOnly=false) {
  const result=[];
  for (const [group,[name,fields]] of Object.entries(fieldGroups)) {
    const retailGroup = ["actual","target"].includes(group);
    if (retailOnly && !retailGroup) continue;
    const extras = retailGroup ? retailExtras : group==="competition" ? [["evidence","情报证据",""]] : [];
    for (const [id,label,unit] of [...fields,...extras]) {
      const optional = extras.some(([k])=>k===id);
      result.push({group,id,optional,title:name+"-"+label+(unit?"("+unit+")":"")+(optional?"选填":"")});
    }
  }
  return result;
}
const baseHeaders = ["门店","店型","月份"];
function sheetText(data,mode) {
  const columns = sheetColumns(mode==="retail");
  const lines = [[...baseHeaders,...columns.map(c=>c.title)]];
  if (mode==="export") for (const r of data.records) {
    const store = data.stores.find(s=>s.id===r.store);
    lines.push([store.name,store.type,r.month,...columns.map(c=>hasGroup(r,c.group)?r[c.group][c.id]:"")]);
  }
  return "\ufeff"+lines.map(line=>line.map(value=>{
    let str = String(value??"");
    if (typeof value==="string" && /^\s*[=+@'\-]/.test(str)) str="'"+str;
    return '"'+str.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n")+"\r\n";
}
function parseSheet(text,separator=",") {
  if (text.includes("\ufffd")) throw Error("请另存为 CSV UTF-8 后重试。");
  const rows=[];
  let line=[], field="", quoted=false, ended=false;
  text=text.replace(/^\ufeff/,"").replace(/\r\n?/g,"\n")+"\n";
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (quoted) {
      if (ch!=='"') field+=ch;
      else if (text[i+1]==='"') {field+='"'; i++;}
      else {quoted=false;ended=true;}
    } else if (ch===separator || ch==="\n") {
      line.push(field.trim()); field=""; ended=false;
      if (ch==="\n") {if(line.some(Boolean)) rows.push(line); line=[];}
    } else if (ended || (ch==='"' && field)) throw Error("CSV 引号格式有误。");
    else if (ch==='"') quoted=true;
    else field+=ch;
  }
  if (quoted) throw Error("CSV 引号未闭合。");
  return rows;
}
function prepareBatch(source,text) {
  const [heads,...lines]=parseSheet(text);
  if (!heads || !lines.length) throw Error("文件中没有月报数据。");
  const cols=sheetColumns(), allowed=new Set([...baseHeaders,...cols.map(c=>c.title)]);
  if (!baseHeaders.every(k=>heads.includes(k)) || heads.some(k=>!allowed.has(k)) || new Set(heads).size!==heads.length)
    throw Error("表头缺失、重复或不匹配，请下载并使用导入模板。");
  const next=JSON.parse(JSON.stringify(source)), keys=new Set(), changes=[];
  const unprotect=v=>v.replace(/^'(?=\s*[=+@'\-])/,"");
  for (const [i,line] of lines.entries()) {
    try {
      if (line.length!==heads.length) throw Error("列数与表头不一致。");
      const cells=Object.fromEntries(heads.map((k,j)=>[k,line[j]]));
      const name=unprotect(cells["门店"]),type=cells["店型"];
      const month=cells["月份"].replace(/^(\d{4})[-/](\d{1,2})(?:[-/]0?1)?$/,(_,y,m)=>y+"-"+m.padStart(2,"0"));
      if (!name || !monthValid(month) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error("请检查门店名和月份。");
      const matches=next.stores.filter(s=>s.name===name);
      if (matches.length>1) throw Error("存在多个同名门店，请先更名。");
      let store=matches[0];
      if (!store) {
        if (!Object.hasOwn(storeTypes,type)) throw Error("新门店需填写有效店型。");
        store={id:newId(),name,type}; next.stores.push(store);
      } else if (type && type!==store.type) throw Error("店型与档案不符。");
      const key=JSON.stringify([store.id,month]);
      if (keys.has(key)) throw Error("文件内同店同月重复。");
      keys.add(key);
      let row=next.records.find(r=>r.store===store.id && r.month===month);
      const action=row?"更新":"新增";
      if (!row) {row={store:store.id,month,...emptyRecord(),included:[]};next.records.push(row);}
      const groups=[];
      for (const group of Object.keys(fieldGroups)) {
        const fields=cols.filter(c=>c.group===group);
        if (!fields.some(c=>cells[c.title])) continue;
        const values=row[group];
        for (const c of fields) {
          const raw=cells[c.title];
          if (!raw && c.optional) continue;
          if (c.id==="evidence") values[c.id]=unprotect(raw);
          else {
            if (!raw || !/^\d+(?:\.\d+)?$/.test(raw)) throw Error(c.title+" 需要填写数字。");
            values[c.id]=Number(raw);
          }
        }
        validateGroup(group,values);
        if (row.included && !row.included.includes(group)) row.included.push(group);
        groups.push(fieldGroups[group][0]);
      }
      if (!groups.length) throw Error("没有可导入的模块。");
      changes.push([name,month,action,groups.join("、")]);
    } catch(e) {throw Error(`第 ${i+2} 行 · ${e.message}`);}
  }
  validateWorkspace(next);
  return {next,changes,month:changes.map(c=>c[1]).sort().at(-1)};
}
function previewBatch(source,batch) {
  const {next,changes,month}=batch;
  const updates=changes.filter(c=>c[2]==="更新").length;
  modal("核对导入数据",`<p>当前为${source.mode==="demo"?"演示":"正式"}工作区。新增 ${changes.length-updates} 份月报，更新 ${updates} 份，新增 ${next.stores.length-source.stores.length} 家门店。</p>
    ${batch.estimated?'<p class="x-note">包含估算数据，仅可模拟。订单及件数可能经过取整，缺少拆分的费用暂列固定项。</p>':""}
    ${batch.warnings?.length?`<p class="x-note">${batch.warnings.length} 行有提醒，确认前请核对预览中的差异。</p>`:""}
    <div class="batch-preview">${table(["门店","月份","处理","模块"],changes.map(c=>c.map(esc)))}</div>
    <p class="retail-note">模拟只在当前页面有效，退出后不会写入。正式更新前可先下载原始备份。</p>
    <div class="button-row"><button type="button" class="text-button" data-export="json">下载导入前备份</button><button type="button" class="text-button" data-x="recheck">返回预览修改</button></div>
    <label class="batch-option"><input type="radio" name="plan" value="trial" checked> 临时模拟 · 原始数据不变</label>
    ${batch.estimated?"":'<label class="batch-option"><input type="radio" name="plan" value="write"> 写入当前工作区 · 自动备份并更新对应模块</label>'}`,"进入模拟",({plan})=>{
      if (state!==source || trial) throw Error("工作区已变化，请重新导入。");
      if (plan==="trial") {
        trial={state,selection:{...selection},estimated:batch.estimated,origin:activePage()};
        state=next;
      } else if (plan==="write" && !batch.estimated) {
        if(next.periodData)next.periodData={...next.periodData,preferMonthly:true};
        importCommit(source,next,(batch.file||"批量导入")+" · "+changes.length+" 行");
      } else return false;
      session=null;
      selection={...selection,month,store:"all"};
      location.hash="overview";
      render();
      return true;
    });
  $("#dialog-form").onchange=()=>$("#dialog-form .primary").textContent=$("#dialog-form input:checked").value==="trial"?"进入模拟":"确认写入";
}
function closeMenu() {
  $("#sidebar").classList.remove("expanded");
  $("#nav-toggle").setAttribute("aria-expanded","false");
}
document.addEventListener("keydown",e=>{if(e.key==="Escape") closeMenu();});
document.addEventListener("click",event=>{
  const b=event.target.closest("button");
  if (event.target.closest("#navigation a,.identity,#mode")) closeMenu();
  if (!b) return;
  if (b.id==="nav-toggle") b.setAttribute("aria-expanded",String($("#sidebar").classList.toggle("expanded")));
  if (b.dataset.drill) {selection.store=b.dataset.drill;location.hash="retail";}
  if (b.id==="trial-simulate") {
    selection.store="all";
    if (activePage()==="retail") {
      selection.modelStep="result";
      render();
      showSimulation();
    } else {
      window.addEventListener("hashchange",showSimulation,{once:true});
      location.hash="retail";
    }
  }

  if (b.dataset.sheet) download("经营月报-"+b.dataset.sheet+".csv",sheetText(state,b.dataset.sheet),"text/csv;charset=utf-8");
  if (b.dataset.classic) download("经典版-"+b.dataset.classic+".json",localStorage.getItem("puheng-classic-v1-"+b.dataset.classic),"application/json");
  if (b.id==="end-trial" && trial) {
    const origin=trial.origin;state=trial.state;selection=trial.selection;trial=null;location.hash=origin;render();notify("已返回原工作区。");
  }
});

function showSimulation() {
  const panel = $(".retail-sliders")?.closest(".pane");
  if (!panel) { notify("当前月份缺少可模拟的零售销售数据。"); return; }
  panel.scrollIntoView({block:"center"});
}
