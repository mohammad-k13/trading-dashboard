import { z } from "zod";

const base="https://cdn.tsetmc.com/api/ClosingPrice/";
const query="GetMarketWatch?market=0&industrialGroup=&"+Array.from({length:8},(_,i)=>"paperTypes%5B"+i+"%5D="+(i+1)).join("&")+"&showTraded=false&withBestLimits=true&hEven=0&RefID=0";
async function get(path:string){
 const response=await fetch(base+path,{cache:"no-store",signal:AbortSignal.timeout(9000)});
 if(!response.ok) throw Error("TSETMC "+response.status);
 return response.json();
}
export function norm(s:string){return s.replace(/ك/g,"ک").replace(/[يى]/g,"ی").replace(/[\s\u200c]/g,"").toLowerCase()}
const row=z.object({insCode:z.string().regex(/^\d+$/),lva:z.string(),lvc:z.string().nullish(),pdv:z.number(),pcl:z.number(),py:z.number(),pf:z.number(),pmn:z.number(),pmx:z.number(),qtj:z.number(),ztt:z.number(),qtc:z.number(),hEven:z.number(),flow:z.number(),yVal:z.number(),pmd:z.number().nullish(),pmo:z.number().nullish()});
export function parseBoard(raw:unknown[]){
 const rows=raw.flatMap(item=>{
 const r=row.safeParse(item);if(!r.success)return [];
 const x=r.data;
 return [{id:x.insCode,symbol:x.lva.trim(),name:x.lvc??"",last:x.pdv,close:x.pcl,yesterday:x.py,first:x.pf,low:x.pmn,high:x.pmx,volume:x.qtj,count:x.ztt,value:x.qtc,time:x.hEven,flow:x.flow,type:x.yVal,bid:x.pmd,ask:x.pmo}];
 });
 if(!rows.length||rows.length<raw.length*.95)throw Error("Invalid market data");
 return rows.sort((a,b)=>b.value-a.value);
}
export type Quote=ReturnType<typeof parseBoard>[number];
let pending:Promise<{rows:Quote[],received:string}>|undefined;
let until=0;
export function board(){
 if(!pending||Date.now()>until){
 until=Date.now()+15000;
 pending=get(query).then(j=>({rows:parseBoard(j.marketwatch),received:new Date().toISOString()})).catch(e=>{pending=undefined;throw e});
 }
 return pending;
}
export function find(rows:Quote[],symbol:string){
 const matches=rows.filter(q=>norm(q.symbol)===norm(symbol));
 return matches.length===1?matches[0]:undefined;
}
export async function quote(symbol:string){
 const item=find((await board()).rows,symbol);
 if(!item)throw Error("unknown");
 const d=(await get("GetClosingPriceInfo/"+item.id)).closingPriceInfo;
 if(!Number.isFinite(d?.pDrCotVal)||!d.dEven)throw Error("no price");
 return {...item,last:d.pDrCotVal as number,close:d.pClosing,first:d.priceFirst,low:d.priceMin,high:d.priceMax,yesterday:d.priceYesterday,volume:d.qTotTran5J,count:d.zTotTran,time:d.hEven,date:d.dEven,state:d.instrumentState?.cEtavalTitle,allowed:d.instrumentState?.cEtaval?.trim()==="A",received:new Date().toISOString()};
}
export async function verifyPrice(symbol:string,price:number){
 try{
 const q=await quote(symbol);
 const today=new Date(Date.now()+12600000).toISOString().slice(0,10).replaceAll("-","");
 if(q.symbol!==symbol)return "نماد را دقیقاً از جدول انتخاب کن.";
 if(!q.allowed||!q.count||String(q.date)!==today||q.last<=0)return "نماد مجاز نیست یا معامله‌ای برای امروز ثبت نشده است.";
 if(q.last!==price)return "آخرین قیمت تغییر کرد. قیمت تازه را بررسی و دوباره تأیید کن.";
 return null;
 }catch{return "قیمت نماد از TSETMC تأیید نشد. دوباره تلاش کن."}
}
export async function history(symbol:string){
 const item=find((await board()).rows,symbol);
 if(!item)throw Error("unknown");
 const data=await get("GetClosingPriceDailyList/"+item.id+"/60");
 return {symbol:item.symbol,id:item.id,daily:data.closingPriceDaily};
}
