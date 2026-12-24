"use strict";

// Source values in 万元; per-redemption indicators are displayed in 元.
function operatingFacts(rows){
  const sums={};
  for(const k of ["plan","net","visits","visitPlan","offline","online","conversions","revenue","gross"])
    sums[k]=rows.length&&rows.every(r=>Number.isFinite(r[k]))?rows.reduce((v,r)=>v+r[k],0):null;
  const {plan,net,visits,visitPlan,offline,online,conversions,revenue,gross}=sums;
  const per=(amount,n)=>amount==null?null:divide(amount*10000,n);
  return {...sums,attainment:divide(net,plan),gap:plan!=null&&net!=null?plan-net:null,
    entry:divide(visits,visitPlan),deal:divide(offline,visits),
    adjusted:divide(offline,visits!=null&&online!=null?visits-online:null),
    upsell:divide(conversions,online),margin:divide(gross,revenue),share:divide(gross,net),
    perSale:per(revenue,conversions),perGain:per(gross,conversions),yield:per(gross,online),
    unused:online!=null&&conversions!=null&&online>=conversions?online-conversions:null};
}
function byOrg(rows,key){
  const groups=new Map();
  for(const row of rows){
    const name=row[key]||"未匹配";
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(row);
  }
  return [...groups].map(([name,list])=>({name,count:list.length,...operatingFacts(list)}))
    .sort((a,b)=>(b.attainment??-Infinity)-(a.attainment??-Infinity));
}
function reviewRows(rows){
  const avg=operatingFacts(rows);
  return rows.flatMap(r=>{
    const f=operatingFacts([r]),items=[];
    function issue(title,why,action){items.push([esc(r.name),esc(r.manager||"—"),title,why,action]);}
    if(f.gap>0)issue("净任务有缺口",fmt(f.gap)+" 万元","核对任务进度和剩余经营天数");
    if(f.entry!=null&&f.entry<1)issue("进店任务未满",pct(f.entry),"检查客流来源与活动执行");
    if(f.deal!=null&&avg.deal!=null&&f.deal<avg.deal&&f.entry>=1)
      issue("客流达标、成交偏低",pct(f.deal)+" / 区间均值 "+pct(avg.deal),"复盘门店接待与成交环节");
    if(f.upsell!=null&&avg.upsell!=null&&f.upsell<avg.upsell)
      issue("核销增购偏低",pct(f.upsell)+" / 区间均值 "+pct(avg.upsell),"复盘核销后的商品推荐");
    if(f.margin!=null&&avg.margin!=null&&f.margin<avg.margin)
      issue("增购毛利率偏低",pct(f.margin)+" / 区间均值 "+pct(avg.margin),"核查折扣和商品结构");
    if(f.conversions!=null&&f.online!=null&&f.conversions>f.online)issue("核销数据待查","增购量超过核销量","核对统计单位和导出范围");
    return items;
  });
}
const bizViews={goals:"目标达成",regions:"区域对标",managers:"店经理绩效",issues:"经营诊断",methods:"指标核对"};
function businessTable(view,rows){
  const first=["门店","店经理"];
  if(view==="issues")return {heads:[...first,"关注事项","依据","建议跟进"],rows:reviewRows(rows),note:"与当前筛选范围的加权均值比较，任务缺口按原表计算。未到期的缺口不代表最终未达标。"};
  if(view==="regions"||view==="managers"){
    const manager=view==="managers";
    return {heads:[manager?"店经理":"区域","门店数","净完成率 ↓","净毛利（万）","净任务（万）","进店达成率","核销增购率","增购毛利贡献"],
      rows:byOrg(rows,manager?"manager":"area").map(r=>[esc(r.name),r.count,pct(r.attainment),fmt(r.net),fmt(r.plan),pct(r.entry),pct(r.upsell),pct(r.share)]),
      note:manager?"按本表归档名单的经理姓名汇总，同名人员需核对。调动跨期的业绩须按明细核实。":"按本表归档的区域汇总。未匹配门店单列，避免漏计。"};
  }
  if(view==="goals")return {heads:[...first,"净任务（万）","净毛利（万）","待完成（万）","超额（万）","进店任务（组）","进店达成率"],
    rows:rows.map(r=>{const f=operatingFacts([r]);return [esc(r.name),esc(r.manager||"—"),fmt(f.plan),fmt(f.net),f.gap==null?"—":fmt(Math.max(0,f.gap)),f.gap==null?"—":fmt(Math.max(0,-f.gap)),fmt(f.visitPlan),pct(f.entry)];}),
    note:"待完成为净任务减净毛利，负差额列为超额。未提供目标时不推算。"};
  if(view==="methods")return {heads:["门店","原表成交率","成交组数 / 进店组数","扣除核销后试算","原表进店率","进店达成率复算","原表转化率","核销增购率复算"],
    rows:rows.map(r=>{const f=operatingFacts([r]);return [esc(r.name),...[r.dealRate,f.deal,f.adjusted,r.visitRate,f.entry,r.conversionRate,f.upsell].map(pct)];}),
    note:"扣除核销后试算＝成交组数 ÷（进店组数 − 核销量）。单位与重叠口径待确认，不用于考核。进店达成率＝进店组数 ÷ 进店任务。"};
}
function operationsStrip(rows,view){
  const f=operatingFacts(rows);
  const stats=view==="online"?[["核销增购率",pct(f.upsell)],["增购毛利率",pct(f.margin)],["毛利贡献",pct(f.share)],["单次核销增购毛利",money(f.yield)]]:
    [["进店任务达成",pct(f.entry)],["成交组数 / 进店组数",pct(f.deal)],["核销增购率",pct(f.upsell)],["增购毛利贡献",pct(f.share)]];
  return '<div class="biz-strip">'+stats.map(([title,v])=>`<div><span>${title}</span><b>${v}</b></div>`).join("")+'</div>';
}
function businessGuide(rows,report){
  const f=operatingFacts(rows);
  const formula=(label,text,value)=>[label,text,value];
  const data=[
    formula("净完成率",fmt(f.net)+" 万 ÷ "+fmt(f.plan)+" 万",pct(f.attainment)),
    formula("进店任务达成",fmt(f.visits)+" 组 ÷ "+fmt(f.visitPlan)+" 组",pct(f.entry)),
    formula("线下成交组率",fmt(f.offline)+" 组 ÷ "+fmt(f.visits)+" 组",pct(f.deal)),
    formula("核销增购率",fmt(f.conversions)+" ÷ "+fmt(f.online),pct(f.upsell)),
    formula("增购毛利率",fmt(f.gross)+" 万 ÷ "+fmt(f.revenue)+" 万",pct(f.margin)),
    formula("增购毛利贡献",fmt(f.gross)+" 万 ÷ "+fmt(f.net)+" 万",pct(f.share)),
    formula("每次增购销售额","增购额 × 10,000 ÷ 增购量",money(f.perSale)),
    formula("每次增购毛利","增购毛利 × 10,000 ÷ 增购量",money(f.perGain)),
    formula("每次核销增购毛利","增购毛利 × 10,000 ÷ 核销量",money(f.yield)),
    formula("线上核销转化率","核销量 ÷ 线上进店量","缺线上进店量"),
    formula("综合毛利率","净毛利 ÷ 销售额","需销售额核对")];
  return `<details class="biz-guide"><summary>查看指标公式与代入值</summary><p class="x-tip">${esc(report.file)} · 当前筛选 ${rows.length} 家。各比率先合计分子和分母再计算。核销和线下可能交叉，增购额及毛利已计入原表，不再累加。</p>${table(["指标","计算","结果"],data)}</details>`;
}
function businessScenario(rows){
  const f=operatingFacts(rows);
  if(!(f.online>0&&f.upsell!=null&&f.upsell<=1&&f.perGain!=null&&f.net!=null))return "";
  return `<details class="biz-guide"><summary>模拟核销增购提升</summary><p class="x-tip">假设核销量与每次增购毛利不变，只把增加的毛利计入净毛利。模拟不写入实际数据。</p>
    <label>增购率提升（百分点） <input type="range" min="0" step="0.1" max="${Math.max(0,Math.floor((1-f.upsell)*1000)/10)}" value="0" id="upsell-change"></label>
    <p class="x-note" id="upsell-result">${scenarioText(f,0)}</p></details>`;
}
function scenarioText(f,pp){
  const gain=f.online*pp/100*f.perGain;
  const next=f.net+gain/10000;
  return "提升 "+fmt(pp)+" 个百分点 · 增购率 "+pct(f.upsell+pp/100)+" · 毛利变化 "+money(gain)+" · 预计净毛利 "+fmt(next)+" 万 · 净完成率 "+pct(divide(next,f.plan));
}
document.addEventListener("input",e=>{
  if(e.target.id!=="upsell-change")return;
  const rows=periodMatch(periodBoard.pair).stores.filter(r=>!periodBoard.area||r.area===periodBoard.area);
  $("#upsell-result").textContent=scenarioText(operatingFacts(rows),Number(e.target.value));
});
function businessRail(){
  if(trial||!state.periodData?.reports.length)return "";
  const entries=[["traffic","客流与成交","retail"],["online","全渠道经营","competition"],["goals","目标达成","overview"],["regions","区域对标","stores"],["managers","店经理绩效","input"],["issues","经营诊断","risk"]];
  return '<small>经营报表</small>'+entries.map(([view,label,ic])=>`<a href="#overview" data-x="reportnav-${view}" ${activePage()==="overview"&&periodBoard?.view===view?'aria-current="page"':""}>${icon(ic)}${label}</a>`).join("");
}
function retailReportContext(){
  if(trial||!state.periodData?.reports.length)return "";
  const reports=state.periodData.reports;
  const rows=reports.filter(r=>reportMonth(r)===selection.month&&r.scope.mode!=="target")
    .flatMap(r=>r.rows).filter(r=>selection.store==="all"||r.storeId===selection.store);
  if(!rows.length){
    if(selection.store!=="all"||recordsFor().length)return "";
    return part("经营表分析","所选月份没有独立月报。可以直接查看已导入的区间数据。",buttonX("saved-0",esc(scopeName(reports[0]))+" · "+esc(reports[0].file)));
  }
  const f=operatingFacts(rows);
  return part("门店经营实绩",esc(selection.month)+" · "+rows.length+" 家门店 · 进店 "+fmt(f.visits)+" 组 · 成交 "+fmt(f.offline)+" 组 · 净毛利 "+fmt(f.net)+" 万元",
    operationsStrip(rows,"traffic")+'<p class="x-tip">原表按组统计。销售模型按实际开单数、件数和费用核算，不以成交组数代替开单数。</p>');
}
function switchReportView(view){
  if(!state.periodData?.reports.length||trial)return;
  if(!periodBoard?.pair.ops||periodBoard.data!==state.periodData)selectPeriod("0");
  periodBoard.view=view;
  location.hash="overview";
  render();window.scrollTo(0,0);
}
function directoryNotice(report,key){
  const current=state.periodData.people;
  const prior=report.directory;
  const label=prior?"随报表保存的名单 · "+esc(prior.file)+" · "+esc(prior.savedAt):
    current?"历史归属待核实 · 暂用当前名单":"尚未导入名单";
  return `<div class="directory-note">${label}${current&&(!prior||current.savedAt!==prior.savedAt||current.file!==prior.file)?buttonX("bind-"+key,"关联当前名单"):""}</div>`;
}
function assignDirectory(key){
  const source=state,data=source.periodData,report=data.reports[key],people=data.people;
  if(trial||!report||!people)return;
  modal("确认本期人员归属",`<p>仅将「${esc(report.file)}」${esc(scopeName(report))} 的人员归属改为「${esc(people.file)}」。请核实该名单适用于整个统计期。其他报表保持原样。</p>`,"确认关联",()=>{
    const reports=data.reports.map(r=>r===report?{...r,directory:people}:r);
    importCommit(source,{...source,periodData:{...data,reports}},"更新名单归属 · "+report.file,"bind");
    selectPeriod(String(key));render();return true;
  });
}
function pacePanel(report,rows){
  const s=report.scope;
  if(!s||s.kind==="range"||s.mode==="target")return "";
  return `<details class="biz-guide"><summary>目标进度与期末预测</summary>
    <p class="x-tip">按原表累计实际值及完整周期目标线性推算。请选择报表实际截止日，完整周期数据无需预测。</p>
    <label>统计截止日 <input type="date" min="${s.start}" max="${s.end}" id="pace-day"></label>
    <p class="x-note" id="pace-result">统计期 · ${s.start} 至 ${s.end}</p></details>`;
}
function paceResult(s,f,day){
  if(!dateOK(day)||day<s.start||day>s.end)return "请选择统计期内的截止日。";
  const elapsed=(Date.parse(day)-Date.parse(s.start))/86400000+1;
  const left=(Date.parse(s.end)-Date.parse(day))/86400000;
  const result=["时间进度 "+pct(elapsed/(elapsed+left)),"剩余 "+left+" 天"];
  if(left&&f.gap!=null)result.push("日均还需 "+money(Math.max(0,f.gap)*10000/left));
  if(f.net!=null)result.push((left?"预计期末净毛利 ":"期末净毛利 ")+fmt(f.net*(elapsed+left)/elapsed)+" 万");
  return result.join(" · ");
}
document.addEventListener("change",event=>{
  if(event.target.id==="pace-day"){
    const r=periodBoard.pair.ops;
    $("#pace-result").textContent=paceResult(r.scope,operatingFacts(periodRows(r,periodBoard.area)),event.target.value);
  }
});
