"use strict";

// These are period totals and a directory, never monthly input records.
const periodColumns = {
  ops: {name:"店铺名称",visitPlan:"进店任务",visits:"进店量",visitRate:"进店率",offline:"线下成交量",
    dealRate:"成交率",online:"线上成交量",conversions:"转化量",conversionRate:"转化率",
    revenue:"转化额(万)",gross:"转化毛利(万)",plan:"净任务(万)",net:"净毛利(万)",rate:"净完成率",
    rank:"排名",rank2:"排名1",margin:"毛利率"},
  people: {name:"店铺",area:"区域",manager:"店经理",serial:"序号"}
};
function periodNumber(cell,rate){
  const raw=rawCell(cell);
  const text=String(raw).trim().replace(/％/g,"%").replace(/,/g,"");
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(text))return null;
  const percent=text.endsWith("%");
  const n=Number(text.replace("%",""));
  if(!Number.isFinite(n)||percent&&!rate)return null;
  return percent?n/100:n;
}
function periodFile(wb,file){
  // The roster can contain formatting through column XFC. Only inspect the header band.
  const norm=v=>String(v).normalize("NFKC").replace(/\s/g,"").replace(/\(万元\)/g,"(万)");
  for(const sheet of wb.worksheets){
    for(let n=1;n<=Math.min(15,sheet.rowCount);n++){
      const row=sheet.findRow(n);
      if(!row)continue;
      const headers=new Map();
      for(let j=1;j<=Math.min(48,row.cellCount);j++){
        const cell=row.findCell(j);
        if(cell)headers.set(norm(rawCell(cell)),j);
      }
      const has=h=>headers.has(h);
      const kind=["店铺名称","净毛利(万)","净任务(万)","线下成交量","转化量"].every(has)?"ops":
        ["区域","店铺","店经理"].every(has)?"people":null;
      if(!kind)continue;
      const schema=periodColumns[kind],rows=[],seen=new Map();
      const missing=Object.values(schema).filter(h=>!has(h)&&h!=="序号");
      if(missing.length)throw Error("报表缺少列："+missing.join("、"));
      if(sheet.rowCount>10000)throw Error("报表超过 10,000 行，请拆分后预览。");
      let area="",skipped=0;
      for(let i=n+1;i<=sheet.rowCount;i++){
        const line=sheet.findRow(i);
        if(!line)continue;
        const at=k=>line.getCell(headers.get(schema[k]));
        const text=k=>String(rawCell(at(k))).trim();
        const name=text("name");
        if(/^(?:合计|总计|汇总|小计|全区合计|.*小计)$/.test(norm(name))){skipped++;continue;}
        if(kind==="people"&&text("area"))area=text("area");
        if(!name){
          if(kind==="ops"?["visits","plan","net"].some(k=>text(k)):text("manager"))throw Error("第 "+i+" 行缺少店名，请核对原表。");
          continue;
        }
        if(seen.has(name))throw Error("第 "+seen.get(name)+"、"+i+" 行有同名门店，请核对后再预览。");
        seen.set(name,i);
        if(kind==="people"){
          rows.push({name,area,manager:text("manager"),serial:has("序号")?text("serial"):""});
          continue;
        }
        const entry={name};
        for(const key of Object.keys(schema)){
          if(key!=="name")entry[key]=periodNumber(at(key),["visitRate","dealRate","conversionRate","margin","rate"].includes(key));
        }
        // Compute from the two raw amounts, including for workbooks without cached formula values.
        entry.rate=entry.plan>0&&entry.net!=null?entry.net/entry.plan:null;
        rows.push(entry);
      }
      if(!rows.length)throw Error("未找到门店明细。");
      return {kind,file,rows,skipped};
    }
  }
  return null;
}
function periodMatch({ops,people}){
  const directory=new Map(people?.rows.map(r=>[r.name,r]));
  const reports=new Set(ops?.rows.map(r=>r.name));
  const stores=(ops?.rows||[]).map(r=>({...r,...directory.get(r.name),matched:directory.has(r.name)}));
  const roster=(people?.rows||[]).map(r=>({...r,matched:reports.has(r.name)}));
  return {stores,roster,onlyOps:stores.filter(r=>!r.matched),onlyPeople:roster.filter(r=>!r.matched)};
}
function periodTotals(rows){
  const sum=key=>rows.length&&rows.every(r=>Number.isFinite(r[key]))?rows.reduce((t,r)=>t+r[key],0):null;
  const net=sum("net"),plan=sum("plan");
  return {net,plan,rate:plan>0&&net!=null?net/plan:null,visits:sum("visits"),online:sum("online"),
    conversions:sum("conversions"),revenue:sum("revenue"),gross:sum("gross")};
}
function showPeriod(){
  const {pair,view,area}=session;
  const {ops,people}=pair,both=ops&&people;
  const {stores,roster,onlyOps,onlyPeople}=periodMatch(pair);
  const areas=[...new Set(roster.map(r=>r.area).filter(Boolean))];
  const filtered=rows=>area?rows.filter(r=>r.area===area):rows;
  const results=filtered(stores),directory=filtered(roster);
  const total=periodTotals(results);
  const amount=n=>n==null?"—":fmt(n)+" 万";
  const tile=(label,value)=>`<div><span>${label}</span><strong>${value}</strong></div>`;
  const tabs={};
  if(ops)Object.assign(tabs,{performance:"经营表现",traffic:"客流与成交",online:"线上转化"});
  if(people)tabs.people="店经理名单";
  if(both)tabs.missing="待核对 "+(onlyOps.length+onlyPeople.length);
  const metric=view==="people"?
    [["名单门店",directory.length+" 家"],["区域",new Set(directory.map(r=>r.area).filter(Boolean)).size+" 个"],["已填店经理",directory.filter(r=>r.manager).length+" 家"],["关联经营表",ops?directory.filter(r=>r.matched).length+" 家":"未选择"]]:
    view==="missing"?[["已匹配",stores.length-onlyOps.length+" 家"],["仅经营表",onlyOps.length+" 家"],["仅名单",onlyPeople.length+" 家"]]:
    view==="online"?[["线上成交量",fmt(total.online)],["转化量",fmt(total.conversions)],["转化额",amount(total.revenue)],["转化毛利",amount(total.gross)]]:
    [["净毛利",amount(total.net)],["净任务",amount(total.plan)],["净完成率",pct(total.rate)],["进店量",fmt(total.visits)]];
  const org=r=>[esc(r.name),esc(r.area||"—"),esc(r.manager||"—")];
  const label=r=>[esc(r.name),...(people?[esc(r.manager||(r.matched?"—":"待核对"))]:[])];
  const first=["门店",...(people?["店经理"]:[])];
  let heads,rows;
  if(view==="people"){
    heads=["序号","门店","区域","店经理",...(ops?["经营表"]:[])];
    rows=directory.map(r=>[esc(r.serial||"—"),...org(r),...(ops?[r.matched?badge("green","已匹配"):badge("amber","未匹配")]:[])]);
  }else if(view==="missing"){
    heads=["门店","区域","店经理","数据来源"];
    rows=[...onlyOps.map(r=>[...org(r),badge("amber","仅经营表")]),...onlyPeople.map(r=>[...org(r),badge("unknown","仅名单")])];
  }else if(view==="traffic"){
    heads=[...first,"进店任务","进店量","进店率","线下成交量","成交率","线上成交量"];
    rows=results.map(r=>[...label(r),fmt(r.visitPlan),fmt(r.visits),pct(r.visitRate),fmt(r.offline),pct(r.dealRate),fmt(r.online)]);
  }else if(view==="online"){
    heads=[...first,"线上成交量","转化量","转化率","转化额（万）","转化毛利（万）"];
    rows=results.map(r=>[...label(r),fmt(r.online),fmt(r.conversions),pct(r.conversionRate),fmt(r.revenue),fmt(r.gross)]);
  }else{
    heads=[...first,"净完成率 ↓","净毛利（万）","净任务（万）","毛利率","排名","排名1"];
    const max=results.reduce((v,r)=>Math.max(v,r.rate||0),1);
    const bar=r=>r.rate==null?"—":`<span class="period-meter"><i style="width:${100*Math.max(0,r.rate)/max}%"></i></span>${pct(r.rate)}`;
    rows=[...results].sort((a,b)=>(b.rate??-Infinity)-(a.rate??-Infinity)).map(r=>[...label(r),bar(r),fmt(r.net),fmt(r.plan),pct(r.margin),fmt(r.rank),fmt(r.rank2)]);
  }
  const summary=both?`按店名匹配 ${stores.length-onlyOps.length} 家 · 仅经营表 ${onlyOps.length} 家 · 仅名单 ${onlyPeople.length} 家`:
    ops?"经营表 "+stores.length+" 家 · 添加名单可查看区域和店经理":"名单 "+roster.length+" 家 · 添加经营表可查看经营表现";
  const note=view==="missing"?"仅按完整店名关联，未匹配门店不会自动合并。":view==="people"?"区域沿用原表分组。":
    "净完成率按净毛利合计 ÷ 净任务合计计算。其他比率和排名沿用原表。缺失值以 — 显示。";
  sheetWindow("经营数据预览",`<div class="period">
    <div class="period-meta"><b>${summary}</b><span>${[ops,people].filter(Boolean).map(r=>esc(r.file)).join(" · ")}${ops?.skipped?" · 已排除 "+ops.skipped+" 行汇总":""}</span></div>
    <div class="period-tiles">${metric.map(m=>tile(...m)).join("")}</div>
    <div class="period-controls"><div class="period-tabs">${Object.entries(tabs).map(([key,title])=>`<button type="button" aria-pressed="${view===key}" data-x="period-${key}">${title}</button>`).join("")}</div>
    ${areas.length&&view!=="missing"?`<select id="period-area" aria-label="区域筛选">${optionX("","全部区域",area)+areas.map(a=>optionX(a,a,area)).join("")}</select>`:""}</div>
    <p class="x-tip">共 ${rows.length} 家 · ${note}</p>
    ${rows.length?table(heads,rows):`<p class="notice">${view==="missing"?"两份表的门店均已匹配。":"该区域暂无匹配的经营数据。"}</p>`}
    </div>`,`<span class="period-privacy">仅本机预览 · 关闭后清除，不写入月报</span>
    ${both?"":'<input type="file" id="period-file" hidden accept=".xlsx">'+buttonX("period-add",ops?"添加店经理名单":"添加经营表",true)}
    ${buttonX("quick","重新选择")}${buttonX("close","关闭",!!both)}`);
}
