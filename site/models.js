"use strict";

// Percent inputs are displayed as 0–100. Rates returned by formulas are fractions.
const rate = value => value / 100;
const divide = (numerator, denominator) => Number.isFinite(numerator) && denominator > 0 ? numerator / denominator : null;
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
const businessMonth = date => +date.slice(8)>25 ? previousMonth(date.slice(0,7),-1) : date.slice(0,7);
const daysIn = month => new Date(+month.slice(0, 4), +month.slice(5, 7)-1, 0).getDate();

const retailFields = [
  ["visits", "进店量", "组", 1], ["orders", "成交单数", "单", 1], ["units", "成交件数", "件", 1],
  ["sales", "销售额", "元"], ["cost", "销售成本", "元"], ["fixed", "固定费用", "元"],
  ["variable", "变动费用", "元"]
];
const retailExtras = [
  ["passing", "路过量", "人", 1], ["buyers", "购买会员", "人", 1], ["repeat", "复购会员", "人", 1],
  ["area", "营业面积", "㎡"], ["staff", "在岗人数", "人", 1], ["inventory", "平均库存成本", "元"],
  ["rent", "租金", "元"], ["payroll", "人事", "元"], ["marketing", "营销", "元"], ["admin", "管理", "元"]
];
const goldFields = [
  ["base", "期初基础金价", "元/克"], ["end", "期末基础金价", "元/克"], ["andPrice", "新品挂牌克价", "元/克"],
  ["fee", "新品工费", "元/克"], ["workCost", "加工成本", "元/克"], ["newGrams", "新品交付", "克"],
  ["tradeGrams", "换新交付", "克"], ["creditGrams", "换新抵扣", "克"], ["tradeFee", "换新工费", "元/克"],
  ["buyback", "回收作价", "元/克"], ["refine", "回炉与合规成本", "元/克"], ["quality", "质量成本 COPQ", "元"],
  ["pieceMargin", "按件类毛利", "元"], ["serviceMargin", "服务及其他贡献", "元"],
  ["stockGrams", "库存净金重", "克"], ["locked", "锁价比例", "%", .01, 100],
  ["stockValue", "库存资金占用", "元"], ["capitalRate", "年化资金成本率", "%", .01, 100]
];
const talentFactors = [["薪资竞争力", .2], ["提成稳定性", .15], ["客户绑定集中", .25], ["带教梯队断层", .15], ["连续高强度", .1], ["晋升停滞", .15]];
const riskFields = [
  ["budgetGold", "年初预算金价", "元/克"], ["pieceStock", "按件库存成本", "元"], ["equipment", "装修柜台净值", "元"], ["deposit", "押金保证金", "元"],
  ["averageStock", "平均库存成本", "元"], ["receivableDays", "应收天数", "天"], ["payableDays", "应付天数", "天"],
  ["cash", "可动现金", "元"], ["outflow", "月现金支出", "元"], ["topClient", "TOP1 客户集中度", "%", .01, 100],
  ["coreStaff", "核心员工数", "人", 1], ["hire", "单人招聘成本", "元"], ["training", "单人带教成本", "元"],
  ["rampMonths", "爬坡月数", "月"], ["personalMargin", "月均个人毛利", "元"], ["rampGap", "爬坡效率差", "%", .01, 100],
  ["memberCount", "绑定会员数", "人", 1], ["memberMargin", "会员年均毛利", "元"],
  ["migration", "客户迁移率", "%", .01, 100], ["compliance", "操作合规敞口", "元"],
  ...talentFactors.map(([label], index) => ["talent" + index, label + "风险", "分", 1, 5, 1])
];
const threatFactors = [["价差杀伤力", .25], ["换新回收差", .2], ["位置可见性", .2], ["货品重叠度", .2], ["客群重叠度", .15]];
const competitionFields = [
  ["ours", "我方挂牌", "元/克"], ["ourFee", "我方工费", "元/克"], ["ourDiscount", "我方让利", "元/克"], ["their", "竞品挂牌", "元/克"],
  ["theirFee", "竞品工费", "元/克"], ["theirDiscount", "竞品让利", "元/克"], ["theirBuyback", "竞品回收价", "元/克"],
  ["marketVisits", "商圈可比柜台客流", "人", 1], ["marketConversion", "商圈成交率", "%", .01, 100], ["marketOrderGrams", "商圈客单克重", "克"],
  ["marketArea", "商圈可比柜台面积", "㎡"], ["marketDensity", "商圈月坪效", "元/㎡"], ["marketPaid", "商圈实付克价", "元/克"],
  ["choice", "访谈选择本店比例", "%", .01, 100], ["previousShare", "上月份额", "%", .01, 100],
  ["elasticity", "价格弹性绝对值", "倍"], ["coverage", "可核验情报覆盖率", "%", .01, 100],
  ...threatFactors.map(([label], index) => ["threat" + index, label, "分", 1, 5, 1])
];

const storeTypes = {
  "旗舰店": { roi: .12, margin: .25 }, "商场店": { roi: .1, margin: .2 },
  "社区店": { roi: .08, margin: .18 }, "商场专柜": { roi: .06, margin: .15 }
};

function retail(input) {
  const gross = input.sales - input.cost;
  const expenses = input.fixed + input.variable;
  return {
    ...input, gross, expenses, profit: gross - expenses,
    conversion: divide(input.orders, input.visits),
    unitPrice: divide(input.sales, input.units),
    attachment: divide(input.units, input.orders),
    atv: divide(input.sales, input.orders),
    margin: divide(gross, input.sales),
    expenseRate: divide(expenses, input.sales), profitRate: divide(gross - expenses, input.sales),
    entry: divide(input.visits, input.passing), repurchase: divide(input.repeat ?? NaN, input.buyers),
    density: divide(input.sales, input.area), staffGross: divide(gross, input.staff),
    turnover: divide(input.inventory * 30, input.cost),
    ...Object.fromEntries(["rent", "payroll", "marketing", "admin"].map(k => [k + "Rate", divide(input[k] ?? NaN, input.sales)])),
    ...retailSafety(input.fixed, gross, input.sales)
  };
}

// Retail calculator sheet 03 uses gross margin. Risk uses contribution margin instead.
function retailSafety(fixed, gross, sales) {
  const breakeven = divide(fixed, divide(gross, sales));
  return { breakeven, safety: breakeven === null ? null : divide(sales - breakeven, sales) };
}

function retailScenario(actual, changes) {
  const next = key => actual[key] * (1 + (changes[key] ?? 0) / 100);
  const conversion = next("conversion"), margin = next("margin"), attachment = next("attachment");
  if (!actual.sales || margin > 1 + 1e-12 || attachment < 1) return null;
  const sales = actual.sales * ["visits", "conversion", "unitPrice", "attachment"].reduce((factor, key) => factor * (1 + (changes[key] ?? 0) / 100), 1);
  const gross = sales * margin;
  return { sales, gross, profit: gross - next("expenses") };
}

function retailGap(actual, target) {
  const a = [actual.visits, actual.conversion ?? 0, actual.unitPrice ?? 0, actual.attachment ?? 0, actual.margin ?? 0];
  const t = [target.visits, target.conversion ?? 0, target.unitPrice ?? 0, target.attachment ?? 0, target.margin ?? 0];
  const product = values => values.reduce((total, value) => total * value, 1);
  const labels = ["进店组数", "组均单数", "件单价", "连带率", "毛利率", "费用"];
  const bridge = a.map((_, index) => product([...a.slice(0, index + 1), ...t.slice(index + 1)]) - product([...a.slice(0, index), ...t.slice(index)]));
  const contributions = [...bridge, target.expenses - actual.expenses].map((value, index) => ({ label: labels[index], value }));
  // A cost posted without sales cannot be represented by a gross margin rate.
  const adjustment = (target.sales === 0 ? target.cost : 0) - (actual.sales === 0 ? actual.cost : 0);
  if (adjustment) contributions.push({ label: "零销售成本调整", value: adjustment });
  return contributions;
}

function gold(g, expenses) {
  const spread = g.andPrice - g.base;
  const feeMargin = g.fee - g.workCost;
  const recoveryMargin = g.base - g.buyback - g.refine;
  const addedGrams = g.tradeGrams - g.creditGrams;
  const addedRatio = divide(addedGrams, g.tradeGrams);
  const s1 = spread + feeMargin;
  const s2 = addedRatio === null ? null : g.tradeFee - g.workCost + addedRatio * spread + (1 - addedRatio) * recoveryMargin;
  const fresh = g.newGrams * s1;
  const trade = g.tradeGrams * (s2 ?? 0);
  const grams = g.newGrams + g.tradeGrams;
  const gramGross = fresh + trade - g.quality;
  const gross = gramGross + g.pieceMargin + g.serviceMargin;
  const carry = g.stockValue * rate(g.capitalRate) / 12;
  const operating = gross - expenses - carry;
  const exposure = g.stockGrams * (1 - rate(g.locked));
  const capital = exposure * (g.end - g.base);
  return { spread, feeMargin, recoveryMargin, addedGrams, addedRatio, s1, s2, fresh, trade, grams, gramGross, gross, carry, operating, exposure, capital, financial: operating + capital, average: divide(gramGross, grams), penetration: divide(g.tradeGrams, grams) };
}

const lowLight = (value, green, amber) => value === null ? "unknown" : value >= green ? "green" : value >= amber ? "amber" : "red";
function risk(record, month, type) {
  const r = record.risk;
  const a = retail(record.actual);
  const days = daysIn(month);
  const capital = record.gold.stockGrams * r.budgetGold + r.pieceStock + r.equipment + r.deposit;
  const roi = divide(a.profit * 12, capital);
  const eva = a.profit * 12 - capital * rate(record.gold.capitalRate);
  const inventoryDays = divide(r.averageStock * days, a.cost);
  const ccc = inventoryDays === null ? null : inventoryDays + r.receivableDays - r.payableDays;
  const cashDays = divide(r.cash * days, r.outflow);
  const contribution = a.gross - a.variable;
  const contributionRate = divide(contribution, a.sales);
  const breakeven = divide(a.fixed, contributionRate);
  const safety = breakeven === null ? null : divide(a.sales - breakeven, a.sales);
  const dol = divide(contribution, a.profit);
  const talent = Math.round((talentFactors.reduce((score, [, weight], i) => score + r["talent" + i] * weight, 0) - 1) * 2500) / 100;
  const talentLight = talent > 60 ? "red" : talent >= 40 ? "amber" : "green";
  const talentCost = r.hire + r.training + r.rampMonths * r.personalMargin * rate(r.rampGap) + r.memberCount * r.memberMargin * rate(r.migration) + r.compliance;
  const expected = talentCost * r.coreStaff * ({ red: .45, amber: .25, green: .1 }[talentLight]);
  const indicators = [
    { name: "年化投资回报", value: roi, light: lowLight(roi, .14, .07), unit: "percent", detail: "预算金价计量 · 绿灯 ≥ 14%" },
    { name: "现金安全天数", value: cashDays, light: lowLight(cashDays, 45, 20), unit: "day", detail: "可动现金 ÷ 日均现金支出 · 绿灯 ≥ 45 天" },
    { name: "安全边际率", value: safety, light: breakeven === null && a.sales > 0 && contribution <= 0 ? "red" : lowLight(safety, .25, .15), unit: "percent", detail: "（实销 − 保本销售）÷ 实销 · 绿灯 ≥ 25%" },
    { name: "人才流失风险", value: talent, light: talentLight, unit: "score", detail: "六因子加权 · 红灯 > 60 分" },
    { name: "TOP1 客户集中度", value: rate(r.topClient), light: r.topClient > 40 ? "red" : r.topClient > 30 ? "amber" : "green", unit: "percent", detail: "高于 40% 一票红灯" }
  ];
  const count = light => indicators.filter(item => item.light === light).length;
  const grade = r.topClient > 40 || count("red") >= 2 ? "红色预警" : count("red") === 1 ? "橙色预警" : count("amber") >= 2 ? "黄色关注" : count("unknown") ? "待核实" : "运行平稳";
  const benchmark = storeTypes[type];
  return { indicators, grade, roi, eva, capital, cashDays, ccc, inventoryDays, contributionRate, breakeven, safety, dol, talentCost, expected, roiAchievement: roi === null ? null : divide(roi, benchmark.roi), benchmark };
}

function competition(c, g, buyback) {
  const ourPaid = c.ours + c.ourFee - c.ourDiscount;
  const theirPaid = c.their + c.theirFee - c.theirDiscount;
  const gap = ourPaid - theirPaid;
  const estimates = [c.marketVisits * rate(c.marketConversion) * c.marketOrderGrams, divide(c.marketArea * c.marketDensity, c.marketPaid), divide(g.grams, rate(c.choice))];
  const denominator = estimates.every(value => value > 0) ? estimates[0] * .45 + estimates[1] * .35 + estimates[2] * .2 : null;
  const share = divide(g.grams, denominator);
  const shareChange = share === null ? null : share - rate(c.previousShare);
  const cut = Math.max(gap, 0);
  const breakeven = cut === 0 ? 0 : g.average === null ? null : divide(cut, g.average - cut);
  const uplift = c.elasticity * (divide(cut, ourPaid) ?? 0);
  const profitImpact = g.average === null ? null : g.grams * ((1 + uplift) * (g.average - cut) - g.average);
  const tpi = Math.round((threatFactors.reduce((score, [, weight], index) => score + weight * c["threat" + index], 0) - 1) * 2500) / 100;
  const level = tpi >= 60 ? "A 级 · 24 小时 / 集团" : tpi >= 40 ? "B 级 · 72 小时 / 区域" : "C 级 · 门店周会观察";
  const budget = denominator === null || g.average === null ? null : Math.max(0, rate(c.previousShare) * denominator - g.grams) * Math.max(0, g.average) * .5;
  return { ourPaid, theirPaid, gap, pci: divide(ourPaid, theirPaid), buybackGap: c.theirBuyback - buyback, estimates, share, shareChange, cut, breakeven, uplift, profitImpact, tpi, level, budget };
}

function emptyRecord() {
  const blank = fields => Object.fromEntries(fields.map(([key, , , , , minimum]) => [key, minimum ?? 0]));
  return { actual: blank(retailFields), target: blank(retailFields), gold: blank(goldFields), risk: blank(riskFields), competition: { ...blank(competitionFields), evidence: "" } };
}

function seedWorkspace() {
  const stores = [
    { id: "flagship", name: "中央广场旗舰店", type: "旗舰店" },
    { id: "mall", name: "万象商场店", type: "商场店" },
    { id: "community", name: "云栖社区店", type: "社区店" }
  ];
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const records = stores.flatMap(({ id }, i) => months.map((month, j) => {
    const scale = [1, .5, .24][i];
    const growth = [.75, .88, .83, .99, .947, 1.062][j];
    const scaled = number => Math.round(number * scale);
    const sales = Math.round(scaled(1800000) * growth);
    return {
      store: id, month,
      actual: { passing: scaled(48000), buyers: scaled(710), repeat: scaled(104 + j * 3), area: scaled(125), staff: scaled(10),
        rent: scaled(82000), payroll: scaled(120000), marketing: scaled(28000),
        admin: scaled(190000) + scaled(58000) - scaled(82000) - scaled(120000) - scaled(28000),
        visits: scaled(9100 + j * 310), orders: scaled(1000 + j * 57), units: scaled(1280 + j * 79), sales, cost: Math.round(sales * [.824, .841, .812][i]), fixed: scaled(190000), variable: scaled(58000) },
      target: { visits: scaled(10500), orders: scaled(1310), units: scaled(1660), sales: scaled(1860000), cost: scaled(1525000), fixed: scaled(190000), variable: scaled(61000) },
      gold: { base: 805, end: 812 - j, andPrice: 809, fee: 52, workCost: 24, newGrams: scaled(1250 + j * 40), tradeGrams: scaled(420 + j * 13), creditGrams: scaled(310 + j * 9), tradeFee: 62, buyback: 775, refine: 12, quality: scaled(3000), pieceMargin: Math.round(sales * .137), serviceMargin: scaled(3100), stockGrams: scaled(3400), locked: [55, 42, 65][i], stockValue: scaled(3600000), capitalRate: 7 },
      risk: { budgetGold: 785, pieceStock: scaled(950000), equipment: scaled(660000), deposit: scaled(190000), averageStock: scaled(3500000), receivableDays: 6, payableDays: 19, cash: scaled([307000, 156000, 430000][i]), outflow: scaled(264000), topClient: [28, 41, 33][i], coreStaff: [4, 3, 2][i], hire: 8000, training: 9500, rampMonths: 3, personalMargin: 18000, rampGap: 50, memberCount: 120, memberMargin: 800, migration: 20, compliance: 7400, talent0: 3, talent1: 2, talent2: [3, 5, 3][i], talent3: 3, talent4: 2, talent5: 3 },
      competition: { ours: 809, ourFee: 52, ourDiscount: 4, their: 799, theirFee: 44, theirDiscount: 5, theirBuyback: 792, marketVisits: scaled(62000), marketConversion: 4.2, marketOrderGrams: 3.6, marketArea: scaled(620), marketDensity: 14500, marketPaid: 838, choice: 17.8, previousShare: 19.6, elasticity: 3, coverage: 94, threat0: 3, threat1: 5, threat2: 4, threat3: 3, threat4: 4, evidence: "演示情报 · Q-1126" }
    };
  }));
  const tasks = [
    { id: "demo-1", store: "mall", month: "2026-11", title: "复核核心客户集中度", source: "风险监测", owner: "区域运营", due: "2026-12-05", status: "待执行", metric: "TOP1 客户集中度 ≤ 40%", result: "" },
    { id: "demo-2", store: "flagship", month: "2026-11", title: "回看换新增重与工费表现", source: "黄金经营", owner: "商品负责人", due: "2026-12-08", status: "执行中", metric: "换新增重系数 ≥ 25%", result: "" },
    { id: "demo-3", store: "community", month: "2026-11", title: "复盘周末试戴转化", source: "零售诊断", owner: "门店负责人", due: "2026-12-10", status: "待复盘", metric: "成交率提升 1 个百分点", result: "" }
  ];
  return { version: 1, mode: "demo", stores, records, tasks };
}
