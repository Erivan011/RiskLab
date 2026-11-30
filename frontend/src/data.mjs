import {shapleyPurchases,supplierPerformance,agePayables,filterPurchases} from '../../web/purchase-engine.mjs';

const brl2=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});

export function brl(value){
 const n=Object.is(value,-0)||Math.abs(Number(value))<0.005?0:Number(value);
 return `R$ ${brl2.format(n)}`;
}

export function signedBrl(value){
 const n=Object.is(value,-0)||Math.abs(Number(value))<0.005?0:Number(value);
 const sign=n<0?'-':'+';
 return `${sign}R$ ${brl2.format(Math.abs(n))}`;
}

export const cutoff=(month,asOf)=>month===10?asOf:`2026-${String(month).padStart(2,'0')}-${new Date(Date.UTC(2026,month,0)).getUTCDate()}`;

export function selectRows(data,month,filter={}){
 return filterPurchases(data.rows,{...filter,until:cutoff(month,data.asOf)});
}

export function slice(data,month,filter={}){
 const asOf=cutoff(month,data.asOf),rows=selectRows(data,month,filter),s=shapleyPurchases(rows),sup=supplierPerformance(rows,asOf),aging=agePayables(rows,asOf);
 const delivered=sup.reduce((a,x)=>a+x.delivered,0),onTime=sup.reduce((a,x)=>a+x.onTime,0);
 const byCategory=new Map();
 for(const r of rows){
  const list=byCategory.get(r.category);
  if(list)list.push(r);else byCategory.set(r.category,[r]);
 }
 const categories=[...byCategory.entries()].map(([category,items])=>{
  const budgetBrl=items.reduce((a,r)=>a+r.budgetBrl,0);
  const actualBrl=items.reduce((a,r)=>a+r.actualBrl,0);
  const varianceBrl=actualBrl-budgetBrl;
  const cs=shapleyPurchases(items);
  return {
   category,
   orders:items.length,
   budgetBrl,
   actualBrl,
   varianceBrl,
   variancePct:budgetBrl?(varianceBrl/budgetBrl)*100:0,
   fxEffectBrl:cs.effects.fx,
   share:s.actual?actualBrl/s.actual:0
  };
 }).sort((a,b)=>b.actualBrl-a.actualBrl);
 return {
  monthIdx:month,
  label:new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(asOf+'T12:00Z')),
  cumOrders:rows.length,
  deliveredCount:delivered,
  onTimeCount:onTime,
  cumBudget:s.budget,
  cumBilled:s.actual,
  cumVariance:s.delta,
  fxEffect:s.effects.fx,
  volEffect:s.effects.volume,
  priceEffect:s.effects.price,
  mixEffect:s.effects.mix+s.rounding,
  roundingBrl:s.rounding,
  pureMixEffect:s.effects.mix,
  onTimePct:delivered?100*onTime/delivered:0,
  overdueBrl:aging.slice(1).reduce((a,b)=>a+b.value,0),
  agePayables:aging,
  categories,
  ptaxUsd:0,
  residual:s.residual
 };
}

export function suppliers(data,month,filter={}){
 const rows=selectRows(data,month,filter),asOf=cutoff(month,data.asOf);
 return supplierPerformance(rows,asOf).map((s)=>{
  const r=rows.filter(x=>x.supplier===s.supplier),d=shapleyPurchases(r);
  return {
   id:s.supplier,
   name:s.supplier,
   country:r[0]?.country??'Não informado',
   currency:[...new Set(r.map(x=>x.currency))].join('/'),
   category:[...new Set(r.map(x=>x.category))].join('/'),
   delivered:s.delivered,
   totalOrders:s.orders,
   onTimePct:100*(s.onTimeRate??0),
   wilsonLower:100*(s.interval[0]??0),
   wilsonUpper:100*(s.interval[1]??0),
   avgDelayDays:s.meanDelay??0,
   overduePending:s.overdue,
   exposedBrl:s.overdueValue,
   billedBrl:s.spend,
   budgetBrl:d.budget,
   fxDriftBrl:d.effects.fx,
   sparkline:Array.from({length:Math.min(6,month)},(_,j)=>{
    const m=month-Math.min(6,month)+j+1;
    const p=supplierPerformance(selectRows(data,m,{...filter,supplier:s.supplier}),cutoff(m,data.asOf))[0];
    return 100*(p?.onTimeRate??0);
   })
  };
 });
}

export function orders(data,month,filter={}){
 const asOf=cutoff(month,data.asOf);
 return selectRows(data,month,filter).map(r=>{
  const s=shapleyPurchases([r]);
  const delivered=Boolean(r.deliveryDate&&r.deliveryDate<=asOf);
  const paid=Boolean(r.paidDate&&r.paidDate<=asOf);
  return {
   poId:r.id,
   sku:r.sku,
   supplier:r.supplier,
   country:r.country,
   category:r.category,
   currency:r.currency,
   orderDate:r.orderDate,
   promisedDate:r.promisedDate,
   deliveryDate:delivered?r.deliveryDate:null,
   dueDate:r.dueDate,
   paidDate:paid?r.paidDate:null,
   budgetQty:r.budgetQty,
   actualQty:r.actualQty,
   budgetPrice:r.budgetPrice,
   actualPrice:r.actualPrice,
   ptaxOrderDate:r.budgetFx,
   ptaxInvoiceDate:r.actualFx,
   budgetBrl:r.budgetBrl,
   billedBrl:r.actualBrl,
   shapleyFxBrl:s.effects.fx,
   shapleyVolBrl:s.effects.volume,
   shapleyPriceBrl:s.effects.price,
   shapleyMixBrl:s.effects.mix,
   rounding:s.rounding,
   delayDays:Math.max(0,Math.round((Date.parse(delivered?r.deliveryDate:asOf)-Date.parse(r.promisedDate))/86400000)),
   status:delivered?(r.deliveryDate<=r.promisedDate?'DELIVERED_ON_TIME':'DELIVERED_LATE'):(r.promisedDate<asOf?'OVERDUE_PENDING':'PENDING'),
   sha256:data.run.sha256
  };
 });
}

export function ordersToCsv(orderRows){
 const columns=[
  'poId','sku','supplier','country','category','currency',
  'orderDate','promisedDate','deliveryDate','dueDate','paidDate','status','delayDays',
  'budgetQty','actualQty','budgetPrice','actualPrice','ptaxOrderDate','ptaxInvoiceDate',
  'budgetBrl','billedBrl','shapleyFxBrl','shapleyPriceBrl','shapleyVolBrl','shapleyMixBrl','rounding'
 ];
 const cell=(value)=>{
  let s=String(value??'');
  if(/^\s*[=+@]/.test(s)||/^[\t\r\n]/.test(s)||(/^\s*-/.test(s)&&!Number.isFinite(Number(s))))s="'"+s;
  return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
 };
 return '\uFEFF'+[columns.join(','),...orderRows.map(r=>columns.map(c=>cell(r[c])).join(','))].join('\r\n');
}

export function costBridge({budget,fx,volume,price,mix}){
 let current=budget;
 const result=[{etapa:'Orçamento',BaseInvisivel:0,Delta:budget,signed:budget,Tipo:'TOTAL'}];
 for(const [etapa,change,Tipo] of [['Câmbio',fx,'SAND'],['Volume',volume,'SLATE'],['Preço',price,'SAND'],['Composição',mix,'MUTED']]){
  const next=current+change;
  result.push({etapa,BaseInvisivel:Math.min(current,next),Delta:Math.abs(change),signed:change,Tipo});
  current=next;
 }
 result.push({etapa:'Realizado',BaseInvisivel:0,Delta:current,signed:current,Tipo:'TOTAL'});
 return result;
}
