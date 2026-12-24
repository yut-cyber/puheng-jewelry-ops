"use strict";

// Keep the company scope separate from the store being inspected.
const matrixFields = () => [
  ["sales","销售额",money], ["conversion","组均单数",fmt], ["unitPrice","件单价",money],
  ["attachment","连带率",fmt], ["margin","毛利率",pct], ["expenses","费用",money], ["profit","利润",money]
];

function targetRatio(actual,target) {
  return Number.isFinite(actual) && target > 0 ? actual/target : null;
}
function ratioLabel(ratio) {
  return Number.isFinite(ratio) ? (ratio*100).toFixed(1)+"%" : "—";
}
function groupCards(rows,actual) {
  const matched = rows.filter(r=>hasGroup(r,"target"));
  const complete = matched.length===rows.length;
  const targets = complete ? retailSummary(rows,"target") : null;
  const fields = [["sales","销售额",money,"wallet"],["profit","经营利润",money,"up"],
    ["margin","综合毛利率",pct,"pie"],["visits","进店量",fmt,"people"]];
  return `<div class="kpis group-cards">${fields.map(([key,label,format,symbol])=>{
    const v = actual[key], goal=targets?.[key];
    const ratio=targetRatio(v,goal);
    const change=ratio===null ? "" : `<b class="${ratio>=1?"positive":"negative"}">${ratio===1?"持平":(ratio>1?"↑ ":"↓ ")+ratioLabel(Math.abs(ratio-1))}</b>`;
    return `<button class="card kpi inspect" type="button" data-inspect="${key}">
      <span class="kpi-label">${label} ${icon(symbol)}</span><strong>${format(v)}</strong>
      <span class="kpi-foot">${complete?"目标 "+format(goal):"已填目标 "+matched.length+" / "+rows.length+" 家"} ${change}</span></button>`;
  }).join("")}</div>`;
}

function overviewStores(rows,risks) {
  const reports = new Map(risks.map(r=>[r.record.store,r.report]));
  const stores = rows.map((row,index)=>{
    const a=retail(row.actual), t=hasGroup(row,"target")?retail(row.target):null;
    return {row,a,t,id:row.store,index,report:reports.get(row.store),delta:t?a.profit-t.profit:null};
  });
  return stores;
}
function initialFocus(stores) {
  return stores.find(s=>s.id===selection.focusId) ??
    stores.filter(s=>s.delta!==null).sort((a,b)=>a.delta-b.delta)[0] ??
    stores.slice().sort((a,b)=>a.a.profit-b.a.profit)[0];
}
function ratioCell(store,[key,label,format]) {
  const value=store.a[key], goal=store.t?.[key], ratio=targetRatio(value,goal);
  const score=ratio===null?null:(ratio-1)*(key==="expenses"?-1:1);
  const color=score===null?"#f1f4f8":`rgba(${score<0?"225,100,79":"51,176,136"},${.10+Math.min(.24,Math.abs(score)*1.5)})`;
  const status=score===null?"暂无可比目标":score>=0?"达标":"未达标";
  const hint=`${esc(storeName(store.id))} · ${label} · 实际 ${format(value)} / 目标 ${format(goal)} · ${status}`;
  return `<button type="button" data-focus-store="${esc(store.id)}" title="${hint}" aria-label="${hint}" class="${score===null?"":score>=0?"met":"miss"}" style="background:${color}">${ratioLabel(ratio)}</button>`;
}
function storeMatrix(stores,chosen) {
  const legend='<div class="key-dots"><span>达标</span><span>未达标</span></div>';
  return `<section class="card pane store-matrix"><div class="section-head"><div><h2>门店目标达成矩阵</h2>
    <p>实际 ÷ 目标 · 费用不超过 100% 为达标</p></div>${legend}</div>
    <div class="store-scroll">${table(["门店",...matrixFields().map(f=>f[1])],stores.map(s=>[
      `<button type="button" aria-pressed="${s.id===chosen.id}" data-focus-store="${esc(s.id)}">${esc(storeName(s.id))}</button>`,
      ...matrixFields().map(f=>ratioCell(s,f))
    ]))}</div><p class="board-note">选择门店查看诊断与趋势。缺少数据或目标非正时显示 —。</p></section>`;
}
function storeRanking(stores,chosen) {
  const peak=Math.max(1,...stores.map(s=>Math.abs(s.a.profit)));
  return `<section class="card pane store-ranking"><div class="section-head"><h2>门店利润排名</h2><span>实际利润 / 目标差额</span></div>
    <div class="store-scroll">${stores.slice().sort((x,y)=>y.a.profit-x.a.profit).map((s,i)=>`<button type="button" data-focus-store="${esc(s.id)}" aria-pressed="${s.id===chosen.id}">
      <span>${String(i+1).padStart(2,"0")}　${esc(storeName(s.id))}</span>
      <span class="rank-track"><i class="${s.a.profit<0?"loss":""}" style="width:${100*Math.abs(s.a.profit)/peak}%"></i></span>
      <b>${money(s.a.profit)}</b><span>${retailDelta(s.a.profit,s.t?.profit,money)}</span></button>`).join("")}</div></section>`;
}
function storeTrend(row) {
  const samples = historyFor([row]).map(({month,value})=>({month,profit:value?.profit}));
  const goal = hasGroup(row,"target")?retail(row.target).profit:null;
  const values = samples.map(s=>s.profit).concat(goal).filter(Number.isFinite);
  const low=Math.min(0,...values),high=Math.max(1,...values);
  const y=v=>14+82*(high-v)/(high-low);
  let path="",fill="",dots="";
  samples.forEach(({month,profit},i)=>{
    const x=32+50*i;
    dots+=`<text text-anchor="middle" x="${x}" y="117">${Number(month.slice(-2))}月</text>`;
    if(!Number.isFinite(profit)) return;
    const start=!Number.isFinite(samples[i-1]?.profit);
    path+=`${start?"M":"L"}${x} ${y(profit)} `;
    fill+=(start?`M${x} 96 `:"")+`L${x} ${y(profit)} `;
    if (!Number.isFinite(samples[i+1]?.profit)) fill+=`L${x} 96Z `;
    dots+=`<circle cx="${x}" cy="${y(profit)}" r="${i===5?4:2.6}" stroke="#4267cb" stroke-width="1.4" fill="${i===5?"#4267cb":"white"}"><title>${month} · ${money(profit)}</title></circle>`;
  });
  return `<svg class="store-line" viewBox="0 0 300 127" role="img" aria-label="近六个月利润，${samples.map(s=>s.month+' '+money(s.profit)).join('，')}">
    <defs><linearGradient id="store-shade" x2="0" y2="1"><stop stop-color="#4267cb" stop-opacity=".19"/><stop offset="1" stop-color="#4267cb" stop-opacity="0"/></linearGradient></defs>
    ${[0,.5,1].map(f=>{const v=low+(high-low)*f;return `<path d="M32 ${y(v)}H288" stroke="#e1e7ef" stroke-dasharray="3 3"/><text x="26" y="${y(v)+4}" text-anchor="end">${fmt(v/10000)}</text>`;}).join("")}
    ${goal===null?"":`<path d="M32 ${y(goal)}H288" stroke="#c7923e" stroke-dasharray="4 3"><title>本月目标 ${money(goal)}</title></path>`}
    <path d="${fill}" fill="url(#store-shade)"/><path d="${path}" fill="none" stroke="#4267cb" stroke-width="2.2" class="trace" pathLength="1"/>${dots}</svg>`;
}
function diagnostic(s) {
  const ratio=targetRatio(s.a.profit,s.t?.profit);
  const loss=s.t?retailGap(s.a,s.t).sort((a,b)=>a.value-b.value)[0]:null;
  const focus=loss?.value<-.005;
  const reason=focus?"首要减利因素 · "+loss.label:s.t?"暂无减利因素":"待补录经营目标";
  const cash=Number.isFinite(s.report?.cashDays)?`现金可覆盖 ${fmt(s.report.cashDays)} 天。`:"现金安全天数待核算。";
  return `<div class="section-head"><span>单店诊断　/　${String(s.index+1).padStart(2,"0")}</span>${s.report?badge(statusClass(s.report.grade),s.report.grade):badge("unknown","风险待核算")}</div>
    <h2>${esc(storeName(s.id))}</h2>
    <div class="store-dial"><button type="button" data-cell="profit" data-unit="${esc(s.id)}"><small>经营利润 ${icon('arrow')}</small><strong>${money(s.a.profit)}</strong><small>较目标　${retailDelta(s.a.profit,s.t?.profit,money)}</small></button>
    <div class="profit-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" stroke="#e9eef8"/><circle cx="50" cy="50" r="45" class="arc" pathLength="100" stroke="#4267cb" stroke-dasharray="${Math.max(0,Math.min(100,(ratio??0)*100))} 100" transform="rotate(-90 50 50)"/></svg>
    <div><b>${ratioLabel(ratio)}</b><small>利润达成率</small></div></div></div>
    <div class="store-insight"><b>${reason}</b><p>${focus?"减少利润 "+money(-loss.value)+"。":""}${cash}</p></div>
    <div class="store-trend-title"><b>利润趋势</b><small>${s.t?"橙线为本月目标 · ":""}万元</small></div>
    ${storeTrend(s.row)}
    <button type="button" class="button primary" data-drill="${esc(s.id)}">查看门店指标 ${icon("arrow")}</button>`;
}
function storeBoard(rows,risks) {
  const stores=overviewStores(rows,risks);
  const chosen=initialFocus(stores);
  return `<div class="store-board"><div>${storeMatrix(stores,chosen)}${storeRanking(stores,chosen)}</div>
    <section class="card pane store-info" id="store-info" aria-live="polite">${diagnostic(chosen)}</section></div>`;
}
document.addEventListener("click",event=>{
  const btn=event.target.closest("[data-focus-store]");
  if(!btn) return;
  const row=recordsFor(selection.month,btn.dataset.focusStore)[0];
  if (!row) return;
  selection.focusId=row.store;
  const rows=recordsFor(selection.month,"all");
  const risks=ready(row,"gold","risk")?riskRows([row]):[];
  const item=overviewStores([row],risks)[0];
  item.index=rows.indexOf(row);
  $("#store-info").innerHTML=diagnostic(item);
  for(const el of document.querySelectorAll("[data-focus-store][aria-pressed]")){
    el.setAttribute("aria-pressed", String(el.dataset.focusStore===row.store));
  }
  if (window.matchMedia("(max-width: 1100px)").matches) $("#store-info").scrollIntoView({block:"center"});
});

function storeAnalysisPage() {
  const rows=recordsFor();
  const hero=headline("门店分析",selection.month+" · 全部门店",pill("data","管理门店档案"));
  if (!rows.length) return hero+empty();
  return hero+storeBoard(rows,riskRows(rows.filter(row=>ready(row,"gold","risk"))))+
    part("各店经营明细","按经营利润降序，点击店名进入零售经营。",storeResults(rows));
}
