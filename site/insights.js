"use strict";

const chartKeys = ["sales", "gross", "expenses", "profit"];
const palette = ["#ad603e","#31816f","#9b782f","#496b96"];
let trendKey = "sales";

function historyFor(rows) {
  const ids = new Set(rows.map(r => r.store));
  return Array.from({length:6}, (_, i) => {
    const month = previousMonth(selection.month, 5-i);
    const same = recordsFor(month).filter(r => ids.has(r.store));
    return {month, value:same.length === rows.length ? retailSummary(same) : null};
  });
}

function seriesSvg(history, key, mini = false) {
  const color = palette[chartKeys.indexOf(key)];
  const points = history.map(d => d.value?.[key]);
  const valid = points.filter(Number.isFinite);
  const top = Math.max(...valid), bottom = Math.min(...valid);
  const height = mini ? 38 : 134, width = mini ? 210 : 580;
  const pad = mini ? 4 : 50, base = mini ? 5 : 30;
  const y = v => base + (top === bottom ? .5 : (top-v)/(top-bottom))*height;
  const x = i => pad + (width-2*pad)*i/5;
  const id = "ink-" + key + (mini ? "-small" : "");
  let path = "", fill = "", marks = "";
  points.forEach((v,i) => {
    if (!mini) marks += `<text x="${x(i)}" y="193">${history[i].month.slice(5)}月</text>`;
    if (!Number.isFinite(v)) return;
    const start = !Number.isFinite(points[i-1]);
    path += `${start?"M":"L"}${x(i)},${y(v)} `;
    fill += (start ? `M${x(i)},${height+base+4} ` : "") + `L${x(i)},${y(v)} `;
    if (!Number.isFinite(points[i+1])) fill += `L${x(i)},${height+base+4} Z `;
    marks += `<g><title>${history[i].month} · ${money(v)}</title><circle cx="${x(i)}" cy="${y(v)}" r="${mini ? 2.3 : 5}" fill="${color}" stroke="white" stroke-width="1.5"/>${mini ? "" : `<text x="${x(i)}" y="${y(v)-12}">${compact(v)}</text>`}</g>`;
  });
  return `<svg class="series ${mini?"spark":""}" role="img" aria-label="${metricSpecs[key][0]}，近六个月 ${points.map(compact).join("，")}" viewBox="0 0 ${width} ${mini?48:206}">
    <defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".23"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs>
    ${mini ? "" : [30,75,120,165].map(n=>`<path d="M10 ${n}H570" stroke="#e8e3dc" stroke-dasharray="4 4"/>`).join("")}
    <path d="${fill}" fill="url(#${id})"/><path class="trace" d="${path}" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" fill="none" pathLength="1"/>${marks}</svg>`;
}

function trendPanel(history) {
  return `<div class="segmented">${chartKeys.map(k=>`<button type="button" data-chart="${k}" aria-pressed="${trendKey===k}">${metricSpecs[k][0]}</button>`).join("")}</div>
    <div class="trend-scroll">${seriesSvg(history,trendKey)}</div>`;
}

function attainment(actual, target) {
  if (!target) return stepButton("input","补录本月目标");
  return `<div class="goals">${chartKeys.map((key,i)=>{
    const ratio = divide(actual[key],target[key]);
    const arc = Math.max(0,Math.min(1,ratio ?? 0))*100;
    return `<button type="button" data-inspect="${key}" data-paired>
      <svg viewBox="0 0 90 90"><circle cx="45" cy="45" r="38" stroke="#efede7"/><circle class="arc" cx="45" cy="45" r="38" stroke="${palette[i]}" pathLength="100" stroke-dasharray="${arc} 100" transform="rotate(-90 45 45)"/></svg>
      <b>${ratio===null?"—":fmt(Math.round(ratio*1000)/10)+"%"}</b><span>${key==="expenses"?"费用使用率":metricSpecs[key][0]}</span></button>`;
  }).join("")}</div>`;
}

function reviewHeader(rows, actual, target, gap, history) {
  const loss = gap.slice().sort((a,b)=>a.value-b.value)[0];
  const n = rows.filter(r=>hasGroup(r,"target")).length;
  const delta = target ? actual.profit-target.profit : 0;
  const message = target ? `${n} 家可比门店的经营利润${Math.abs(delta)<.005?"与目标持平":(delta>0?"高于":"低于")+"目标 "+money(Math.abs(delta))}。${loss?.value<-.005 ? `其中，${loss.label}对利润的负向影响最大，减少 ${money(-loss.value)}。` : "各项贡献均未出现明显负偏差。"}` : "尚无可比目标。填写目标后，可查看利润差异及其主要影响因素。";
  return `<section class="review"><div><strong>${esc(selection.month)}　经营摘要</strong><p>${message}</p></div><div><button type="button" class="button" id="print-review">导出月报</button><a href="./v1-classic/#retail">经典版 ↗</a></div></section>
    <div class="dashboard-grid">${part("经营趋势","近六个月 · 同店口径，缺失月份留空",`<div id="review-trend">${trendPanel(history)}</div>`)}
    ${part("目标达成率",n+" / "+rows.length+" 家可比 · 非正目标不计算比率",attainment(actual,target))}</div>`;
}

function waterfall(target, actual, gap) {
  let running = target.profit;
  const steps = [{label:"目标利润",start:0,end:running,key:"profit"}];
  gap.forEach(({label,value},i)=>{
    steps.push({label,start:running,end:running+value,key:retailLevers[i]?.[0] ?? "gross"});
    running += value;
  });
  steps.push({label:"实际利润",start:0,end:actual.profit,key:"profit"});
  const high = Math.max(...steps.map(s=>s.end),0), low = Math.min(...steps.map(s=>s.end),0);
  const y = v => 26+(high-v)/(high-low || 1)*148;
  return `<div class="fall-wrap"><div class="fall"><i style="top:${y(0)}px"></i>${steps.map(({label,start,end,key},i)=>{
    const total = !i || i===steps.length-1;
    const top = Math.min(y(start),y(end));
    return `<button type="button" data-inspect="${key}" data-paired title="${label} · ${money(end-start)}">
      <span style="top:${top-21}px">${total?compact(end):signed(end-start,compact)}</span>
      <b style="top:${top}px;height:${Math.max(1,Math.abs(y(end)-y(start)))}px;background:${total?"#506d91":end<start?"#be6850":"#39816f"}"></b>
      ${i===steps.length-1?"":`<i style="top:${y(end)}px"></i>`}<small>${label}</small></button>`;
  }).join("")}</div></div>`;
}

function heatCell(row,key,format) {
  const v = row.actual[key], t = hasGroup(row,"target") ? retail(row.target)[key] : null;
  const ratio = t>0 && Number.isFinite(v) ? v/t-1 : null;
  const score = ratio * (key==="expenses"?-1:1);
  const tint = ratio===null?"transparent":`rgba(${score>=0?"49,129,111":"196,88,58"},${.06+Math.min(.22,Math.abs(score))})`;
  return `<button type="button" class="heat" style="background:${tint}" data-cell="${key}" data-unit="${esc(row.store)}">${format(v)}<small>${ratio===null?"—":signed(ratio,pct)}</small></button>`;
}

function comparisonBars(items) {
  const max = Math.max(1,...items.map(([,v])=>Math.abs(v || 0)));
  return `<div class="compare">${items.map(([label,v],i)=>`<div><span>${label}</span><div><i style="width:${Math.abs(v || 0)/max*100}%;background:${v<0?"#ba6048":palette[i%4]}"></i></div><b>${money(v)}</b></div>`).join("")}</div>`;
}

function reverseProfit(a, desired) {
  if (!Number.isFinite(desired) || !(a.margin > 0)) return "请填写目标利润，并确保本月毛利率为正。";
  const sales = Math.max(0,(desired+a.expenses)/a.margin);
  const required = sales/a.sales;
  const conversion = a.conversion*required;
  return pairs([["所需销售额",money(sales)],["仅调整进店量",fmt(Math.ceil(a.visits*required-1e-9))+" 人"],
    ["仅调整成交率",conversion>1?"超过 100%，不可达":pct(conversion)],["仅调整件单价",money(a.unitPrice*required)],
    ["仅调整费用",desired>a.gross?"仅节费不可达":money(a.gross-desired)]]);
}

function reversePanel(a,t) {
  if (!a.sales) return "";
  const desired = t?.profit ?? Math.round(a.profit+a.sales*.01);
  return part("目标利润反推","每次只改变一个因素，其他项沿用本月实际。初值取完整目标，缺失时按利润率提高 1 个百分点试算。",
    `<label class="goal-input">目标经营利润（元）<input type="number" id="profit-goal" step="0.01" value="${desired.toFixed(2)}"></label><div id="reverse-results" aria-live="polite">${reverseProfit(a,desired)}</div>`);
}

document.addEventListener("click", event=>{
  const btn = event.target.closest("button");
  if (!btn) return;
  if (btn.dataset.chart) {
    trendKey = btn.dataset.chart;
    $("#review-trend").innerHTML = trendPanel(historyFor(recordsFor()));
    $(`[data-chart="${trendKey}"]`).focus({preventScroll:true});
  }
  if (btn.dataset.cell) inspectMetric(btn.dataset.cell,false,btn.dataset.unit);
  if (btn.id==="print-review") window.print();
  if (btn.dataset.preset) {
    const n = Number(btn.dataset.preset);
    for (const input of document.querySelectorAll("[data-lever]")) input.value = input.dataset.lever==="expenses" ? -n : n;
    updateProjection(false);
  }
});
document.addEventListener("input", event=>{
  if (event.target.id==="profit-goal") $("#reverse-results").innerHTML = reverseProfit(retailSummary(recordsFor()),event.target.valueAsNumber);
});

// Draw only non-negative, balanced paths. A loss is not an outgoing cash allocation.
function revenueFlow(a) {
  if (!a.sales || a.profit < 0) return part("销售收入分解","当期收入无法覆盖成本及费用，按金额列示亏损。",comparisonBars([["销售收入",a.sales],["销售成本",a.cost],["经营费用",a.expenses],["经营利润",a.profit]]));
  const size = value => value / a.sales * 144;
  const streams = [["销售成本",a.cost,"#6684a1",8],["固定费用",a.fixed,"#b58955",54],
    ["变动费用",a.variable,"#bd765e",100],["经营利润",a.profit,"#32816b",146]];
  let offset = 0;
  const paths = streams.map(([name,value,color,pad])=>{
    const y = 78+offset, end = pad+offset, h = size(value);
    offset += h;
    return `<g><title>${name} · ${money(value)}</title><path fill="${color}" fill-opacity=".35" d="M160 ${y} C335 ${y} 360 ${end} 510 ${end} v${h} C360 ${end+h} 335 ${y+h} 160 ${y+h}Z"/>
      <rect x="510" y="${end}" width="7" height="${h}" rx="2" fill="${color}"/>
      <text x="530" y="${end+h/2+5}">${name}　${pct(value/a.sales)}</text><text x="806" text-anchor="end" y="${end+h/2+5}">${compact(value)}</text></g>`;
  }).join("");
  return part("销售收入分解","按销售额占比展示成本、费用与利润，流带宽度表示金额。",`<div class="trend-scroll"><svg class="revenue" viewBox="0 0 820 304" role="img" aria-label="销售收入分解"><text x="10" y="143">销售收入</text><text x="10" y="166">${compact(a.sales)}</text><rect x="153" y="78" width="7" height="144" rx="3" fill="#655b4c"/>${paths}</svg></div>`);
}
