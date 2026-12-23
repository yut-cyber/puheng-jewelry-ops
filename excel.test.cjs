const {readFileSync}=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ExcelJS=require('./site/vendor/exceljs/dist/exceljs.min.js');
const dom={addEventListener(){},classList:{add(){},remove(){}}};
const ctx=vm.createContext({location:{hash:"#data"},document:{querySelector:()=>dom,addEventListener(){}},window:dom,requestAnimationFrame(){},localStorage:{getItem:()=>null},console,ExcelJS,assert,Date});
for(const file of ["models","toolkit","insights","management","board","excel","period-preview","data-center","app"])vm.runInContext(readFileSync(__dirname+"/site/"+file+".js","utf8"),ctx);
const run=s=>vm.runInContext(s,ctx);
(async()=>{
const directory=new ExcelJS.Workbook(), roster=directory.addWorksheet("名单");
roster.addRows([["区域","序号","店铺","店经理"],["一区",1,"甲","A"],[null,2,"乙","B"],["二区",3,"丙","C"]]);
roster.getCell("XFC4").numFmt="0";
const report=new ExcelJS.Workbook(), ws=report.addWorksheet("经营");
ws.addRows([Object.values(run("periodColumns.ops")),
  ["甲",100,90,"90%",20,"20%",10,1,"10%",4,1,5,6,{formula:"M2/L2"},1,1,"25%"],
  ["乙",100,80,"80%",20,"25%",20,2,"10%",3,1,15,9,0.6,2,2,"30%"],
  ["甲店",100,0,"0%",0,null,0,0,null,0,0,0,0,null,3,3,null],
  ["合计",300,170,null,40,null,30,3,null,7,2,20,15]]);
ctx.directory=directory;ctx.report=report;
run(`{
  const ops=periodFile(report,"ops.xlsx"),people=periodFile(directory,"list.xlsx");
  const joined=periodMatch({ops,people});
  assert.equal(ops.skipped,1);
  assert.equal(joined.stores[1].area,"一区");
  assert.equal(joined.stores[0].rate,1.2);
  assert.equal(joined.stores[0].margin,0.25);
  assert.equal(joined.stores[2].rate,null);
  assert.equal(joined.onlyOps[0].name,"甲店");
  assert.equal(joined.onlyPeople[0].name,"丙");
  assert.equal(periodTotals(joined.stores).rate,0.75);
  assert.equal(periodTotals([{plan:5,net:null}]).rate,null);
  const first=mergePeriods(undefined,{people},"t1");
  const second=mergePeriods(first,{ops},"t2");
  const third=mergePeriods(second,{ops:{...ops,file:"different.xlsx"}},"t3");
  const latest=mergePeriods(third,{ops},"t4");
  assert.equal(first.reports.length,0);
  assert.equal(latest.reports.length,2);
  assert.equal(latest.reports[0].savedAt,"t4");
  assert.equal(latest.people.savedAt,"t1");
  const restored=validateWorkspace(JSON.parse(JSON.stringify({...newWorkspace(),periodData:latest})));
  assert.equal(restored.records.length,0);
  assert.equal(restored.periodData.reports[1].file,"different.xlsx");
  assert.equal(periodMatch({people:restored.periodData.people,ops:restored.periodData.reports[0]}).stores[1].manager,"B");
  restored.periodData.people.rows.push(restored.periodData.people.rows[0]);
  assert.throws(()=>validateWorkspace(restored),/名单格式/);
  assert.equal(mergePeriods(mergePeriods(undefined,{ops},"t1"),{people},"t2").reports[0].savedAt,"t1");
}`);
roster.addRow(["二区",4,"甲","D"]);
assert.throws(()=>run('periodFile(directory,"list.xlsx")'),/同名/);
for (const kind of ["retail","all","gold","risk","competition","export"]){
 const wb=run('buildBook(state,"'+kind+'")');
 const buf=await wb.xlsx.writeBuffer();
 const w=new ExcelJS.Workbook();
 await w.xlsx.load(buf,{ignoreNodes:["mergeCells","dataValidations","drawing","hyperlinks","conditionalFormatting"]});
 assert.equal(w.worksheets[0].name,"月报数据");
 if(kind!=="export") continue;
 assert.equal(w.worksheets.length,9);ctx.workbook=w;
 run(`
 session={wb:workbook,scope:"actual"};setSource("0");
 const d=mappedDraft();
 const batchCheck=checkDraft(newWorkspace(),d);
 assert.equal(batchCheck.errors.length,0,JSON.stringify(batchCheck.errors.slice(0,1)));
 assert.equal(batchCheck.estimated,false);
 assert.equal(batchCheck.next.records.length,18);
 assert.equal(sheetText(batchCheck.next,"export"),sheetText(state,"export"));
 assert.equal(workbook.worksheets[1].getCell("G7").result,143145);
 assert.equal(valueInUnits("16.5",{group:"actual",unit:"元"},true),"165000");
 assert.equal(valueInUnits("22%",{group:"risk",unit:"%"}),"22");
 assert.equal(matchColumn("店铺名称"),"门店");
 assert.equal(matchColumn("开单数"),"actual.orders");
 assert.equal(matchColumn("销售数量"),"actual.units");
 assert.equal(matchColumn("实收金额"),"actual.sales");
 d.rows[0].obj["月份"]="2026-13";
 d.rows[1].obj["actual.orders"]="bad";
 assert.equal(checkDraft(newWorkspace(),d).errors.length,2);
 `);
}
console.log("Excel round-trip and validation passed");
})().catch(e=>{console.error(e.message.slice(0,500),e.stack.split("\n").slice(-6));process.exitCode=1});
