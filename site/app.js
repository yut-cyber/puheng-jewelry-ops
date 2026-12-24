"use strict";

const $ = selector => document.querySelector(selector);
const nf = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const fmt = value => Number.isFinite(value) ? nf.format(value) : "—";
const money = value => Number.isFinite(value) ? (value < 0 ? "−¥" : "¥") + fmt(Math.abs(value)) : "—";
const compact = value => Math.abs(value) >= 10000 ? money(value / 10000) + "万" : money(value);
const pct = value => Number.isFinite(value) ? fmt(value * 100) + "%" : "—";
const signed = (value, formatter) => (value > 0 ? "+" : "") + formatter(value);
const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, token => escapes[token]);
const labels = { green: "正常", amber: "关注", red: "预警", unknown: "待核实" };
const statuses = ["待执行", "执行中", "待复盘", "已验证"];
const monthValid = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const statusClass = status => ({ "红色预警": "red", "橙色预警": "orange", "黄色关注": "amber", "待核实": "unknown", "运行平稳": "green" }[status]);
const icons = {
  stores:'<path d="M4 11v10h16V11M2 8l2-5h16l2 5a3.3 3.3 0 0 1-6.66 0 3.34 3.34 0 0 1-6.68 0A3.33 3.33 0 0 1 2 8M9 21v-6h6v6"/>',
  wallet:'<path d="M3 7h18v13H3zM3 7l15-4v4m3 4h-6v5h6"/>',
  pie:'<path d="M10 3a9 9 0 1 0 11 11H10zM14 3v7h7A8 8 0 0 0 14 3z"/>',
  people:'<path d="M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8M2 21v-2a7 5 0 0 1 14 0v2M16 4q7 4 0 8m2 3q5 1 4 6"/>',
  export:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  toolkit: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 7V4h8v3M3 12h18M12 11v3"/>',
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
  retail: '<path d="M4 4v16h16M8 15l4-5 4 2 4-5"/>',
  gold: '<path d="M3 9l4-5h10l4 5-9 12L3 9Zm0 0h18M7 4l5 17 5-17"/>',
  risk: '<path d="M12 22c4-2 8-5 8-10V5l-8-3-8 3v7c0 5 4 8 8 10Z"/><path d="M12 8v5m0 3h.01"/>',
  competition: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  actions: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2m-6 8 2 2 4-4"/>',
  input: '<path d="M12 20h8M4 20l1-5L15 5l4 4L9 19l-5 1ZM13 7l4 4"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  up: '<path d="M4 16l7-7 4 4 5-7m-6 0h6v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const nav = [
  ["overview","经营总览"], ...Object.entries(models).map(([key, model]) => [key, model.name]),
  ["stores","门店分析"], ["actions","行动台账"], ["input","数据录入"], ["data","数据管理"]
];
const sections = Object.fromEntries(nav);
const storeKey = "puheng-workspace-v1-";
const liveMonth = () => businessMonth(new Date().toLocaleDateString("sv-SE"));
const newWorkspace = () => ({ version: 1, mode: "live", stores: [], records: [], tasks: [] });

const loadedSnapshots = new Map();
function load(mode) {
  try {
    const saved = localStorage.getItem(storeKey + mode);
    const data = saved ? validateWorkspace(JSON.parse(saved)) : null;
    loadedSnapshots.set(mode, saved);
    if (data) return data;
  } catch {
    queueMicrotask(() => notify("无法读取保存的数据，请检查浏览器权限或从备份恢复。"));
  }
  return mode === "live" ? newWorkspace() : seedWorkspace();
}
let selectedMode = "demo";
try { selectedMode = localStorage.getItem(storeKey + "mode") === "live" ? "live" : "demo"; } catch {}
let state;
let selection;
let toastTimer;
let chartObserver;
let dialogReturnFocus;

function initialMonth() {
  return state.records.map(record => record.month).sort().at(-1) ?? liveMonth();
}
function commit(next, message, restore = false) {
  if (trial) {
    if (restore || next.mode !== state.mode) { notify("请先退出模拟。"); return false; }
    state = next;
    render();
    notify("已更新模拟数据，未写入原工作区。");
    return true;
  }
  try {
    const key = storeKey + next.mode;
    if (!restore && localStorage.getItem(key) !== loadedSnapshots.get(next.mode)) {
      notify("本地记录已变化，本次保存已暂停。请先保留输入内容，再刷新页面核对。");
      return false;
    }
    const snapshot = JSON.stringify(next);
    localStorage.setItem(storeKey + "mode", next.mode);
    localStorage.setItem(key, snapshot);
    loadedSnapshots.set(next.mode, snapshot);
  } catch {
    notify("保存失败。请检查浏览器存储空间或隐私设置。");
    return false;
  }
  state = next;
  render();
  if (message) notify(message);
  return true;
}
function notify(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 3800);
}
const currentStore = () => state.stores.find(store => store.id === selection.store);
const storeName = id => state.stores.find(store => store.id === id)?.name ?? "未设置门店";
const activePage = () => Object.hasOwn(sections, location.hash.slice(1)) ? location.hash.slice(1) : "overview";
const recordsFor = (month = selection.month, store = selection.store) => state.records.filter(record => record.month === month && hasGroup(record, "actual") && (store === "all" || record.store === store));
const aggregate = (records, key) => retail(Object.fromEntries(retailFields.map(([field]) => [field, sum(records.map(record => record[key]), field)])));
function previousMonth(month, offset = 1) {
  const date = new Date(+month.slice(0, 4), +month.slice(5, 7) - 1 - offset, 1);
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}
const badge = (light, text = labels[light]) => `<span class="badge ${light}">${esc(text)}</span>`;
const pill = (target, text, extra = "") => `<button type="button" class="button ${extra}" data-go="${target}">${text}</button>`;
const headline = (title, note, action = "") => `<div class="page-head"><div><h1>${title}</h1><p>${note}</p></div>${action}</div>`;
const kpi = (label, value, foot = "", accent = "") => `<article class="kpi card ${accent}"><span class="kpi-label">${label}</span><strong>${value}</strong><div class="kpi-foot">${foot}</div></article>`;
const part = (title, desc, content, extra = "") => `<section class="card pane ${extra}"><div class="section-head"><div><h2>${title}</h2>${desc ? `<p>${desc}</p>` : ""}</div></div>${content}</section>`;
const pairs = rows => `<dl class="pairs">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
const table = (heads, rows) => `<div class="table-wrap"><table><thead><tr>${heads.map(head => `<th scope="col">${head}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const empty = (title = "本月暂无数据", text = "选择已填报的月份，或录入门店月度数据。", target = "input", action = "打开月度填报") =>
  `<section class="card empty"><div class="empty-icon">${icon(target === "actions" ? "actions" : "data")}</div><h2>${title}</h2><p>${text}</p>${pill(target, action)}</section>`;
const lightValue = entry => entry.unit === "percent" ? pct(entry.value) : Number.isFinite(entry.value) ? fmt(entry.value) + (entry.unit === "day" ? " 天" : " 分") : "—";

function render() {
  if (selection.store !== "all" && !currentStore()) selection.store = "all";
  chartObserver?.disconnect();
  const view = activePage();
  if (view==="overview" || view==="stores") selection.store="all";
  $("#navigation").innerHTML = nav.map(([key,label]) =>
    `${key==="retail"?businessRail()+"<small>专项模型</small>":key==="stores"?"<small>运营管理</small>":""}<a href="#${key}" ${key==="overview"&&state.periodData?.reports.length&&!trial?'data-x="reportnav-performance"':""} ${key===view&&!(view==="overview"&&periodBoard?.pair.ops&&["traffic","online","goals","regions","managers","issues"].includes(periodBoard.view))?'aria-current="page"':""}>${icon(key)}${label}</a>`).join("");
  const home=view==="overview";
    const hasPeriods=home&&!trial&&!!state.periodData;
    $("#overview-source").hidden=!hasPeriods;
    const saved=hasPeriods?periodDashboard():null;
    $("#month-filter").hidden=!!saved;
  $("#board-top").hidden=!home;
    $("#board-top").innerHTML=saved?`<div class="board-crumb">集团管理　›　<b>经营总览</b></div><div class="board-actions">已存至本浏览器 · ${state.mode==="demo"?"演示":"正式"}工作区 <button class="filing-link" data-go="data">管理数据 ${icon("arrow")}</button></div>`:home?boardProgress():"";
  $("#location").innerHTML=home?`<h1>集团门店总览</h1><small id="last-import">${trial?"临时模拟 · 原工作区未修改":esc(lastImportLabel(state))}</small>`:view==="data"?"数据管理":view==="stores"?"全部门店":"当前范围";
  $("#board-import").hidden=!home||!!trial;
    if(saved)$("#last-import").textContent="当前文件导入时间 · "+saved.stamp;
  $("#board-import").innerHTML=icon("export")+" 导入数据";
    $("#board-print").hidden=!home||!!saved;
  $("#board-print").innerHTML=icon("export")+" 导出月报";
  $("#store-filter").hidden=home || view==="stores";
  $("#trial-bar").hidden = !trial;
  $("#trial-bar").innerHTML = trial ? (trial.estimated?"估算数据 · ":"")+'模拟工作区 · 刷新后清除<button type="button" class="text-button" id="trial-simulate">利润模拟</button><button type="button" class="button" id="end-trial">退出模拟</button>' : "";
  document.title = sections[view] + " · 珠宝经营管理";
  $("#mode").innerHTML = trial ? "模拟工作区" : `<i></i> ${state.mode === "demo" ? "演示工作区" : "正式工作区"}`;
  $("#store-filter").innerHTML = `<select id="store" aria-label="门店"><option value="all">全部门店</option>${state.stores.map(store => `<option value="${esc(store.id)}">${esc(store.name)}</option>`).join("")}</select>`;
  $("#store").value = selection.store;
  $("#month").value = selection.month;
  $("#month").title = previousMonth(selection.month)+"-26 至 "+selection.month+"-25";
  if(home&&!saved)$("#last-import").textContent+=" · "+$("#month").title;
  const views = { overview, stores:storeAnalysisPage, actions: actionsPage, input: inputPage, data: dataPage };
  const page = $("#page");
    page.innerHTML = saved?saved.content:Object.hasOwn(models, view) ? modelPage(view) : views[view]();
  page.classList.remove("enter");
  requestAnimationFrame(() => page.classList.add("enter"));
  if (view === "overview" && $("#trend")) drawTrend();
}

function indicatorList(items) {
  return `<div class="signal-list">${items.map(item => `<div class="signal"><span class="signal-dot ${item.light}"></span><span>${item.name}</span><strong>${lightValue(item)}</strong>${badge(item.light)}</div>`).join("")}</div>`;
}
function riskRows(records) {
  return records.map(record => ({ record, report: risk(record, selection.month, state.stores.find(store => store.id === record.store).type) }))
    .sort((a, b) => ["红色预警", "橙色预警", "黄色关注", "待核实", "运行平稳"].indexOf(a.report.grade) - ["红色预警", "橙色预警", "黄色关注", "待核实", "运行平稳"].indexOf(b.report.grade));
}
function overview() {
  const rows = recordsFor();
  const linked=monthReports();
  if(!rows.length&&linked)return linked;
  if (!rows.length) return empty("本月尚无经营数据",trial?"请选择有经营实际的月份，或退出本次模拟。":"可直接导入 Excel，也可以手动填写经营实际。","input","手动填报");
  const report = retailSummary(rows);
  const risks = riskRows(rows.filter(row => ready(row, "gold", "risk")));
  const pending = filteredTasks().filter(task => task.status !== "已验证");
  const worst = risks[0];
  return groupCards(rows,report) + historyPanel() + linked + storeBoard(rows,risks) + `
    ${companySummary(rows,report,risks,pending)}
    <div class="dashboard-grid">
      <section class="card pane trend-panel">
        <div class="section-head"><div><h2>经营趋势</h2><p>近六个月 · 单位 万元</p></div><div class="segmented" aria-label="趋势指标">${["sales", "profit"].map(key => `<button type="button" data-series="${key}" aria-pressed="${key === selection.series}">${key === "sales" ? "销售额" : "经营利润"}</button>`).join("")}</div></div>
        <div class="chart" id="trend"><canvas aria-label="近六个月经营趋势" role="img"></canvas><div class="chart-tip" hidden></div></div>
        <details class="trend-values"><summary>查看趋势数据</summary>${table(["月份", selection.series === "sales" ? "销售额" : "经营利润"], trendPoints().map(point => [point.month, compact(point.value)]))}</details>
      </section>
      <section class="card pane"><div class="section-head"><div><h2>风险监测</h2><p>${worst ? esc(storeName(worst.record.store)) : "等待风险填报"}</p></div>${worst ? badge(statusClass(worst.report.grade), worst.report.grade) : ""}</div>${worst ? indicatorList(worst.report.indicators) : '<p class="notice">填写黄金和风险数据后计算风险信号。</p>'}<button type="button" class="text-button" data-go="risk">查看风险详情 ${icon("arrow")}</button></section>
    </div>
    ${part("待跟进事项", pending.length ? pending.length + " 项待执行或复盘" : "当前月份暂无待跟进事项", pending.length ? taskTable(pending.slice(0, 4)) : "", "overview-tasks")}`;
}

function trendPoints() {
  return Array.from({ length: 6 }, (_, i) => {
    const month = previousMonth(selection.month, 5 - i);
    const records = recordsFor(month);
    return { month, value: records.length ? aggregate(records, "actual")[selection.series] : null };
  });
}

function drawTrend() {
  const container = $("#trend");
  const canvas = container.querySelector("canvas");
  const tip = container.querySelector(".chart-tip");
  const points = trendPoints();
  let spots = [];
  const paint = hovered => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const values = points.map(point => point.value).filter(Number.isFinite);
    const rawMin = Math.min(0, ...values);
    const span = Math.max(...values, 10000) - rawMin;
    const magnitude = Math.pow(10, Math.floor(Math.log10(span / 4)));
    const step = Math.ceil(span / 4 / magnitude) * magnitude;
    const low = Math.floor(rawMin / step) * step;
    const high = Math.ceil(Math.max(...values, low + step) / step) * step;
    const chart = { left: width < 450 ? 38 : 49, right: width - 16, top: 14, bottom: height - 27 };
    const toY = value => chart.bottom - (value - low) / (high - low) * (chart.bottom - chart.top);
    ctx.font = "11px system-ui";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let value = low; value <= high; value += step) {
      const y = toY(value);
      ctx.strokeStyle = "#eaeaf0";
      ctx.beginPath();
      ctx.moveTo(chart.left, y);
      ctx.lineTo(chart.right, y);
      ctx.stroke();
      ctx.fillStyle = "#757680";
      ctx.fillText(fmt(value / 10000), chart.left - 8, y);
    }
    spots = points.map((point, index) => ({
      ...point, x: chart.left + (chart.right - chart.left) * index / 5,
      y: point.value === null ? null : toY(point.value)
    }));
    const segments = [];
    let group = [];
    spots.forEach(point => {
      ctx.fillStyle = "#757680";
      ctx.textAlign = "center";
      ctx.fillText(Number(point.month.slice(5)) + " 月", point.x, chart.bottom + 15);
      if (point.y !== null) group.push(point);
      else if (group.length) { segments.push(group); group = []; }
    });
    if (group.length) segments.push(group);
    const gradient = ctx.createLinearGradient(0, chart.top, 0, chart.bottom);
    gradient.addColorStop(0, "rgba(0,113,227,.17)");
    gradient.addColorStop(1, "rgba(0,113,227,.015)");
    for (const segment of segments) {
      const [first] = segment;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      segment.slice(1).forEach(point => ctx.lineTo(point.x, point.y));
      ctx.lineTo(segment.at(-1).x, chart.bottom);
      ctx.lineTo(first.x, chart.bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      segment.slice(1).forEach(point => ctx.lineTo(point.x, point.y));
      ctx.strokeStyle = "#0071e3";
      ctx.lineWidth = 2.7;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    for (const [i, point] of spots.entries()) {
      if (point.y === null) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, i === hovered ? 5.5 : 3.6, 0, 2 * Math.PI);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.strokeStyle = "#0071e3";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  };
  container.addEventListener("pointermove", event => {
    const x = event.clientX - container.getBoundingClientRect().left;
    const index = spots.reduce((best, spot, i) => Math.abs(x - spot.x) < Math.abs(x - spots[best].x) ? i : best, 0);
    if (!spots[index] || spots[index].y === null) { tip.hidden = true; paint(); return; }
    paint(index);
    const point = spots[index];
    tip.textContent = `${point.month}  ${money(point.value)}`;
    tip.hidden = false;
    tip.style.left = Math.max(4, Math.min(point.x - tip.offsetWidth / 2, container.clientWidth - tip.offsetWidth - 4)) + "px";
    tip.style.top = Math.max(-6, point.y - 42) + "px";
  });
  container.addEventListener("pointerleave", () => { tip.hidden = true; paint(); });
  chartObserver = new ResizeObserver(() => paint());
  chartObserver.observe(container);
  paint();
}
const hasGroup = (record, group) => !record.included || record.included.includes(group);
const ready = (record, ...groups) => groups.every(group => hasGroup(record, group));
function focusStore(prompt) {
  return part("选择门店", prompt, `<div class="store-choices">${state.stores.map(store => `<button class="store-choice" type="button" data-store="${esc(store.id)}"><span>${esc(store.name)}<small>${esc(store.type)}</small></span>${icon("arrow")}</button>`).join("")}</div>`);
}
const retailLevers = [
  ["visits", "进店量", fmt], ["conversion", "组均单数", fmt], ["unitPrice", "件单价", money],
  ["attachment", "连带率", fmt], ["margin", "毛利率", pct], ["expenses", "费用", money, true]
];
const retailMetrics = [...retailLevers, ["sales", "销售额", money], ["gross", "毛利额", money], ["profit", "经营利润", money]];

function retailSummary(rows, group = "actual") {
  const inputs = rows.map(row => {
    const input = row[group];
    if (group === "actual" && input.inventory === undefined && hasGroup(row, "risk")) {
      return { ...input, inventory: row.risk.averageStock };
    }
    return input;
  });
  const fields = [...retailFields, ...retailExtras].filter(([key]) => inputs.every(input => Number.isFinite(input[key])));
  return retail(Object.fromEntries(fields.map(([key]) => [key, sum(inputs, key)])));
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  const half = sorted.length / 2;
  if (!sorted.length) return null;
  return sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half-1] + sorted[half]) / 2;
}

function retailDelta(value, target, format, inverse = false) {
  if (!Number.isFinite(value) || !Number.isFinite(target)) return "—";
  const diff = Math.abs(value - target) < 1e-9 ? 0 : value - target;
  const color = !diff ? "" : (inverse ? diff < 0 : diff > 0) ? "positive" : "negative";
  return `<span class="${color}">${signed(diff, format)}</span>`;
}

function retailMatrix(rows, matched, actual, target, peers, tasks) {
  const content = retailMetrics.map(([key, label, format, inverse]) => {
    const valid = peers.filter(p => Number.isFinite(p.actual[key]));
    const worst = valid.sort((a,b) => (inverse ? -1 : 1) * (a.actual[key] - b.actual[key]))[0];
    const pick = currentStore()?.id ?? worst?.store ?? rows[0].store;
    const action = tasks.find(task => task.retailKey === key || (!task.retailKey && task.metric.startsWith(label)));
    const edit = action ? `<button type="button" class="text-button" data-edit-task="${esc(action.id)}">${esc(action.title)}</button><small>${esc(action.owner)} · ${esc(action.status)}</small>` : "";
    const add = `<button type="button" class="text-button" data-task="零售诊断" data-target-store="${esc(pick)}" data-retail-key="${key}" data-metric="${label} · 对照月度目标复盘" data-title="核查${label}偏差">＋ 跟进</button>`;
    const a = actual?.[key], t = target?.[key];
    return [`<button type="button" class="metric-link" data-inspect="${key}" data-paired>${label} ${icon("input")}</button>`, format(a), format(t), retailDelta(a, t, format === pct ? v => fmt(v * 100) + " 个百分点" : format, inverse),
      t > 0 && Number.isFinite(a) ? retailDelta(a / t, 1, pct, inverse) : "—",
      format(median(valid.map(p => p.actual[key]))),
      valid.length > 1 && valid[0].actual[key] !== valid.at(-1).actual[key] ? `${esc(storeName(worst.store))}<small>${format(worst.actual[key])}</small>` : "—", edit ? edit + add : add];
  });
  return part("经营目标与集团对标", `${matched.length} / ${rows.length} 家已填目标 · 实际与目标仅比较已配对门店，未填目标时展示本期实际。差异率按正目标计算。`,
    table(["指标", "实际", "目标", "差额", "差异率", "集团 P50", "集团极值¹", "本周行动 / 负责人"], content) +
    `<p class="retail-note">集团 P50 为当月各店有效值的中位数。¹ 费用取最高值，其余取最低值，金额受门店规模影响。比率差额按百分点理解。每项优先显示最早到期行动。</p>`, "retail-table");
}

function scenarioResult(a, changes) {
  const next = retailScenario(a, changes);
  if (!next) return "请确保毛利率不超过 100%，连带率不低于 1。";
  return comparisonBars([["实际利润",a.profit],["模拟利润",next.profit]]) + `预计销售额 ${compact(next.sales)} · 毛利额 ${compact(next.gross)}<br>预计利润 <strong>${money(next.profit)}</strong>　${retailDelta(next.profit, a.profit, money)}`;
}

function retailSimulation(a) {
  if (!a.sales) return part("利润模拟", "当月无销售额，暂时无法按比例模拟。", "");
  const controls = retailLevers.map(([key,label]) =>
    `<label>${label}<input type="range" data-lever="${key}" min="-20" max="20" step="1" value="0"><output>0%</output></label>`).join("");
  const effects = retailLevers.map(([key,label]) => {
    const change = key === "expenses" ? -5 : 5;
    const next = retailScenario(a, { [key]: change });
    return [label, change > 0 ? "+5%" : "−5%", next ? retailDelta(next.profit, a.profit, money) : "超出范围",
      next && a.profit > 0 ? signed((next.profit - a.profit) / a.profit, pct) : "—"];
  });
  return `<div class="split-grid">` + part("利润模拟", "滑动调整相对变化幅度，未调整项保持不变。仅供试算，不写入实际。",
    `<div class="segmented presets"><button type="button" data-preset="-2">保守 −2%</button><button type="button" data-preset="0">基准</button><button type="button" data-preset="5">积极 +5%</button></div><p class="retail-note">五项经营指标同向变化，费用反向变化。</p><div class="retail-sliders">${controls}</div><div id="retail-projection" class="callout" aria-live="polite">${scenarioResult(a, {})}</div><button type="button" id="reset-retail" class="text-button">还原实际值</button>`) +
    part("单项敏感性分析", "每次只改变一项。实际利润为零或亏损时不列增幅。", table(["指标", "变化", "利润变化", "利润增幅"], effects)) + "</div>";
}

function updateProjection(reset) {
  const changes = {};
  for (const input of document.querySelectorAll("[data-lever]")) {
    if (reset) input.value = 0;
    changes[input.dataset.lever] = +input.value;
    input.nextElementSibling.textContent = signed(+input.value, fmt) + "%";
  }
  $("#retail-projection").innerHTML = scenarioResult(retailSummary(recordsFor()), changes);
}
document.addEventListener("input", event => {
  if (event.target.dataset.lever) updateProjection(false);
});
document.addEventListener("click", event => {
  if (event.target.id === "reset-retail") updateProjection(true);
});

const retailSupplement = [
  ["orders","成交单数",fmt], ["units","成交件数",fmt], ["atv","客单价",money], ["cost","销售成本",money],
  ["fixed","固定费用",money], ["variable","变动费用",money], ["expenseRate","费用率",pct], ["profitRate","利润率",pct],
  ["entry","入店率",pct], ["repurchase","复购率",pct], ["density","坪效",money], ["staffGross","人均毛利",money],
  ["turnover","库存周转天数",fmt], ["breakeven","保本销售额",money], ["safety","安全边际率",pct],
  ["rentRate","租金率",pct], ["payrollRate","人事率",pct], ["marketingRate","营销率",pct], ["adminRate","管理率",pct]
];

function retailDetails(a, paired, target) {
  return `<div class="split-grid">` + part("费用构成", "固定与变动费用相加。按用途拆分的费率以销售额为分母。",
    pairs([["固定费用", money(a.fixed)], ["变动费用", money(a.variable)], ["费用率", pct(a.expenseRate)],
      ["租金率", pct(a.rentRate)], ["人事率", pct(a.payrollRate)], ["营销率", pct(a.marketingRate)], ["管理率", pct(a.adminRate)]])) +
    part("经营效率与保本", "沿用零售计算器的 30 天周转口径，保本销售额按固定费用 ÷ 毛利率计算。",
      pairs([["入店率", pct(a.entry)], ["复购率（按店汇总）", pct(a.repurchase)], ["月坪效 / ㎡", money(a.density)],
        ["月人均毛利", money(a.staffGross)], ["库存周转天数", fmt(a.turnover)], ["保本销售额", money(a.breakeven)], ["安全边际率", pct(a.safety)]])) +
    `</div>` + (target ? `<details class="card pane retail-extra"><summary>查看成交、费用与效率的目标明细</summary>${table(["指标", "配对门店实际", "目标"], retailSupplement.map(([key,label,format]) => [label, format(paired[key]), format(target[key])]))}</details>` : "") +
    `<p class="retail-note">— 表示缺少数据或无法计算。可在「录入与目标」补充经营数据。汇总指标需要所有选中门店的相关数据齐全。</p>`;
}

// Retail indicators are derived from the same monthly inputs as the full form.
const metricSpecs = {
  sales: ["销售额", "进店组数 × 组均单数 × 件单价 × 连带率", "sales visits orders units", a =>
    [fmt(a.visits), fmt(a.conversion), money(a.unitPrice), fmt(a.attachment)].join(" × ")],
  gross: ["毛利额", "销售额 − 销售成本", "sales cost", a => money(a.sales)+" − "+money(a.cost)],
  expenses: ["经营费用", "固定费用 + 变动费用", "fixed variable", a => money(a.fixed)+" + "+money(a.variable)],
  profit: ["经营利润", "毛利额 − 经营费用", "sales cost fixed variable", a => money(a.gross)+" − "+money(a.expenses)],
  margin: ["毛利率", "毛利额 ÷ 销售额", "sales cost", a => money(a.gross)+" ÷ "+money(a.sales), pct],
  conversion: ["组均单数", "成交单数 ÷ 进店组数", "visits orders units", a => fmt(a.orders)+" ÷ "+fmt(a.visits), fmt],
  attachment: ["连带率", "成交件数 ÷ 成交单数", "units orders visits", a => fmt(a.units)+" ÷ "+fmt(a.orders), fmt],
  unitPrice: ["件单价", "销售额 ÷ 成交件数", "sales units orders", a => money(a.sales)+" ÷ "+fmt(a.units)],
  atv: ["客单价", "销售额 ÷ 成交单数", "sales orders visits units", a => money(a.sales)+" ÷ "+fmt(a.orders)],
  visits: ["进店量", "当月进店组数", "visits orders", a => fmt(a.visits)+" 组", fmt],
  orders: ["成交单数", "当月有效成交订单", "orders visits units", a => fmt(a.orders)+" 单", fmt],
  units: ["成交件数", "当月实际销售件数", "units orders", a => fmt(a.units)+" 件", fmt]
};

function metricCard(key, label, value, foot, history) {
  return `<button type="button" class="kpi card inspect" data-inspect="${key}"><span class="kpi-label">${label} ${icon("arrow")}</span><strong>${value}</strong>${history ? seriesSvg(history,key,true) : ""}<span class="kpi-foot">${foot}</span></button>`;
}

function metricComparison(key, actual, target, comparable = actual) {
  const [,,,expression, format = money] = metricSpecs[key];
  const row = (title, data) => `<div class="calc-line"><span>${title}</span><span>${data ? expression(data) : "尚未填报"}</span><b>${data ? format(data[key]) : "—"}</b></div>`;
  const diff = format === pct ? value => fmt(value * 100) + " 个百分点" : format;
  return row("实际", actual) + (comparable !== actual ? row("可比实际", comparable) : "") + row("目标", target) +
    `<div class="calc-delta">实际与目标差额 ${retailDelta(comparable[key], target?.[key], diff, key === "expenses")}</div>`;
}

function inspectMetric(key, pairedOnly = false, storeId = null) {
  const [label, formula, fields] = metricSpecs[key];
  const rows = storeId ? recordsFor(selection.month, storeId) : recordsFor();
  const paired = rows.filter(row => hasGroup(row, "target"));
  const scope = pairedOnly && paired.length ? paired : rows;
  const dialog = $("#dialog");
  const month = selection.month;
  let row, dirty = false;
  dialogReturnFocus = document.activeElement;
  dialog.classList.add("metric-dialog");
  dialog.innerHTML = `<form id="metric-form">
    <div class="dialog-title"><div><small>${esc(month)}　/　零售经营</small><h2 id="dialog-title">${label}核算</h2></div><button type="button" class="close" aria-label="关闭">×</button></div>
    <div class="calc-formula">${icon("retail")}${formula}</div>
    <label class="calc-store">核算范围<select id="metric-store">
      ${scope.length > 1 ? `<option value="">${pairedOnly ? "目标配对门店" : "全部门店"} · ${scope.length} 家</option>` : ""}
      ${scope.map(r => `<option value="${esc(r.store)}">${esc(storeName(r.store))}</option>`).join("")}</select></label>
    <div id="metric-result" aria-live="polite"></div>
    <p id="metric-note" class="retail-note"></p>
    <div id="metric-inputs"></div>
    <p id="metric-error" role="alert" class="form-error"></p>
    <div class="dialog-actions"><button type="button" class="button cancel">关闭</button><button class="button primary" type="submit">保存修改</button></div>
  </form>`;
  const form = $("#metric-form"), select = $("#metric-store"), inputs = $("#metric-inputs");
  const submit = form.querySelector('[type="submit"]');
  const cancel = form.querySelector(".cancel");
  const preview = $("#metric-result"), error = $("#metric-error");
  function paint(addTarget = false) {
    row = scope.find(r => r.store === select.value);
    dirty = false;
    select.disabled = false;
    cancel.textContent = "关闭";
    submit.hidden = !row;
    submit.disabled = true;
    inputs.innerHTML = "";
    inputs.className = "";
    error.textContent = "";
    if (!row) {
      const actual = retailSummary(scope);
      const partial = paired.length && paired.length !== scope.length;
      preview.innerHTML = metricComparison(key, actual, paired.length ? retailSummary(paired, "target") : null, partial ? retailSummary(paired) : actual);
      $("#metric-note").textContent = (partial ? `差额仅比较已填目标的 ${paired.length} 家门店。` : "") + "选择门店即可修改本月数据，汇总结果将自动更新。";
      inputs.innerHTML = `<div class="store-picks">${scope.map(r => `<button type="button" data-pick="${esc(r.store)}">${esc(storeName(r.store))} ${icon("input")}</button>`).join("")}</div>`;
      return;
    }
    const target = hasGroup(row,"target") || addTarget;
    preview.innerHTML = metricComparison(key,retail(row.actual),hasGroup(row,"target") ? retail(row.target) : null);
    $("#metric-note").textContent = "修改原始数据即可预览。展示值经四舍五入，核算使用完整精度。" +
      (key === "sales" ? "销售额按实收录入，组均单数、件单价与连带率自动反算。" : "");
    const keys = addTarget ? retailFields.map(([id]) => id) : fields.split(" ");
    const extras = retailExtras.filter(([id]) => {
      const related = ["rent","payroll","marketing","admin"].includes(id) ? keys.includes("fixed") :
        id === "passing" ? keys.includes("visits") : ["buyers","repeat"].includes(id) && keys.includes("orders");
      return related && (row.actual[id] !== undefined || (target && row.target[id] !== undefined));
    });
    const fieldRow = (id, title, unit, step = .01) => {
      const cell = group => `<input type="number" aria-label="${group === "actual" ? "实际" : "目标"}${title}" name="${group}-${id}" step="${step}" min="0" max="1000000000000" value="${addTarget && group === "target" ? "" : row[group][id] ?? ""}" ${retailFields.some(([k]) => k === id) ? "required" : ""}>`;
      return `<div><span>${title}<small> ${unit}</small></span>${cell("actual")}${target ? cell("target") : ""}</div>`;
    };
    inputs.className = target ? "calc-fields" : "calc-fields single";
    inputs.innerHTML = `<div><b>本月数据</b><b>实际</b>${target ? "<b>目标</b>" : ""}</div>` +
      keys.map(id => fieldRow(...retailFields.find(([k]) => k === id))).join("") +
      (extras.length ? `<details><summary>关联数据明细</summary>${extras.map(field => fieldRow(...field)).join("")}</details>` : "") +
      (!target ? '<button type="button" class="text-button" data-new-target>＋ 补录本月目标</button>' : "");
    if (addTarget) $("#metric-note").textContent = "请填写完整的七项目标数据。未发生的项目填 0。";
  }
  function draft() {
    const next = { ...row };
    if (!hasGroup(row,"target") && inputs.querySelector('[name="target-sales"]')) next.included = [...row.included,"target"];
    for (const group of ["actual","target"]) {
      if (!hasGroup(next, group)) continue;
      const values = hasGroup(row,group) ? { ...row[group] } : {};
      for (const input of inputs.querySelectorAll(`input[name^="${group}-"]`)) {
        const id = input.name.split("-")[1];
        if (input.value === "") delete values[id];
        else values[id] = input.valueAsNumber;
      }
      if (retailFields.some(([id]) => values[id] === undefined)) throw new Error(group === "actual" ? "请填写完整的实际数据。" : "请填写完整的目标数据。");
      validateGroup(group, values);
      next[group] = values;
    }
    return next;
  }
  function update() {
    error.textContent = "";
    submit.disabled = true;
    try {
      const next = draft();
      const a = retail(next.actual);
      preview.innerHTML = metricComparison(key, a, hasGroup(next,"target") ? retail(next.target) : null) +
        `<div class="calc-impact">预计经营利润 <b>${money(a.profit)}</b>　较保存前 ${retailDelta(a.profit, retail(row.actual).profit, money)}</div>`;
      submit.disabled = !dirty || !form.checkValidity();
      return next;
    } catch (e) {
      preview.innerHTML = '<p class="retail-note">数据待核对，暂缓计算。</p>';
      error.textContent = e.message;
      if (inputs.querySelector("details") && /费用|会员|路过/.test(e.message)) inputs.querySelector("details").open = true;
    }
  }
  inputs.oninput = () => {
    dirty = true;
    select.disabled = true;
    const addButton = inputs.querySelector("[data-new-target]");
    if (addButton) addButton.hidden = true;
    cancel.textContent = "放弃修改";
    update();
  };
  select.onchange = () => paint();
  inputs.onclick = event => {
    if (event.target.closest("[data-new-target]")) {
      paint(true);
      inputs.querySelector('[name="target-visits"]').focus();
      return;
    }
    const pick = event.target.closest("[data-pick]");
    if (pick) { select.value = pick.dataset.pick; paint(); }
  };
  const close = () => dialog.close();
  form.querySelector(".close").onclick = cancel.onclick = close;
  form.onsubmit = event => {
    event.preventDefault();
    if (!row || !dirty) return;
    const next = update();
    if (!next || submit.disabled) return;
    if (!state.records.includes(row)) { error.textContent = "数据已更新，请重新打开核算窗口。"; return; }
    if (commit({ ...state, records:state.records.map(r => r === row ? next : r) }, "本月数据已保存，经营指标已更新。")) close();
    else error.textContent = "保存未完成，请核对本地存储权限或其他窗口中的修改。";
  };
  dialog.addEventListener("close", () => {
    dialog.classList.remove("metric-dialog");
    if (!dialogReturnFocus?.isConnected) document.querySelector(`[data-inspect="${key}"]`)?.focus({preventScroll:true});
  }, {once:true});
  paint();
  dialog.showModal();
}

function retailPage() {
  const rows = recordsFor();
  const peers = recordsFor(selection.month, "all").map(row => ({ ...row, actual: retail(row.actual) }));
  const tasks = filteredTasks().filter(task => task.source === models.retail.source);
  const matched = rows.filter(row => hasGroup(row, "target"));
  const a = retailSummary(rows);
  const t = matched.length ? retailSummary(matched, "target") : null;
  const matchedActual = matched.length ? retailSummary(matched) : a;
  const gap = t ? retailGap(matchedActual, t) : [];
  const history = historyFor(rows);
  const leader = gap.slice().sort((left, right) => left.value - right.value)[0];

  const priorityStore = leader && matched.slice().sort((left, right) => {
    const impact = row => retailGap(retail(row.actual), retail(row.target)).find(item => item.label === leader.label)?.value ?? 0;
    return impact(left) - impact(right);
  })[0];
  const flow = retailLevers.slice(0,4).concat([["sales","销售额",compact]]);
  const last = history.at(-2).value;
  const prior = recordsFor(previousMonth(selection.month,12)).filter(r=>rows.some(row=>row.store===r.store));
  const year = prior.length===rows.length ? retailSummary(prior) : null;
  const trend = key => `环比 ${retailDelta(a[key], last?.[key], compact, key === "expenses")} · 同比 ${retailDelta(a[key], year?.[key], compact, key === "expenses")}`;
  return `<div class="kpis">${chartKeys.map(key=>metricCard(key,metricSpecs[key][0],compact(a[key]),trend(key),history)).join("")}</div>` +
    reviewHeader(rows,matchedActual,t,gap,history) +
    part("销售构成与利润核算", `${esc(selection.month)} · ${esc(currentStore()?.name ?? rows.length + " 家门店")} · 点击指标查看并调整本月数据 · 费用率 ${pct(a.expenseRate)} · 经营利润率 ${pct(a.profitRate)}`,
      `<div class="retail-flow">${flow.map(([key,label,format]) => `<div><button type="button" data-inspect="${key}"><span>${label}</span><strong>${format(a[key])}</strong></button></div>`).join("")}</div>
      <div class="retail-facts"><button type="button" data-inspect="orders">成交 <b>${fmt(a.orders)} 单</b></button><button type="button" data-inspect="units">售出 <b>${fmt(a.units)} 件</b></button><button type="button" data-inspect="atv">客单价 <b>${money(a.atv)}</b></button></div><div class="profit-chain"><button data-inspect="sales">销售额 ${compact(a.sales)}</button> × <button data-inspect="margin">毛利率 ${pct(a.margin)}</button> → <button data-inspect="gross">毛利 ${compact(a.gross)}</button> − <button data-inspect="expenses">费用 ${compact(a.expenses)}</button> = <button data-inspect="profit">经营利润 ${compact(a.profit)}</button></div>`) +
    `<div class="split-grid">${part("利润差异拆解", "按客流、成交、件单价、连带率、毛利率、费用顺序替换", matched.length ? `
      ${waterfall(t,matchedActual,gap)}
      ${leader.value < -.01 ? `<div class="callout">优先核查 <strong>${leader.label}</strong>，对利润缺口的影响最大。 <button class="text-button" type="button" data-task="零售诊断" data-target-store="${esc(priorityStore.store)}" data-metric="${leader.label} · 核查差异" data-title="核查${leader.label}偏差">创建行动 ${icon("arrow")}</button></div>` : ""}` : '<p class="notice">录入同月目标后生成贡献拆解。</p>')}

    ${part("利润差额核对", "仅统计同月已录入目标的门店", t ? pairs([["对比门店", matched.length + " 家"], ["目标利润", money(t.profit)], ["实际利润", money(matchedActual.profit)], ["实际减目标", retailDelta(matchedActual.profit, t.profit, money)], ["贡献合计", signed(sum(gap, "value"), money)]]) : stepButton("input","补录目标"))}</div>` +
    retailMatrix(rows, matched, matchedActual, t, peers, tasks) +
    part("门店经营热力图", "按经营利润排序。下方为相对目标偏差，绿色表示达标，陶红表示未达标，费用越低越好。点击数值查看单店。", table(["门店", ...retailMetrics.map(m => m[1]), "利润差额"],
      peers.sort((x,y) => y.actual.profit - x.actual.profit).map(row => [
        `<button type="button" class="text-button" data-store="${esc(row.store)}">${esc(storeName(row.store))}</button>`,
        ...retailMetrics.map(([key,,format]) => heatCell(row,key,format)),
        hasGroup(row,"target") ? retailDelta(row.actual.profit, retail(row.target).profit, money) : "—"
      ])), "retail-table") +
    revenueFlow(a) + retailDetails(a, matchedActual, t) + retailSimulation(a) + reversePanel(a,matched.length===rows.length?t:null) +
    part("本月改善行动", "点击行动名称更新责任人、截止日期和验证结果。", tasks.length ? taskTable(tasks) : '<p class="notice">在上方目标对标表中选择指标，登记本周行动。</p>');
}

function goldPage() {
  const rows = recordsFor().filter(row => ready(row, "gold"));
  const reports = rows.map(row => ({ row, g: gold(row.gold, retail(row.actual).expenses) }));
  const list = reports.map(item => item.g);
  const gross = sum(list, "gramGross");
  const grams = sum(list, "grams");
  const operating = sum(list, "operating");
  const scenarioCapital = reports.reduce((total, { row, g }) => total + g.exposure * row.gold.base * rate(selection.scenario), 0);
  return `<div class="kpis">${kpi("黄金交付", fmt(grams) + " 克", rows.length + " 家门店")}${kpi("黄金毛利", compact(gross), fmt(divide(gross, grams)) + " 元/克")}${kpi("经营利润", compact(operating), "已扣库存资金成本")}${kpi("财务口径利润", compact(sum(list, "financial")), "经营利润 + 敞口损益")}</div>` +
    part("黄金毛利构成","按交付业务拆分，质量成本单列扣减",comparisonBars([["新品毛利",sum(list,"fresh")],["换新毛利",sum(list,"trade")],["质量扣减",-sum(rows.map(r=>r.gold),"quality")],["黄金毛利",gross]])) +
    `<div class="split-grid">${part("克账", "新品与换新使用各自交付克重", table(["门店", "新品克重", "新品单克毛利", "换新交付", "换新单克毛利", "增重系数"], reports.map(({ row, g }) => [esc(storeName(row.store)), fmt(row.gold.newGrams) + " g", money(g.s1), fmt(row.gold.tradeGrams) + " g", money(g.s2), pct(g.addedRatio)])))}
    ${part("损益分账", "黄金及按件贡献与外生金价变动分别列示", pairs([["合并毛利", money(sum(list, "gross"))], ["库存资金成本", money(sum(list, "carry"))], ["经营利润", money(operating)], ["金价敞口损益", signed(sum(list, "capital"), money)], ["财务口径利润", money(sum(list, "financial"))]]))}</div>` +
    part("金价情景", "以各门店期初金价为基准，经营利润保持当前测算值", `
      <div class="scenario"><label for="scenario">金价相对期初变动 <strong id="scenario-label">${signed(selection.scenario / 100, pct)}</strong></label>
      <input id="scenario" type="range" min="-8" max="8" step=".5" value="${selection.scenario}">
      <div class="range-label"><span>−8%</span><span>0%</span><span>+8%</span></div></div>
      ${pairs([["净敞口", fmt(sum(list, "exposure")) + " 克"], ["情景敞口损益", '<span id="scenario-capital">' + signed(scenarioCapital, money) + "</span>"], ["情景财务利润", '<span id="scenario-profit">' + money(operating + scenarioCapital) + "</span>"]])}`);
}

function riskPage() {
  const rows = riskRows(recordsFor().filter(row => ready(row, "gold", "risk")));
  const { record, report } = rows[0];
  const rating = badge(statusClass(report.grade), report.grade);
  return part("门店风险矩阵","按各项预警阈值着色，灰色为待核实",table(["门店",...report.indicators.map(i=>i.name)],rows.map(({record:r,report:info})=>[esc(storeName(r.store)),...info.indicators.map(item=>badge(item.light,lightValue(item)))]))) +
    (selection.store === "all" ? part("门店风险排序", "优先查看预警等级最高的门店", table(["门店", "风险等级", "年化 ROI", "店型 ROI 达成", "现金安全天数", "安全边际率"], rows.map(({ record: row, report: r }) => [
      `<button type="button" class="text-button" data-store="${esc(row.store)}">${esc(storeName(row.store))}</button>`, badge(statusClass(r.grade), r.grade), pct(r.roi), pct(r.roiAchievement), fmt(r.cashDays), pct(r.safety)
    ]))) : "") +
    `<div class="split-grid"><section class="card pane"><div class="section-head"><div><h2>${esc(storeName(record.store))}</h2><p>单店风险信号</p></div>${rating}</div>${indicatorList(report.indicators)}
    <button type="button" class="text-button" data-task="风险监测" data-target-store="${esc(record.store)}" data-title="复核${esc(storeName(record.store))}风险信号">创建整改行动 ${icon("arrow")}</button></section>
    ${part("风险测算", "预算金价锁定资本口径，边际贡献用于计算保本点", pairs([["总占用资本", money(report.capital)], ["年化 EVA", money(report.eva)], ["现金循环 CCC", fmt(report.ccc) + " 天"], ["保本月销售", money(report.breakeven)], ["经营杠杆 DOL", fmt(report.dol) + " 倍"], ["核心员工期望年损失", money(report.expected)]]))}</div>` +
    part("预警口径", "店型基准用于对标达成率，风险信号使用统一阈值。", table(["信号", "口径"], report.indicators.map(item => [item.name, item.detail])));
}

function competitionPage() {
  const record = recordsFor()[0];
  const g = gold(record.gold, retail(record.actual).expenses);
  const c = competition(record.competition, g, record.gold.buyback);
  const covered = record.competition.coverage >= 90 && record.competition.evidence.trim();
  const verdict = c.cut <= .5 ? "实付接近或已具优势，优先检查牌价可见性。" : c.profitImpact > 0 ? "预计增量覆盖让利成本，可提交审批评审。" : "预计增量不足以覆盖让利，优先评估服务与货品结构。";
  return `<div class="kpis">${kpi("我方实付克价", money(c.ourPaid), "挂牌 + 工费 − 让利")}${kpi("我方实付价差", signed(c.gap, money), "相对竞品 · 元/克")}${kpi("商圈克重份额", pct(c.share), c.shareChange === null ? "缺少完整的商圈估算" : signed(c.shareChange * 100, value => fmt(value) + " pt") + " 较上期")}${kpi("威胁度 TPI", fmt(c.tpi) + " 分", c.level)}</div>` +
    part("商圈实付克价对比","挂牌价加上工费并扣除让利，单位为元 / 克",comparisonBars([["我方",c.ourPaid],["竞品",c.theirPaid]])) +
    `<div class="split-grid">${part("应战测算", "以当前单克毛利与价格弹性模拟追平对方实付克价", pairs([["价格竞争力 PCI", Number.isFinite(c.pci) ? c.pci.toFixed(3) : "—"], ["竞品回收价高出", signed(c.buybackGap, money) + " / 克"], ["追平所需降幅", money(c.cut) + " / 克"], ["保本销量增幅", c.breakeven === null ? "降价后无法保本或毛利缺失" : pct(c.breakeven)], ["预计销量增幅", pct(c.uplift)], ["预计月毛利影响", signed(c.profitImpact, money)], ["应对投入上限", money(c.budget)]]) + `<p class="callout">${verdict}</p>`)}
    ${part("情报与份额", "商圈分母采用客流、坪效、访谈三法加权", pairs([["证据编号", esc(record.competition.evidence || "待录入")], ["情报覆盖率", pct(rate(record.competition.coverage))], ["客流捕获法 · 45%", fmt(c.estimates[0]) + " 克"], ["坪效反推法 · 35%", fmt(c.estimates[1]) + " 克"], ["访谈归属法 · 20%", fmt(c.estimates[2]) + " 克"]]) +
      (covered ? `<button class="button primary" type="button" data-task="竞品应对" data-title="评估竞品应对方案">登记竞品行动 ${icon("arrow")}</button>` : '<p class="callout">录入证据且情报覆盖率达到 90% 后，可登记竞品行动。</p>'))}</div>`;
}

function filteredTasks() {
  return state.tasks.filter(task => task.month === selection.month && (selection.store === "all" || selection.store === task.store)).sort((a, b) => a.due.localeCompare(b.due));
}
function taskTable(tasks) {
  return table(["行动", "门店", "负责人", "截止日期", "状态"], tasks.map(task => [
    `<button type="button" class="text-button task-name" data-edit-task="${esc(task.id)}">${esc(task.title)}</button><small>${esc(task.source)} · ${esc(task.metric)}</small>`,
    esc(storeName(task.store)), esc(task.owner), esc(task.due),
    badge(["unknown", "blue", "amber", "green"][statuses.indexOf(task.status)], task.status)
  ]));
}
function actionsPage() {
  const all = filteredTasks();
  const rows = all.filter(task => selection.actionFilter === "all" || task.status === selection.actionFilter);
  return headline("行动台账", "负责人、目标口径、截止时间与效果回填", '<button class="button primary" type="button" data-task="经营复盘">' + icon("plus") + "新建行动</button>") +
    `<div class="kpis">${statuses.map((status, index) => kpi(status, all.filter(task => task.status === status).length, ["等待负责人执行", "进行中的行动", "等待填写效果", "已回填并验证"][index])).join("")}</div>` +
    part("月度行动清单", "", `<label class="inline-filter">状态 <select id="action-filter"><option value="all">全部状态</option>${statuses.map(status => `<option ${selection.actionFilter === status ? "selected" : ""}>${status}</option>`).join("")}</select></label>
      ${rows.length ? taskTable(rows) : '<p class="notice">当前筛选下没有行动。</p>'}`);
}

const fieldGroups = {
  actual: ["经营实际", retailFields], target: ["经营目标", retailFields], gold: ["黄金", goldFields],
  risk: ["风险", riskFields], competition: ["竞品", competitionFields]
};
function fieldsHTML(fields, data) {
  return fields.map(([key, label, unit, step = .01, max = 1e12, min = 0]) =>
    `<label class="field"><span>${label}</span><span class="input-unit"><input name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${data[key]}" required><span>${unit}</span></span></label>`).join("");
}
function inputPage() {
  const heading = headline("数据录入", "同一门店与月份的数据会联动至各经营模型");
  if (!state.stores.length) return heading + empty("尚未添加门店", "在门店与备份中添加第一家门店。", "data", "添加门店");
  if (!currentStore()) return heading + focusStore("选择要填报实际、目标与专项指标的门店。");
  const saved = state.records.find(row => row.store === selection.store && row.month === selection.month);
  const data = saved ?? emptyRecord();
  return heading + `<section class="card pane">
    <div class="section-head"><div><h2>${esc(currentStore().name)}</h2><p>${esc(selection.month)} · ${saved && hasGroup(saved, selection.tab) ? "已填报" : "待填报"}</p></div></div>
    <div class="segmented form-tabs" aria-label="填报模块">${Object.entries(fieldGroups).map(([key, [name]]) => `<button type="button" data-tab="${key}" aria-pressed="${key === selection.tab}">${name}</button>`).join("")}</div>
    ${monthlyForm(selection.tab, data)}
    </section>`;
}

function monthlyForm(group, data, submitLabel = "保存填报") {
  const [tabName, fields] = fieldGroups[group];
  const linked=linkedForm(group,data);
  data=linked.data;
  return linked.note+`<form id="monthly-form" data-group="${group}"><div class="form-grid">${fieldsHTML(fields, data[group]).replaceAll('value="undefined"', 'value=""')}
    ${["actual", "target"].includes(group) ? `<details class="wide retail-extra"><summary>补充经营数据 · 选填</summary>
      <p>没有数据请留空。实际库存留空时沿用风险模块的平均库存。四项用途费用属于已填费用，不重复计入。</p>
      <div class="form-grid">${fieldsHTML(retailExtras, data[group]).replaceAll('value="undefined"', 'value=""').replaceAll(' required', '')}</div></details>` : ""}
    ${group === "competition" ? `<label class="field wide"><span>情报证据编号</span><input name="evidence" maxlength="250" value="${esc(data.competition.evidence)}" placeholder="价牌、公开活动页或授权询价记录编号"></label>` : ""}
    </div><div class="form-footer"><p>${tabName}${["risk", "competition"].includes(group) ? " · 评分 1 为低、5 为高" : ""}</p><button class="button primary" type="submit">${submitLabel}</button></div></form>`;
}

function dataPage() {
    return headline("数据管理", "经营数据导入、分析导出与工作区管理") + periodPanel() + importPanel() +
    `<div class="split-grid">${part("工作区", state.mode === "demo" ? "当前使用虚构演示数据，可切换到空白的正式工作区。" : "当前使用正式工作区，数据保存在此浏览器中。", `<div class="button-row"><button class="button ${state.mode === "demo" ? "primary" : ""}" type="button" data-mode="live">正式工作区</button><button class="button" type="button" data-mode="demo">演示工作区</button></div>`)}
      ${part("备份与导出", "JSON 备份包含经营表、名单、门店、填报和行动。恢复会覆盖对应工作区，请妥善保管。", `<div class="button-row"><button class="button" type="button" data-export="json">下载 JSON 备份</button><button class="button" type="button" data-export="csv">导出本月指标 CSV</button><button class="button" type="button" id="import-button">恢复备份</button><input id="import-file" type="file" accept=".json,application/json" hidden></div>`)}</div>` +
    part("门店档案", "店型用于风险投资回报基准。", (state.stores.length ? table(["门店", "店型", "录入月份", "操作"], state.stores.map(store => [esc(store.name), esc(store.type), state.records.filter(row => row.store === store.id && ready(row, "actual")).length, `<button class="text-button" type="button" data-edit-store="${esc(store.id)}">编辑</button>`])) : '<p class="notice">正式工作区可从添加第一家门店开始。</p>') + '<button class="button primary" type="button" data-edit-store="">添加门店</button>') +
    part("模型口径", "", pairs([["R-OEM · 零售经营", "进店组数 × 组均单数 × 件单价 × 连带率 → 销售额 → 经营利润"], ["G-OEM · 黄金珠宝", "新品与换新分算单克毛利，合并经营、资金与头寸损益"], ["S-RM · 风险运营", "按预算金价核算 ROI，以现金与安全边际识别风险"], ["C-RM · 竞品应对", "统一实付克价与交付克重份额，按威胁与保本测算登记行动"]]));
}
function validateGroup(group, values) {
  for (const [key, label, , step = .01, max = 1e12, min = 0] of fieldGroups[group][1]) {
    const value = values?.[key];
    if (!Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value))) throw new Error(`${label}超出有效范围。`);
  }
  if (["actual", "target"].includes(group)) {
    const { visits, orders, units, sales, passing, buyers, repeat } = values;
    for (const [key, label, , step] of retailExtras) {
      const value = values[key];
      if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1e12 || (step === 1 && !Number.isInteger(value)))) throw new Error(label + "超出有效范围。");
    }
    if (passing < visits || buyers > orders || (repeat !== undefined && !(repeat <= buyers))) throw new Error("请核对路过量、购买会员与复购会员人数。");
    const categories = ["rent", "payroll", "marketing", "admin"].map(k => values[k]).filter(Number.isFinite);
    const difference = categories.reduce((a,b) => a+b, 0) - values.fixed - values.variable;
    if (difference > .001 || (categories.length === 4 && difference < -.001)) throw new Error("请核对费用分类，四项填齐时须与费用合计一致。");
    if (units < orders || (sales > 0 && (!orders || !units)) || (!orders && units)) throw new Error("请核对进店量、成交单数、成交件数和销售额。");
  }
  if (group === "gold" && values.creditGrams > values.tradeGrams) throw new Error("抵扣克重须小于或等于换新交付克重。");
  if (group === "competition") {
    if (!validText(values.evidence, 250, true)) throw new Error("情报证据编号格式无效。");
    if (values.ourDiscount > values.ours + values.ourFee || values.theirDiscount > values.their + values.theirFee) throw new Error("每克让利不得超过挂牌与工费之和。");
  }
}

const validText = (value, max, allowEmpty = false) => typeof value === "string" && value.length <= max && (allowEmpty || value.trim().length > 0);
const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
function validateWorkspace(input) {
  if (!input || input.version !== 1 || !["live", "demo"].includes(input.mode) || !["stores", "records", "tasks"].every(key => Array.isArray(input[key]))) throw new Error("无效的工作区备份。");
  const storeIds = new Set();
  for (const store of input.stores) {
    if (!validText(store?.id, 64) || storeIds.has(store.id) || !validText(store.name, 60) || !Object.hasOwn(storeTypes, store.type)) throw new Error("门店档案无效或存在重复。");
    storeIds.add(store.id);
  }
  const recordKeys = new Set();
  for (const row of input.records) {
    if (!storeIds.has(row?.store) || !monthValid(row.month)) throw new Error("填报记录的门店或月份无效。");
    const key = JSON.stringify([row.store, row.month]);
    if (recordKeys.has(key)) throw new Error("备份包含同店同月的重复填报。");
    recordKeys.add(key);
    if (row.included && (!Array.isArray(row.included) || !row.included.every(group => Object.hasOwn(fieldGroups, group)))) throw new Error("填报模块无效。");
    Object.keys(fieldGroups).forEach(group => validateGroup(group, row[group]));
  }
  const taskIds = new Set();
  for (const task of input.tasks) {
    if (!validText(task?.id, 64) || taskIds.has(task.id) || !storeIds.has(task.store) || !monthValid(task.month) ||
        !validText(task.title, 100) || !validText(task.owner, 60) || !validText(task.source, 30) || !validText(task.metric, 150) ||
        !validText(task.result, 1200, task.status !== "已验证") || !statuses.includes(task.status) || !validDate(task.due)) throw new Error("行动记录格式无效。");
    taskIds.add(task.id);
  }
  if(input.periodData!==undefined){
    validatePeriods(input.periodData);
    for(const report of input.periodData.reports)if(reportMonth(report)&&report.rows.some(r=>!storeIds.has(r.storeId)))throw Error("经营表关联的门店不存在。");
  }
  return input;
}
function modal(title, content, submitLabel, onSubmit) {
  dialogReturnFocus = document.activeElement;
  const dialog = $("#dialog");
  dialog.innerHTML = `<form id="dialog-form"><div class="dialog-title"><h2 id="dialog-title">${title}</h2><button type="button" class="close" aria-label="关闭">×</button></div>${content}
    <p id="form-error" class="form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button cancel">取消</button><button type="submit" class="button primary">${submitLabel}</button></div></form>`;
  dialog.querySelectorAll(".close, .cancel").forEach(button => button.addEventListener("click", () => dialog.close()));
  dialog.querySelector("form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      if (onSubmit(Object.fromEntries(new FormData(event.currentTarget)))) dialog.close();
    } catch (error) {
      $("#form-error").textContent = error.message;
    }
  });
  dialog.showModal();
}
const attrSelected = (left, right) => left === right ? "selected" : "";
const newId = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
function storeModal(id) {
  const current = state.stores.find(store => store.id === id);
  modal(current ? "编辑门店" : "添加门店", `<label class="field">门店名称<input name="name" maxlength="60" value="${esc(current?.name ?? "")}" required></label>
    <label class="field">店型<select name="type">${Object.keys(storeTypes).map(type => `<option ${attrSelected(current?.type, type)}>${type}</option>`).join("")}</select></label>`, "保存门店", form => {
    const name = form.name.trim();
    if (!name) throw new Error("请输入门店名称。");
    if (state.stores.some(store => store.id !== id && store.name === name)) throw new Error("已有同名门店。");
    const store = { id: id || newId(), name, type: form.type };
    const stores = current ? state.stores.map(item => item.id === id ? store : item) : [...state.stores, store];
    return commit({ ...state, stores }, "门店档案已保存。");
  });
}
function taskModal(existing, preset = {}) {
  if (!state.stores.length) { notify("请先添加门店。"); location.hash = "data"; return; }
  const task = existing ?? {
    retailKey: preset.retailKey, source: preset.source, title: preset.title ?? "", store: preset.store ?? currentStore()?.id ?? state.stores[0].id, month: selection.month,
    owner: "", due: liveMonth() + "-28", metric: preset.metric ?? "", result: "", status: statuses[0]
  };
  modal(existing ? "更新行动" : "新建行动", `<div class="form-grid dialog-grid">
    <label class="field wide">行动名称<input name="title" maxlength="100" value="${esc(task.title)}" required></label>
    <label class="field">门店<select name="store">${state.stores.map(store => `<option value="${esc(store.id)}" ${attrSelected(task.store, store.id)}>${esc(store.name)}</option>`).join("")}</select></label>
    <label class="field">归属月份<input name="month" type="month" value="${esc(task.month)}" required></label>
    <label class="field">负责人<input name="owner" maxlength="60" value="${esc(task.owner)}" required></label>
    <label class="field">截止日期<input name="due" type="date" value="${esc(task.due)}" required></label>
    <label class="field wide">目标与验证指标<input name="metric" maxlength="150" value="${esc(task.metric)}" placeholder="例如 成交率提升 1 个百分点" required></label>
    <label class="field wide">状态<select name="status">${statuses.map(status => `<option ${attrSelected(status, task.status)}>${status}</option>`).join("")}</select></label>
    <label class="field wide">效果回填<textarea name="result" maxlength="1200" rows="3" placeholder="填写实际指标、对照结果和后续动作">${esc(task.result)}</textarea></label>
    </div>`, "保存行动", form => {
    const next = { id: existing?.id ?? newId(), retailKey: task.retailKey, source: task.source, ...form, title: form.title.trim(), owner: form.owner.trim(), metric: form.metric.trim(), result: form.result.trim() };
    if (!next.title || !next.owner || !next.metric || !monthValid(next.month) || !validDate(next.due)) throw new Error("请完整填写行动、负责人、截止日期和验证指标。");
    if (next.status === "已验证" && !next.result) throw new Error("标记为已验证前，请填写实际效果。");
    if (next.source === "竞品应对" && (!existing || existing.store !== next.store || existing.month !== next.month)) {
      const [row] = recordsFor(next.month, next.store);
      if (!row || !ready(row, "gold", "competition") || row.competition.coverage < 90 || !row.competition.evidence.trim()) throw new Error("该门店月份需要竞品证据，且情报覆盖率须达到 90%。");
    }
    const tasks = existing ? state.tasks.map(item => item.id === existing.id ? next : item) : [...state.tasks, next];
    return commit({ ...state, tasks }, "行动已保存。");
  });
}
function download(filename, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCsv() {
  const rows = recordsFor();
  if (!rows.length) { notify("当前月份没有可导出的填报。"); return; }
  const csvCell = value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const columns = [...retailFields, ...retailExtras, ...[...retailMetrics, ...retailSupplement].filter(([key]) => !retailFields.some(([id]) => id === key))];
  const data = [["门店", "月份", ...columns.map(([, label, format]) => label + (format === pct ? "(%)" : ""))], ...rows.map(row => {
    const values = retailSummary([row]);
    return [storeName(row.store), row.month, ...columns.map(([key,,format]) => format === pct && Number.isFinite(values[key]) ? values[key] * 100 : values[key])];
  })].map(row => row.map(csvCell).join(",")).join("\r\n");
  download("黄金珠宝经营模型-" + selection.month + ".csv", "\ufeff" + data, "text/csv;charset=utf-8");
}
document.addEventListener("change", async event => {
  const input = event.target;
  if (input.id === "store") { selection.store = input.value; render(); }
  if (input.id === "month" && monthValid(input.value)) { selection.month = input.value; render(); }
  if (input.id === "action-filter") { selection.actionFilter = input.value; render(); }
  if (input.id === "import-file" && input.files[0]) {
    try {
      const file = input.files[0];
      if (file.size > 10 * 1024 * 1024) throw new Error("备份超过 10 MB。");
      const restored = validateWorkspace(JSON.parse(await file.text()));
      modal("恢复工作区备份", `<p>将覆盖${restored.mode === "live" ? "正式" : "演示"}工作区，恢复 ${restored.periodData?.reports.length||0} 份经营表、${restored.periodData?.people?.rows.length||0} 条名单记录、${restored.stores.length} 家门店、${restored.records.length} 份月报和 ${restored.tasks.length} 条行动。</p>`, "覆盖并恢复", () => {
        if (!commit(restored, "工作区已恢复。", true)) return false;
        selection = { ...selection, store: "all", month: initialMonth() };
        render();
        return true;
      });
    } catch (error) {
      notify(error instanceof SyntaxError ? "无法读取 JSON 备份。" : error.message);
    }
    input.value = "";
  }
});
document.addEventListener("input", event => {
  if (event.target.id !== "scenario") return;
  selection.scenario = +event.target.value;
  const reports = recordsFor().filter(row => ready(row, "gold")).map(row => ({ row, g: gold(row.gold, retail(row.actual).expenses) }));
  const capital = reports.reduce((total, { row, g }) => total + g.exposure * row.gold.base * rate(selection.scenario), 0);
  $("#scenario-label").textContent = signed(rate(selection.scenario), pct);
  $("#scenario-capital").textContent = signed(capital, money);
  $("#scenario-profit").textContent = money(capital + sum(reports.map(report => report.g), "operating"));
});
document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const { go, store, series, tab, task, editTask, editStore, mode, export: format } = button.dataset;
  if (button.id==="board-print") { window.print(); return; }
  if (button.id==="board-help") {
    modal("经营总览指标口径",pairs([
      ["公司汇总","仅计当月已填报实际数据的门店。"],
      ["目标变化","实际 ÷ 目标 − 1。门店目标不齐时显示填报进度。"],
      ["综合毛利率","全公司毛利额 ÷ 销售额。"],
      ["门店达成率","实际 ÷ 目标。费用越低越好，非正目标不计算。"],
      ["利润差额","实际经营利润减目标利润。"],
      ["减利因素","依次替换进店组数、组均单数、件单价、连带率、毛利率和费用。"],
      ["现金安全天数","可动现金 ÷ 当月日均现金支出。"]
    ]),"查看零售经营",()=>{location.hash="retail";return true;});
    return;
  }
  if (button.dataset.inspect) { inspectMetric(button.dataset.inspect, button.hasAttribute("data-paired")); return; }
  if (button.dataset.modelStep || button.dataset.modelGroup) {
    if (button.dataset.modelStep) {
      selection.modelStep = button.dataset.modelStep;
      if (activePage() === "retail") window.scrollTo(0, 0);
    }
    if (button.dataset.modelGroup) selection.modelGroup = button.dataset.modelGroup;
    render();
    const key = button.dataset.modelGroup ? "model-group" : "model-step";
    const value = button.dataset.modelGroup || selection.modelStep;
    $("#page").querySelector(`[data-${key}="${value}"]`).focus();
    return;
  }
  if (go) location.hash = go;
  if (store) { selection.store = store; render(); if (activePage() === "retail") window.scrollTo(0, 0); }
  if (series) { selection.series = series; render(); $("#page").querySelector('[data-series="' + series + '"]').focus(); }
  if (tab) { selection.tab = tab; render(); $("#page").querySelector('[data-tab="' + tab + '"]').focus(); }
  if (task) taskModal(undefined, { retailKey: button.dataset.retailKey, source: task, metric: button.dataset.metric, title: button.dataset.title, store: button.dataset.targetStore });
  if (editTask) taskModal(state.tasks.find(item => item.id === editTask));
  if (editStore !== undefined) storeModal(editStore);
  if (mode && trial) { notify("请先退出模拟。"); return; }
  if (mode && mode !== state.mode && commit(load(mode), mode === "demo" ? "已切换至演示工作区。" : "已切换至正式工作区。")) {
    selection = { ...selection, store: "all", month: initialMonth() };
    render();
  }
  if (format === "json") download("黄金珠宝经营模型-" + state.mode + "-backup.json", JSON.stringify(state, null, 2), "application/json");
  if (format === "csv") exportCsv();
  if (button.id === "import-button") $("#import-file").click();
});
document.addEventListener("submit", event => {
  if (event.target.id !== "monthly-form") return;
  event.preventDefault();
  const entries = new FormData(event.target);
  const group = event.target.dataset.group;
  const data = Object.fromEntries(fieldGroups[group][1].map(([key]) => [key, +entries.get(key)]));
  if (["actual", "target"].includes(group)) {
    for (const [key] of retailExtras) if (entries.get(key)) data[key] = Number(entries.get(key));
  }
  if (group === "competition") data.evidence = entries.get("evidence").trim();
  try {
    validateGroup(group, data);
    const existing = state.records.find(row => row.store === selection.store && row.month === selection.month);
    const row = existing ?? { store: selection.store, month: selection.month, ...emptyRecord(), included: [] };
    const next = { ...row, [group]: data };
    if (row.included) next.included = [...new Set([...row.included, group])];
    const records = existing ? state.records.map(record => record === row ? next : record) : [...state.records, next];
    const model = models[activePage()];
    const missing = model?.required.find(key => !hasGroup(next, key));
    const message = missing ? `已保存，请继续录入${fieldGroups[missing][0]}。` : "月度填报已保存。";
    if (commit({ ...state, records }, message) && model) {
      selection.modelGroup = missing;
      selection.modelStep = missing ? "input" : "result";
      render();
      window.scrollTo(0, 0);
    }
  } catch (error) {
    notify(error.message);
  }
});
$("#dialog").addEventListener("close", () => {
  if (dialogReturnFocus?.isConnected) dialogReturnFocus.focus();
});
window.addEventListener("hashchange", () => {
  selection.modelStep = Object.hasOwn(models,activePage()) && recordsFor().length ? "result" : "input";
  selection.modelGroup = null;
  if (activePage() === "input") selection.tab = selection.filingTab ?? "actual";
  delete selection.filingTab;
  render();
  window.scrollTo(0, 0);
});
state = load(selectedMode);
selection = { modelStep: Object.hasOwn(models,activePage()) && state.records.length ? "result" : "input", modelGroup: null, store: "all", month: initialMonth(), series: "sales", tab: "actual", actionFilter: "all", scenario: 0 };
render();
