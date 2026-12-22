import { createClient } from '@supabase/supabase-js';

const $ = selector => document.querySelector(selector);
const client = PROJECT_URL && PUBLISHABLE_KEY ? createClient(PROJECT_URL, PUBLISHABLE_KEY) : null;
const login = $("#login");
const form = $("#report-form");
const assignment = $("#assign");
const choices = $("#report-choice");
const fields = ["sales", "cost", "expense"];
const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: 0 });
const dateTime = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const roleNames = { admin: "业务管理员", manager: "店长", finance: "区域财务", viewer: "客户只读" };
const stages = { draft: "草稿", review: "待审核", closed: "已锁账" };
const names = { save: "保存草稿", submit: "提交审核", approve: "通过并锁账", return: "退回调整", correct: "建立更正草稿" };
const priority = { submit: true, approve: true };
const esc = value => String(value ?? "").replace(/[&<>"']/g, token => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[token]));
const money = value => currency.format(Number(value) / 100);
const clock = value => dateTime.format(new Date(value));
const rev = value => "v" + value;

let member, report;
let stores = [];
let reports = [];
let busy = false;

function notice(message = "", warning = false, target = "#message") {
  const node = $(target);
  node.textContent = message;
  node.classList.toggle("warning", warning);
}

function handle(result) {
  if (result.error) throw result.error;
  return result.data;
}

function parseAmounts() {
  const values = fields.map(key => /^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(form.elements[key].value.trim()));
  if (values.some(value => !value)) return null;
  return Object.fromEntries(fields.map((key, index) => [key, Number(values[index][1]) * 100 + Number((values[index][2] ?? "").padEnd(2, "0"))]));
}

function updateProfit() {
  const data = parseAmounts();
  const amount = data ? data.sales - data.cost - data.expense : null;
  const gap = amount === null ? null : amount - report.target_profit;
  $("#profit").textContent = amount === null ? "—" : money(amount);
  $("#gap").textContent = gap === null ? "—" : (gap > 0 ? "+" : "") + money(gap);
  $("#gap").className = gap === null ? "" : gap >= 0 ? "positive" : "negative";
}

function setBusy(value) {
  busy = value;
  for (const button of document.querySelectorAll("#workspace button, #workspace select, #login button")) button.disabled = value;
  $("#report-fields").disabled = value || !(member?.role === "manager" && report?.stage === "draft");
  if (!value) choices.disabled = reports.length === 0;
}

async function execute(operation, target = "#message") {
  if (busy) return;
  setBusy(true);
  notice("", false, target);
  try { await operation(); }
  catch (error) {
    const message = error?.code === "PT409" ? "有同事先提交了新版本。点「载入最新数据」后再操作。" : error?.message;
    notice(error instanceof TypeError ? "网络请求失败，请检查连接后重试。" : message || "暂时无法完成操作。", true, target);
  } finally { setBusy(false); }
}

function renderRecord() {
  const mode = Object.keys(stages).indexOf(report.stage);
  $("#report-meta").textContent = `${stores.find(store => store.code === report.store_code)?.name ?? report.store_code} · ${report.period.slice(0, 7)} · ${rev(report.revision)}`;
  $("#report-status").textContent = stages[report.stage];
  $("#report-status").className = "badge " + report.stage;
  $("#flow").innerHTML = ["门店填报", "财务审核", "月结锁账"].map((step, index) =>
    `<li class="step${index < mode ? " done" : ""}"${index === mode ? ' aria-current="step"' : ""}><span aria-hidden="true">${index < mode ? "✓" : index + 1}</span>${step}</li>`).join("");
  for (const key of fields) {
    const amount = Number(report[key]);
    form.elements[key].value = amount % 100 ? (amount / 100).toFixed(2) : String(amount / 100);
  }
  form.elements.reason.value = "";
  let commands = [];
  if (member.role === "manager" && report.stage === "draft") commands = ["save", "submit"];
  if (member.role === "finance" && report.stage === "review") commands = ["return", "approve"];
  if (member.role === "finance" && report.stage === "closed") commands = ["correct"];
  $("#reason-label").hidden = !commands.some(action => action === "return" || action === "correct");
  $("#report-actions").innerHTML = commands.map(action => `<button type="submit" value="${action}" class="button${priority[action] ? " primary" : ""}">${names[action]}</button>`).join("");
  updateProfit();
  $("#report-section").hidden = false;
}

async function showRecord(id, supplied) {
  const selected = supplied ?? handle(await client.from("pilot_reports").select().eq("id", id).single());
  const [events, snapshots] = await Promise.all([
    client.from("pilot_events").select().eq("report_id", selected.id).lte("revision", selected.revision).order("revision", { ascending: false }).limit(30),
    client.from("pilot_snapshots").select().eq("report_id", selected.id).lte("revision", selected.revision).order("revision", { ascending: false })
  ]);
  const recordEvents = handle(events);
  const recordSnapshots = handle(snapshots);
  report = selected;
  choices.value = String(report.id);
  renderRecord();
  $("#audit").innerHTML = recordEvents.map(row => `<li><strong>${esc(names[row.action] ?? row.action)}</strong><small>${esc(clock(row.happened_at))}</small><p>${esc(row.actor)} · ${rev(row.revision)}${row.reason ? " · " + esc(row.reason) : ""}</p></li>`).join("");
  $("#snapshots").innerHTML = recordSnapshots.length ? recordSnapshots.map(row =>
    `<details class="snapshot"><summary>${rev(row.revision)} · ${esc(row.formula)} <strong>${money(row.profit)}</strong></summary>
     <p>${esc(row.actor)} · ${esc(clock(row.happened_at))} · 销售额 ${money(row.sales)} · 成本 ${money(row.cost)} · 费用 ${money(row.expense)}</p></details>`).join("")
    : '<p class="empty">财务锁账后，快照会在这里显示。</p>';
}

async function openWorkspace() {
  const [profile, shopList, monthlies] = await Promise.all([
    client.from("pilot_members").select("name,role,store_code").maybeSingle(),
    client.from("pilot_stores").select("code,name").order("code"),
    client.from("pilot_reports").select("id,store_code,period").order("period", { ascending: false }).order("store_code")
  ]);
  member = handle(profile);
  if (!member) {
    await client.auth.signOut({ scope: "local" });
    throw new Error("此账号还没有试点权限，请由业务管理员分配。");
  }
  stores = handle(shopList);
  reports = handle(monthlies);
  choices.innerHTML = reports.map(row => `<option value="${row.id}">${esc(stores.find(store => store.code === row.store_code)?.name ?? row.store_code)} · ${esc(row.period.slice(0, 7))}</option>`).join("");
  assignment.elements.store.innerHTML = stores.map(store => `<option value="${esc(store.code)}">${esc(store.name)}</option>`).join("");
  $("#identity").textContent = `${member.name} · ${roleNames[member.role]}`;
  $("#admin-panel").hidden = member.role !== "admin";
  $("#assign-store").hidden = assignment.elements.role.value !== "manager";
  $("#report-section").hidden = true;
  if (reports.length) await showRecord(reports[0].id);
  $("#login-panel").hidden = true;
  $("#workspace").hidden = false;
}

login.addEventListener("submit", event => {
  event.preventDefault();
  void execute(async () => {
    const { error } = await client.auth.signInWithPassword({ email: login.elements.email.value.trim(), password: login.elements.password.value });
    login.elements.password.value = "";
    if (error) throw new Error("登录失败，请核对邮箱和密码。");
    await openWorkspace();
  });
});
$("#logout").addEventListener("click", () => {
  void execute(async () => {
    await client.auth.signOut({ scope: "local" });
    member = report = undefined;
    stores = [];
    reports = [];
    $("#workspace").hidden = true;
    $("#report-section").hidden = true;
    $("#login-panel").hidden = false;
    login.reset();
    login.elements.email.focus();
  });
});
choices.addEventListener("change", () => {
  const previous = report?.id;
  void execute(async () => {
    try { await showRecord(choices.value); }
    catch (error) { choices.value = previous; throw error; }
  }, "#report-feedback");
});
$("#reload").addEventListener("click", () => {
  if (report) void execute(async () => {
    await showRecord(report.id);
    notice("已载入服务器上的最新版本。", false, "#report-feedback");
  }, "#report-feedback");
});
form.addEventListener("input", updateProfit);
form.addEventListener("submit", event => {
  event.preventDefault();
  const action = event.submitter?.value;
  if (!action || !Object.hasOwn(names, action)) return;
  void execute(async () => {
    const amounts = parseAmounts();
    if ((action === "save" || action === "submit") && !amounts) throw new Error("金额须为非负数，最多两位小数。");
    const result = handle(await client.rpc("pilot_change_report", {
      p_report: report.id, p_revision: report.revision, p_action: action, p_reason: form.elements.reason.value,
      p_sales: amounts?.sales, p_cost: amounts?.cost, p_expense: amounts?.expense
    }));
    const saved = Array.isArray(result) ? result[0] : result;
    if (!saved?.id) throw new Error("保存结果未返回。请先载入最新数据，确认版本后再操作。");
    try { await showRecord(saved.id, saved); }
    catch {
      report = saved;
      renderRecord();
      notice("操作已保存。变更记录暂未载入，可使用「载入最新数据」。", true, "#report-feedback");
      return;
    }
    notice(`${names[action]}成功。`, false, "#report-feedback");
  }, "#report-feedback");
});
assignment.elements.role.addEventListener("change", () => {
  $("#assign-store").hidden = assignment.elements.role.value !== "manager";
});
assignment.addEventListener("submit", event => {
  event.preventDefault();
  void execute(async () => {
    handle(await client.rpc("pilot_assign_member", {
      p_email: assignment.elements.email.value.trim(), p_name: assignment.elements.name.value.trim(),
      p_role: assignment.elements.role.value, p_store: assignment.elements.store.value
    }));
    notice("账号权限已保存。");
    assignment.reset();
    $("#assign-store").hidden = true;
  });
});

if (client) {
  void execute(async () => {
    const data = handle(await client.auth.getSession());
    if (data.session) await openWorkspace();
  });
} else {
  login.querySelector("button").disabled = true;
  notice("试点尚未连接数据库。你可以先打开公开演示。", true);
}
