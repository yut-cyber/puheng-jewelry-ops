"use strict";

const models = {
  retail: {
    code: "R-OEM", name: "零售经营", question: "从进店、成交到毛利与费用，追踪利润变化。", outputs: "经营利润 · 目标偏差 · 经营漏斗",
    inputs: ["actual", "target"], required: ["actual"], primary: "actual", source: "零售诊断",
    reference: "经营模型 / 零售经营模型 V1",
    formulas: [
      ["经营利润", "销售额 − 销售成本 − 固定费用 − 变动费用", "经营实际与目标使用同一套费用口径。"],
      ["销售额", "进店量 × 成交率 × 件单价 × 连带率", "成交率是成交单数 ÷ 进店量。件单价以件数为分母，连带率是每单成交件数。"],
      ["客单价", "销售额 ÷ 成交单数 = 件单价 × 连带率", "成交单数或成交件数为零时，对应比率显示为空。"],
      ["毛利与费比", "毛利额 = 销售额 − 销售成本，费用率 = 总费用 ÷ 销售额", "费用按固定和变动汇总，按用途填写的四类费用只用于分析占比。"],
      ["经营效率", "坪效 = 销售额 ÷ 面积，人效 = 毛利额 ÷ 在岗人数", "库存周转天数 = 平均库存成本 × 30 ÷ 销售成本。"],
      ["零售保本", "保本销售额 = 固定费用 ÷ 毛利率", "安全边际率 = 1 − 保本销售额 ÷ 销售额。风险模块采用边际贡献率，口径不同。"],
      ["利润差异", "进店量贡献 + 成交率贡献 + 件单价贡献 + 连带率贡献 + 毛利率贡献 + 费用贡献 + 零销售成本调整", "按列示顺序逐项用实际值替换目标值。零销售时，销售成本单独归因。"]
    ]
  },
  gold: {
    code: "G-OEM", name: "黄金结构", question: "新品、换新和金价各贡献多少？", outputs: "单克毛利 · 损益分账 · 金价情景",
    inputs: ["actual", "gold"], required: ["actual", "gold"], primary: "gold", source: "黄金经营",
    reference: "经营结构模型 / 黄金珠宝经营模型 G-OEM V1",
    formulas: [
      ["新品单克毛利", "（新品挂牌克价 − 基础金价）+（新品工费 − 加工成本）", "新品总毛利用新品交付克重计算。"],
      ["换新单克毛利", "换新工费毛利 + 增重系数 × 克价差 +（1 − 增重系数）× 回收毛利", "增重系数 =（换新交付克重 − 抵扣克重）÷ 换新交付克重。回收毛利以基础金价减回收作价和回炉合规成本计。"],
      ["经营利润", "新品毛利 + 换新毛利 − 质量成本 + 按件类及服务贡献 − 经营费用 − 库存资金成本", "月库存资金成本 = 库存资金占用 × 年化资金成本率 ÷ 12。经营费用引用同店同月的经营实际。"],
      ["财务口径利润", "经营利润 + 净敞口克重 ×（期末基础金价 − 期初基础金价）", "净敞口克重 = 库存净金重 ×（1 − 锁价比例）。情景推演保持经营利润不变。"]
    ]
  },
  risk: {
    code: "S-RM", name: "风险运营", question: "资金、现金和人员哪里最紧？", outputs: "年化 ROI · 现金安全 · 保本边际",
    inputs: ["actual", "gold", "risk"], required: ["actual", "gold", "risk"], primary: "risk", source: "风险监测",
    reference: "风险模型 / 珠宝店铺风险运营模型",
    formulas: [
      ["年化 ROI", "月经营利润 × 12 ÷ 总占用资本", "总占用资本 = 库存净金重 × 年初预算金价 + 按件库存成本 + 装修柜台净值 + 押金保证金。评级与店型达成率分别展示。"],
      ["现金安全天数", "可动现金 ÷（月现金支出 ÷ 当月天数）", "≥45 天为正常，20 至不足 45 天为关注，低于 20 天为预警。现金循环天数 = 存货天数 + 应收天数 − 应付天数。"],
      ["保本月销售", "固定费用 ÷ 边际贡献率", "边际贡献率 =（毛利 − 变动费用）÷ 销售额。安全边际率 =（实销 − 保本销售）÷ 实销。"],
      ["人才风险与评级", "人才风险分 =（六因子加权均分 − 1）÷ 4 × 100", "TOP1 客户集中度超过 40% 或两项及以上亮红灯时为红色预警。只有一项红灯为橙色预警，两项及以上黄灯为黄色关注。"]
    ]
  },
  competition: {
    code: "C-RM", name: "竞品应对", question: "跟价要多卖多少才能保本？", outputs: "实付差价 · 克重份额 · 应战测算",
    inputs: ["actual", "gold", "competition"], required: ["actual", "gold", "competition"], primary: "competition", source: "竞品应对",
    reference: "竞品竞争模型 / C-RM 应用工具包 V1",
    formulas: [
      ["实付克价与 PCI", "实付克价 = 挂牌克价 + 工费 − 折算让利", "同品类、同时间窗口对比。价格竞争力指数 PCI = 我方实付克价 ÷ 竞品实付克价。"],
      ["商圈克重份额", "本店黄金交付克重 ÷ 商圈同口径交付克重估算值", "商圈分母按客流捕获、坪效反推、访谈归属加权，权重分别为 45%、35%、20%。"],
      ["跟价保本销量增幅", "追平所需降幅 ÷（当前单克毛利 − 追平所需降幅）", "降幅吃完整个单克毛利时，保本增幅无法成立。核对弹性预测和月毛利影响，再确定响应动作。"],
      ["威胁度 TPI", "（五因子加权均分 − 1）÷ 4 × 100", "A 级 ≥60 分，B 级 ≥40 分且不足 60 分，其余为 C 级。覆盖率至少 90% 且有证据时可登记竞品行动。"]
    ]
  }
};
const modelSteps = { input: "输入", result: "结果", formula: "公式", action: "管理动作" };

function selectedMonthlyRecord() {
  return state.records.find(row => row.store === selection.store && row.month === selection.month);
}

function catalogueMetrics(key, rows) {
  if (!rows.length) return [["待录入", "—"]];
  if (key === "retail") {
    const a = aggregate(rows, "actual");
    return [["经营利润", compact(a.profit)], ["成交率", pct(a.conversion)]];
  }
  if (key === "risk") {
    const reports = riskRows(rows);
    const alerts = reports.filter(({ report }) => report.grade.endsWith("预警"));
    return [["红橙预警", alerts.length + " 家"], ["待核实", reports.filter(({ report }) => report.grade === "待核实").length + " 家"]];
  }
  const goldReports = rows.map(row => gold(row.gold, retail(row.actual).expenses));
  if (key === "gold") {
    const grams = sum(goldReports, "grams");
    return [["黄金交付", fmt(grams) + " 克"], ["单克毛利", money(divide(sum(goldReports, "gramGross"), grams))]];
  }
  const rivals = rows.map((row, i) => competition(row.competition, goldReports[i], row.gold.buyback));
  return rows.length === 1
    ? [["实付价差 / 克", signed(rivals[0].gap, money)], ["克重份额", pct(rivals[0].share)]]
    : [["A级威胁", rivals.filter(rival => rival.tpi >= 60).length + " 家"], ["证据达标", rows.filter(hasCompetitionEvidence).length + " 家"]];
}

function toolkitPage() {
  const rows = recordsFor();
  const cards = Object.entries(models).map(([key, model]) => {
    const eligible = rows.filter(row => ready(row, ...model.required));
    const measures = catalogueMetrics(key, eligible);
    return `<a class="sheet sheet-${key}" href="#${key}">
      <div class="sheet-title"><span>${model.code}</span>${icon(key)}</div>
      <h2>${model.name}</h2><p>${model.question}</p>
      <dl>${measures.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <div class="sheet-link">${eligible.length ? eligible.length + " 家门店有数据" : "从录入开始"}<span>进入模型 ${icon("arrow")}</span></div>
    </a>`;
  });
  return `<section class="catalogue"><h1>经营模型工具箱</h1><p>${esc(currentStore()?.name ?? "全部门店")} · ${esc(selection.month)} · 选择模型开展测算</p></section>
    <section class="sheets" aria-label="经营模型">${cards.join("")}</section>`;
}

function stepButton(step, label, extra = "") {
  return `<button class="button ${extra}" type="button" data-model-step="${step}">${label}</button>`;
}

function modelPage(key) {
  const model = models[key];
  const headings = `<div class="model-switch">${Object.entries(models).map(([id, item]) =>
    `<a href="#${id}" ${id === key ? 'aria-current="page"' : ""}>${item.code} · ${item.name}</a>`).join("")}</div>` +
    headline(model.name, model.question);
  if (key === "retail") {
    const tabs = [["result", "经营总览"], ["input", "录入与目标"], ["formula", "公式核对"]];
    const nav = `<nav class="model-steps" aria-label="零售经营">${tabs.map(([id, label]) =>
      `<button type="button" data-model-step="${id}" ${selection.modelStep === id ? 'aria-current="step"' : ""}>${label}</button>`).join("")}</nav>`;
    const body = selection.modelStep === "input" ? modelInput(model) :
      selection.modelStep === "formula" ? modelFormula(key, model) :
      recordsFor().length ? retailPage() : modelResult(key);
    return headings + nav + body;
  }
  const navigation = `<nav class="model-steps" aria-label="${model.name}流程">${Object.entries(modelSteps).map(([step, label], index) =>
    `<button type="button" data-model-step="${step}"${step === selection.modelStep ? ' aria-current="step"' : ""}><span>${index + 1}</span>${label}</button>`
  ).join("")}</nav>`;
  const content = {
    input: () => modelInput(model),
    result: () => modelResult(key),
    formula: () => modelFormula(key, model),
    action: () => modelActions(key)
  };
  return headings + navigation + content[selection.modelStep]();
}

function modelInput(model) {
  if (!state.stores.length) return empty("尚未添加门店", "建立门店档案后录入当月数据。", "data", "添加门店");
  if (!currentStore()) return focusStore("测算沿用顶部选择的月份。请选择一家门店录入或查看输入数据。");
  const saved = selectedMonthlyRecord();
  const entered = group => saved && hasGroup(saved, group);
  const group = model.inputs.includes(selection.modelGroup) ? selection.modelGroup : model.inputs.find(key => !entered(key)) ?? model.primary;
  const chips = model.inputs.map(key => `<button type="button" class="model-input-choice" data-model-group="${key}" aria-pressed="${key === group}">
    <span>${fieldGroups[key][0]}</span><small>${entered(key) ? "已录入" : key === "target" ? "可选 · 未录入" : "待录入"}</small>
  </button>`).join("");
  return part("模型输入", `${esc(currentStore().name)} · ${esc(selection.month)} · 已录入数据由四个模型共用`,
    `<div class="model-input-groups" aria-label="输入模块">${chips}</div>` +
    monthlyForm(group, saved ?? emptyRecord(), "保存并测算"));
}

function modelResult(key) {
  const model = models[key];
  const eligible = recordsFor().filter(row => ready(row, ...model.required));
  if (key === "competition" && !currentStore() && state.stores.length) return focusStore("各门店的竞品对象和商圈分母独立计算。");
  if (!eligible.length) {
    const saved = selectedMonthlyRecord();
    const missing = model.required.filter(group => !saved || !hasGroup(saved, group)).map(group => fieldGroups[group][0]).join("、");
    return part("等待输入", `同一门店和月份需录入 ${missing || "完整输入"}。`, stepButton("input", "录入模型数据", "primary"));
  }
  const result = { retail: retailPage, gold: goldPage, risk: riskPage, competition: competitionPage }[key];
  const scope = currentStore() ? esc(currentStore().name) : `${eligible.length} 家门店`;
  return `<div class="model-result-context"><p>${esc(selection.month)} · ${scope} · 按已录入的数据测算</p>
    <div class="button-row">${stepButton("formula", "核对计算公式")}${stepButton("action", "查看管理动作")}</div></div>` + result();
}

function formulaCheck(key, row) {
  const actual = retail(row.actual);
  if (key === "retail") {
    return [["销售额", money(actual.sales)], ["销售成本", money(actual.cost)], ["费用", money(actual.expenses)], ["经营利润", money(actual.profit)]];
  }
  if (key === "risk") {
    const report = risk(row, selection.month, currentStore().type);
    return [["月经营利润", money(actual.profit)], ["总占用资本", money(report.capital)], ["年化 ROI", pct(report.roi)], ["边际贡献率", pct(report.contributionRate)], ["保本月销售", money(report.breakeven)]];
  }
  const g = gold(row.gold, actual.expenses);
  if (key === "gold") {
    return [["新品毛利", money(g.fresh)], ["换新毛利", money(g.trade)], ["质量成本", money(row.gold.quality)], ["合并毛利", money(g.gross)], ["费用与资金成本", money(actual.expenses + g.carry)], ["金价敞口损益", money(g.capital)], ["财务口径利润", money(g.financial)]];
  }
  const c = competition(row.competition, g, row.gold.buyback);
  return [["我方实付克价", money(c.ourPaid)], ["竞品实付克价", money(c.theirPaid)], ["单克毛利", money(g.average)], ["每克降幅", money(c.cut)], ["保本销量增幅", pct(c.breakeven)]];
}

function modelFormula(key, model) {
  const record = selectedMonthlyRecord();
  const check = currentStore() && record && ready(record, ...model.required)
    ? part("本月核算", esc(currentStore().name) + " · " + esc(selection.month), pairs(formulaCheck(key, record)))
    : "";
  return part("计算公式", model.reference,
    `<div class="formula-grid">${model.formulas.map(([title, formula, note]) => `<article class="formula-entry"><h3>${title}</h3><p class="formula-equation">${formula}</p><p>${note}</p></article>`).join("")}</div>`) +
    check + (key === "retail" ? stepButton("result", "回到经营总览") : `<div class="button-row">${stepButton("result", "回到结果")}${stepButton("action", "查看管理动作", "primary")}</div>`);
}

function hasCompetitionEvidence(record) {
  return record.competition.coverage >= 90 && Boolean(record.competition.evidence.trim());
}

function suggestModelAction(key, row) {
  const actual = retail(row.actual);
  if (key === "retail") {
    if (!hasGroup(row, "target")) return ["补齐同月经营目标", "录入目标数据后，按经营杠杆拆解利润差异。", "补齐同月经营目标"];
    const target = retail(row.target);
    const gap = retailGap(actual, target).sort((a, b) => a.value - b.value)[0];
    if (gap.value < -.01) return [`核查${gap.label}偏差`, `${gap.label}带来的利润偏差为 ${signed(gap.value, money)}。记录责任人、基线和下次验证指标。`, `缩小${gap.label}带来的利润缺口`];
    return ["复盘经营杠杆", "复核盈利来自哪些经营杠杆，并记录可延续的动作。", "回看下月经营利润及主要杠杆"];
  }
  if (key === "risk") {
    const r = risk(row, selection.month, currentStore().type);
    const signals = r.indicators.filter(item => ["red", "amber"].includes(item.light));
    const focus = signals.find(item => item.name === "TOP1 客户集中度" && item.light === "red") ??
      signals.find(item => item.light === "red") ?? signals[0];
    if (focus) return [`复核${focus.name}`, `当期评级为${r.grade}。${focus.name}为 ${lightValue(focus)}。${focus.detail}。`, `复查${focus.name}与相应预警阈值`];
    return ["复核风险数据", `当期评级为${r.grade}。确认现金、占用资本和客户集中度的填报口径。`, "核对风险信号和下期数据完整性"];
  }
  const g = gold(row.gold, actual.expenses);
  if (key === "gold") {
    if (g.exposure > 0 && Math.abs(g.capital) > Math.abs(g.operating)) {
      return ["评审黄金净敞口", `金价敞口损益为 ${signed(g.capital, money)}，绝对值高于当期经营利润。`, "复核净敞口、锁价比例及金价下行情景"];
    }
    return ["对账新品与换新毛利", `新品单克毛利为 ${money(g.s1)}，换新单克毛利为 ${money(g.s2)}，换新增重系数为 ${pct(g.addedRatio)}。`, "核对工费毛利、回收作价和换新增重系数"];
  }
  const c = competition(row.competition, g, row.gold.buyback);
  if (!hasCompetitionEvidence(row)) return ["补齐竞品情报", "情报覆盖率达到 90% 并录入证据编号后，可登记竞品行动。", ""];
  if (c.profitImpact === null || !c.ourPaid || !c.theirPaid) return ["核对实付克价与单克毛利", "补齐双方实付克价和我方黄金单克毛利，再评估追价空间。", "复核实付克价、交付克重与单克毛利"];
  if (c.cut > .5 && c.profitImpact > 0) return ["评审等价跟价方案", `追平所需降幅为 ${money(c.cut)} / 克。当前假设下的月毛利影响为 ${signed(c.profitImpact, money)}。`, "审核保本销量增幅、价格弹性和月毛利影响"];
  return ["评估结构与服务响应", `我方实付价差为 ${signed(c.gap, money)} / 克。优先验证货品和服务方案的成效。`, "回看可比商圈克重份额与单克毛利"];
}

function modelActions(key) {
  const model = models[key];
  if (!state.stores.length) return empty("尚未添加门店", "建立门店档案后可登记管理动作。", "data", "添加门店");
  if (!currentStore()) return focusStore("选择一家门店，为当月模型结果建立跟进行动。");
  const row = selectedMonthlyRecord();
  if (!row || !ready(row, ...model.required)) return part("等待测算", "填报模型所需数据后生成当月可执行的核查建议。", stepButton("input", "检查模型输入", "primary"));
  const [title, note, metric] = suggestModelAction(key, row);
  const tasks = filteredTasks().filter(task => task.source === model.source);
  const actionButton = metric ? `<button type="button" class="button primary" data-task="${model.source}" data-title="${esc(title)}" data-metric="${esc(metric)}">${icon("plus")}建立行动</button>` :
    stepButton("input", "补录竞品情报", "primary");
  return part("建议动作", `${esc(currentStore().name)} · ${esc(selection.month)}`,
    `<div class="model-action-card"><div><h3>${esc(title)}</h3><p>${esc(note)}</p>${metric ? `<small>验证指标 · ${esc(metric)}</small>` : ""}</div>${actionButton}</div>`) +
    part("本月相关行动", "", tasks.length ? taskTable(tasks) : '<p class="notice">此模型本月暂无行动，可以从上方建议开始登记。</p>');
}
