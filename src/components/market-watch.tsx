"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {Quote} from "@/lib/tse";
const n=(v:number)=>v>0?v.toLocaleString("fa-IR"):"—";
function normalize(s:string){return s.replace(/ك/g,"ک").replace(/[يى]/g,"ی").replace(/[‌ ]/g,"").toLowerCase()}
export function RefreshPortfolio(){
 const router=useRouter();
 useEffect(()=>{const id=setInterval(()=>{if(!document.hidden)router.refresh()},30000);return ()=>clearInterval(id)},[router]);
 return null;
}
export function useQuote(symbol:string){
 const [data,set]=useState<(Quote & {date:number;state:string})|null>(null);
 useEffect(()=>{
 set(null);if(!symbol)return;
 let active=true;
 const refresh=()=>fetch("/api/market?symbol="+encodeURIComponent(symbol)).then(r=>r.ok?r.json():null).then(x=>{if(active)set(x)}).catch(()=>{if(active)set(null)});
 const t=setTimeout(refresh,350),id=setInterval(refresh,15000);
 return ()=>{active=false;clearTimeout(t);clearInterval(id)};
 },[symbol]);
 return data;
}
export function MarketWatch({filtered}:{filtered:boolean}){
 const [title,setTitle]=useState("");
 const [rows,setRows]=useState<(Quote & {resistance?:number;rvol?:number;average?:number})[]>([]),[search,filter]=useState(""),[page,go]=useState(0),[status,show]=useState("در حال دریافت دیده‌بان…");
 useEffect(()=>{
 async function load(){
 try{const r=await fetch(filtered?"/api/market?filtered=1":"/api/market");const b=await r.json();if(!r.ok){show(b.error+" • نمایش قبلی ممکن است قدیمی باشد");return}setTitle(b.screenTitle??"");setRows(b.rows);show("دریافت "+new Date(b.received).toLocaleTimeString("fa-IR",{timeZone:"Asia/Tehran"}))}
 catch{show("دریافت ناموفق • داده‌های قبلی ممکن است قدیمی باشند")}}
 void load();const id=setInterval(()=>{if(!document.hidden)void load()},20000);return ()=>clearInterval(id);
 },[]);
 const list=rows.filter(q=>normalize(q.symbol+" "+q.name+" "+q.id).includes(normalize(search)));
 return <><div className="flex flex-wrap gap-5 mb-4"><Link className={!filtered?"font-bold text-primary":""} href="/market">همه نمادها</Link><Link className={filtered?"font-bold text-primary":""} href="/strategy">نمادهای فیلترشده</Link></div><section className="mb-4 rounded-xl border bg-card p-4 text-sm">
 <div className="flex flex-wrap items-center gap-3"><strong>{filtered?title||"استراتژی من":"دیده‌بان TSETMC"}</strong><input type="search" aria-label="جستجوی بازار" className="rounded-lg border p-2 grow" placeholder="جست‌وجوی نماد یا نام شرکت" value={search} onChange={e=>{filter(e.target.value);go(0)}}/><span className="text-xs text-muted-foreground">{status} • ریال</span></div>
 <div className="overflow-auto max-h-[68dvh] mt-3"><table className="w-full whitespace-nowrap text-start"><thead className="sticky top-0 bg-muted"><tr>{["نماد",...(filtered?["مقاومت","حجم نسبی","میانگین حجم"]:[]),"آخرین","تغییر","پایانی","خرید","فروش","کمترین","بیشترین","حجم","ساعت"].map(x=><th className="text-start p-2" key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.slice(page*50,page*50+50).map(q=><tr key={q.id} className="border-b hover:bg-muted"><td className="p-2"><Link className="text-primary font-bold" href={`/orders/new?symbol=${encodeURIComponent(q.symbol)}${filtered?"&strategy=1":""}`}>{q.symbol} · خرید</Link> <a className="ms-3 underline" target="_blank" rel="noreferrer" href={`https://www.tsetmc.com/instInfo/${q.id}`}>تحلیل ↗</a><div className="text-xs text-muted-foreground">{q.name}</div></td>{filtered&&<><td>{n(q.resistance??0)}</td><td dir="ltr">{q.rvol?.toFixed(2)}×</td><td>{n(Math.round(q.average??0))}</td></>}<td>{n(q.last)}</td><td dir="ltr" className={q.last>=q.yesterday?"text-profit":"text-loss"}>{q.last&&q.yesterday?((q.last/q.yesterday-1)*100).toFixed(2)+"%":"—"}</td>{[q.close,q.bid??0,q.ask??0,q.low,q.high,q.volume].map((v,i)=><td className="px-2" key={i}>{n(v)}</td>)}<td dir="ltr">{q.time?String(q.time).padStart(6,"0").match(/../g)?.join(":"):"—"}</td></tr>)}</tbody></table></div>
 <div className="mt-3 flex gap-4"><span className="grow">{list.length.toLocaleString("fa-IR")} نماد • مرتب بر اساس ارزش معاملات</span><button type="button" disabled={!page} onClick={()=>go(page-1)}>قبلی</button><span>{page+1}</span><button type="button" disabled={(page+1)*50>=list.length} onClick={()=>go(page+1)}>بعدی</button></div></section></>
}
