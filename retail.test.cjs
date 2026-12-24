const {readFileSync} = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const dom = { addEventListener(){}, classList:{add(){}, remove(){}} };
const context = vm.createContext({
  location:{hash:"#retail"}, document:{querySelector:()=>dom,addEventListener(){}},
  window:dom, requestAnimationFrame(){}, localStorage:{getItem:()=>null}, assert,
  close:(a,b)=>assert.ok(Math.abs(a-b)<1e-6, a+" != "+b)
});
for (const file of ["models","toolkit","insights","management","board","excel","period-preview","report-link","business","data-center","app"]) {
  vm.runInContext(readFileSync(__dirname+"/site/"+file+".js","utf8"), context);
}
vm.runInContext(`
  validateWorkspace(state);
  const csv = sheetText(state,"export");
  const batch = prepareBatch(newWorkspace(),csv);
  assert.equal(batch.next.records.length,state.records.length);
  assert.equal(batch.next.stores.length,state.stores.length);
  assert.equal(sheetText(batch.next,"export"),csv);
  assert.equal(prepareBatch(state,csv).changes[0][2],"更新");
  assert.throws(()=>prepareBatch(state,csv+csv.split(String.fromCharCode(10))[1]),/重复/);
  assert.throws(()=>prepareBatch(state,csv.replace("2026-06","2026-13")),/月份/);
  assert.equal(sheetText(state,"export"),csv);
  assert.doesNotMatch(overview(),/undefined|NaN|Infinity/);
  const all=recordsFor();
  const partial=all.slice(0,2).map((row,i)=>({...row,included:[i?"target":"actual"]}));
  const progress=filingSummary(state.stores,partial);
  assert.equal(progress.missing.length,2);
  assert.equal(progress.filed.length,1);
  assert.equal(monthFilings().filed.length,3);
  assert.match(lastImportLabel({lastImportAt:"2026-11-01"}),/2026-11-01/);
  const shops=overviewStores(all,riskRows(all));
  assert.equal(initialFocus(shops).id,"mall");
  assert.equal(initialFocus(shops).delta,-14028);
  assert.match(diagnostic(shops[1]),/66.6%/);
  assert.match(diagnostic(shops[1]),/首要减利因素 · 毛利率/);
  assert.match(ratioCell(shops[0],matrixFields()[5]),/class="met"/);
  assert.equal(targetRatio(100,0),null);
  assert.equal(targetRatio(0,100),0);
  assert.equal(targetRatio(null,100),null);
  selection.focusId="community";
  assert.equal(initialFocus(shops).id,"community");
  assert.equal(selection.store,"all");
  assert.match(overview(),/集团|门店目标达成/);
  assert.equal(selection.modelStep,"result");
  assert.ok(retailPage().includes("利润模拟"));
  const sample = retail({visits:12000,orders:2640,units:3564,sales:598752,cost:323326.08,
    fixed:107250,variable:57750,area:120,staff:9,inventory:650000});
  assert.equal(historyFor(recordsFor()).length,6);
  assert.match(retailPage(),/class="fall"/);
  assert.match(retailPage(),/class="heat"/);
  assert.match(reverseProfit(sample,110425.92),/12,000/);
  assert.match(revenueFlow(sample),/class="revenue"/);
  assert.doesNotMatch(revenueFlow({...sample,profit:-1}),/class="revenue"/);
  close(sample.unitPrice,168);
  close(sample.attachment,1.35);
  close(sample.profit,110425.92);
  close(sample.breakeven,233152.173913043);
  close(sample.safety,.61060309792);
  close(sample.density,4989.6);
  close(sample.staffGross,30602.88);
  close(sample.turnover,60.310631298);
  for (const [key] of retailLevers) {
    const cost = key === "expenses";
    close(retailScenario(sample,{[key]:cost?-5:5}).profit-sample.profit,cost?8250:13771.296);
  }
  close(retailScenario(sample,{visits:5,conversion:5}).sales,598752*1.05*1.05);
  close(median([null,1,4,2,3]),2.5);
  const zero = retail({...emptyRecord().actual,cost:75});
  assert.equal(zero.margin,null);
  assert.equal(retailScenario(zero,{}),null);
  close(sum(retailGap(zero,sample),"value"),zero.profit-sample.profit);
  const rows = recordsFor();
  delete rows[0].actual.area;
  validateWorkspace(state);
  assert.equal(retailSummary(rows).density,null);
  rows[0].included=["actual"];
  assert.ok(retailPage().includes("2 / 3"));
  rows.forEach(row=>row.included=["actual"]);
  assert.ok(retailPage().includes("补录目标"));
  assert.doesNotMatch(overview(),/undefined|NaN|Infinity/);
  assert.match(overview(),/待补录经营目标/);
  assert.match(overview(),/风险待核算/);
  assert.doesNotMatch(retailPage(),/NaN|undefined|Infinity/);
  selection.store=rows[0].store;
  assert.ok(modelInput(models.retail).includes("营业面积"));
  assert.throws(()=>validateGroup("actual",{...rows[0].actual,passing:1}));
  assert.throws(()=>validateGroup("actual",{...rows[0].actual,admin:999999}));
`,context);
console.log("Retail regression checks passed");
