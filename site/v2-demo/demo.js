"use strict";

const roles = {
  flagship: { label: "旗舰店店长", name: "旗舰店店长", stores: ["flagship"], access: "manager" },
  mall: { label: "商场店店长", name: "商场店店长", stores: ["mall"], access: "manager" },
  finance: { label: "区域财务", name: "区域财务", stores: ["flagship", "mall"], access: "finance" }
};
const stores = {
  flagship: { name: "中央广场旗舰店", targetProfit: 9100000 },
  mall: { name: "万象商场店", targetProfit: 4650000 }
};
const stages = { draft: "草稿", review: "待审核", closed: "已锁账" };
const fields = ["sales", "cost", "expense"];
const maxAmount = 9999999999999;
const chineseMoney = new Intl.NumberFormat("zh-CN", {
  style: "currency", currency: "CNY", minimumFractionDigits: 0, maximumFractionDigits: 2
});
const eventTime = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });
const money = cents => Number.isSafeInteger(cents) ? chineseMoney.format(cents / 100) : "—";
const revisionLabel = revision => "v" + revision;
const profit = ({ sales, cost, expense }) => sales - cost - expense;

function initialReports() {
  return {
    flagship: {
      stage: "draft", revision: 1, data: { sales: 186000000, cost: 152500000, expense: 24500000 }, snapshots: [],
      audit: [{ title: "建立月报草稿", actor: "旗舰店店长", revision: 1, time: "09:00" }]
    },
    mall: {
      stage: "review", revision: 2, data: { sales: 98500000, cost: 80200000, expense: 13100000 }, snapshots: [],
      audit: [
        { title: "提交财务审核", actor: "商场店店长", revision: 2, time: "09:18" },
        { title: "建立月报草稿", actor: "商场店店长", revision: 1, time: "09:00" }
      ]
    }
  };
}

const actions = {
  save: { actor: "manager", from: "draft", to: "draft", title: "保存月报草稿", amounts: true },
  submit: { actor: "manager", from: "draft", to: "review", title: "提交财务审核", amounts: true },
  approve: { actor: "finance", from: "review", to: "closed", title: "审核通过并锁账" },
  return: { actor: "finance", from: "review", to: "draft", title: "退回门店调整" },
  correct: { actor: "finance", from: "closed", to: "draft", title: "建立更正草稿" }
};

function applyChange(report, actor, store, action, expected, payload, time) {
  const rule = actions[action];
  if (!rule || !actor.stores.includes(store) || rule.actor !== actor.access) throw new Error("当前身份没有权限执行此操作。");
  if (expected !== report.revision) throw new Error(`版本冲突。你的表单基于 ${revisionLabel(expected)}，当前记录已更新为 ${revisionLabel(report.revision)}。`);
  if (rule.from !== report.stage) throw new Error("月报状态已经变化，请刷新记录后再试。");
  const data = rule.amounts ? payload : report.data;
  if (fields.some(key => !Number.isSafeInteger(data?.[key]) || data[key] < 0 || data[key] > maxAmount)) {
    throw new Error("金额须为非负数，最多两位小数。");
  }
  const revision = report.revision + 1;
  const snapshots = action === "approve" ? [{
    revision, data: { ...data }, profit: profit(data), formula: "R-OEM v1", actor: actor.name, time
  }, ...report.snapshots] : report.snapshots;
  return {
    stage: rule.to, revision, data: { ...data }, snapshots,
    audit: [{ title: rule.title, actor: actor.name, revision, time }, ...report.audit]
  };
}

const $ = selector => document.querySelector(selector);
const form = $("#report-form");
const roleMenu = $("#role");
const storeMenu = $("#store");
const statusNode = $("#report-status");
const amountInputs = Object.fromEntries(fields.map(key => [key, form.elements.namedItem(key)]));
let reports = initialReports();
let roleId = "flagship";
let storeId = "flagship";
let editorRevision = reports[storeId].revision;
let feedback = "";
let warning = false;

roleMenu.innerHTML = Object.entries(roles).map(([id, role]) => `<option value="${id}">${role.label}</option>`).join("");

function readAmounts() {
  return Object.fromEntries(fields.map(key => {
    const part = /^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(amountInputs[key].value.trim());
    return [key, part ? Number(part[1]) * 100 + Number((part[2] ?? "").padEnd(2, "0")) : null];
  }));
}

function updateProfit() {
  const data = readAmounts();
  const value = fields.every(key => data[key] !== null) ? profit(data) : null;
  const gap = value === null ? null : value - stores[storeId].targetProfit;
  $("#profit").textContent = money(value);
  const gapOutput = $("#gap");
  gapOutput.textContent = (gap > 0 ? "+" : "") + money(gap);
  gapOutput.className = gap === null ? "" : gap >= 0 ? "positive" : "negative";
}

function loadLatest() {
  const record = reports[storeId];
  editorRevision = record.revision;
  for (const field of fields) {
    const cents = record.data[field];
    amountInputs[field].value = cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100);
  }
}

function tell(message, isWarning = false) {
  feedback = message;
  warning = isWarning;
}

function render() {
  const actor = roles[roleId];
  const record = reports[storeId];
  const editable = actor.access === "manager" && record.stage === "draft";
  const stale = editorRevision !== record.revision;
  roleMenu.value = roleId;
  storeMenu.innerHTML = actor.stores.map(id => `<option value="${id}">${stores[id].name}</option>`).join("");
  storeMenu.value = storeId;
  storeMenu.disabled = actor.stores.length === 1;
  $("#role-description").textContent = actor.access === "manager"
    ? "店长可编辑本店草稿。提交后，切换到区域财务继续审核。"
    : "区域财务可选择两家门店，处理待审核月报及已锁账更正。";
  $("#report-meta").textContent = `${stores[storeId].name} · 2026 年 11 月`;
  statusNode.textContent = stages[record.stage];
  statusNode.className = "badge " + record.stage;
  $("#report-fields").disabled = !editable;
  $("#flow").innerHTML = ["门店填报", "财务审核", "月结锁账"].map((label, index) => {
    const current = Object.keys(stages).indexOf(record.stage);
    return `<li class="step${index < current ? " done" : ""}"${index === current ? ' aria-current="step"' : ""}><span aria-hidden="true">${index < current ? "✓" : index + 1}</span>${label}</li>`;
  }).join("");

  let buttons = [];
  if (editable) buttons = [["save", "保存草稿", false], ["submit", "提交审核", true]];
  if (actor.access === "finance" && record.stage === "review") buttons = [["return", "退回调整", false], ["approve", "通过并锁账", true]];
  if (actor.access === "finance" && record.stage === "closed") buttons = [["correct", "建立更正草稿", false]];
  $("#report-actions").innerHTML = buttons.map(([action, label, primary]) =>
    `<button type="submit" class="button${primary ? " primary" : ""}" value="${action}">${label}</button>`).join("");

  $("#audit").innerHTML = record.audit.map(entry =>
    `<li><strong>${entry.title}</strong><small>${entry.time}</small><p>${entry.actor} · ${revisionLabel(entry.revision)}</p></li>`).join("");
  $("#snapshots").innerHTML = record.snapshots.length ? record.snapshots.map(snapshot =>
    `<details class="snapshot"><summary>${revisionLabel(snapshot.revision)} · ${snapshot.formula}<strong>${money(snapshot.profit)}</strong></summary>
      <p>${snapshot.actor} · ${snapshot.time} · 销售额 ${money(snapshot.data.sales)} · 成本 ${money(snapshot.data.cost)} · 费用 ${money(snapshot.data.expense)}</p></details>`).join("")
    : '<p class="empty">审核通过后生成首份锁账快照。</p>';
  $("#editor-revision").textContent = revisionLabel(editorRevision);
  $("#current-revision").textContent = revisionLabel(record.revision);
  $(".revisions").classList.toggle("conflict", stale);
  $('[data-action="simulate"]').disabled = !editable || stale;
  $('[data-action="refresh"]').hidden = !stale;
  $("#conflict-hint").textContent = stale ? "载入最新版会替换表单中的旧草稿。"
    : editable ? "" : "切换为店长并选择草稿状态的月报后，可开始演练。";
  $("#feedback").textContent = feedback;
  $("#feedback").classList.toggle("warning", warning);
  updateProfit();
}

function changeActor() {
  roleId = roleMenu.value;
  const visible = roles[roleId].stores;
  if (!visible.includes(storeId)) storeId = visible[0];
  tell("");
  loadLatest();
  render();
}

function submit(action) {
  const record = reports[storeId];
  try {
    reports[storeId] = applyChange(record, roles[roleId], storeId, action, editorRevision, readAmounts(), eventTime.format(new Date()));
    if (action === "submit") tell("已提交。切换到区域财务即可审核。");
    else if (action === "approve") tell("月报已锁账，已保留本次计算快照。");
    else if (action === "correct") tell("已创建更正草稿。切换回店长可重新填报，原快照仍可查阅。");
    else if (action === "return") tell("已退回。切换回店长可重新填报。");
    else tell("草稿已保存。");
    loadLatest();
  } catch (error) {
    tell(error.message, true);
  }
  render();
}

function simulateConflict() {
  const record = reports[storeId];
  const actor = roles[roleId];
  if (actor.access !== "manager" || record.stage !== "draft" || record.revision !== editorRevision) return;
  const time = eventTime.format(new Date());
  const change = record.data.sales <= maxAmount - 100000 ? 100000 : -100000;
  reports[storeId] = applyChange(record, { ...actor, name: "同店另一窗口" }, storeId, "save", record.revision, {
    ...record.data, sales: record.data.sales + change
  }, time);
  const updated = reports[storeId];
  try {
    applyChange(updated, actor, storeId, "save", editorRevision, readAmounts(), time);
  } catch (error) {
    tell(error.message + " 另一窗口的修改已保留。", true);
  }
  render();
}

roleMenu.addEventListener("change", changeActor);
storeMenu.addEventListener("change", () => {
  if (!roles[roleId].stores.includes(storeMenu.value)) return;
  storeId = storeMenu.value;
  tell("");
  loadLatest();
  render();
});
form.addEventListener("input", updateProfit);
form.addEventListener("submit", event => {
  event.preventDefault();
  submit(event.submitter?.value ?? "save");
});
$('[data-action="simulate"]').addEventListener("click", simulateConflict);
$('[data-action="refresh"]').addEventListener("click", () => {
  loadLatest();
  tell("已载入最新版本。");
  render();
  amountInputs.sales.focus();
});
$('[data-action="reset"]').addEventListener("click", () => {
  reports = initialReports();
  roleId = storeId = "flagship";
  tell("演示已重置。");
  loadLatest();
  render();
  roleMenu.focus();
});

loadLatest();
render();
