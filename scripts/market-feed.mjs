// Run from a network with access to TSETMC. Only fixed public market endpoints are requested.
import {setTimeout as pause} from "node:timers/promises";
const endpoint="https://trading-dashboard-virid-one.vercel.app/api/market-feed";
if(!process.env.TSE_FEED_KEY)throw Error("Missing TSE_FEED_KEY");
const query="GetMarketWatch?market=0&industrialGroup=&"+Array.from({length:8},(_,i)=>"paperTypes%5B"+i+"%5D="+(i+1)).join("&")+"&showTraded=false&withBestLimits=true&hEven=0&RefID=0";
let offset=0;
async function post(body){
 const r=await fetch(endpoint,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+process.env.TSE_FEED_KEY},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("relay "+r.status);
 const serverTime=Date.parse(r.headers.get("date")??"");
 if(Number.isFinite(serverTime))offset=serverTime-Date.now();
 return r.json();
}
async function send(path){
 if(!/^(board|(quote|history)\/\d{1,22})$/.test(path))return;
 const [kind,id]=path.split("/");
 const url=kind==="board"?query:kind==="history"?"GetClosingPriceDailyList/"+id+"/60":"GetClosingPriceInfo/"+id;
 for(let i=0;i<3;i++){
 try{
 const r=await fetch("https://cdn.tsetmc.com/api/ClosingPrice/"+url,{signal:AbortSignal.timeout(5500),redirect:"error"});
 if(!r.ok)throw Error("source "+r.status);
 const payload=await r.json();
 if(kind==="board"){
  if(!payload.marketwatch?.length)throw Error("empty");
  for(const x of payload.marketwatch)for(const k of Object.keys(x))if(!["insCode","lva","lvc","pdv","pcl","py","pf","pmn","pmx","qtj","ztt","qtc","hEven","flow","yVal","pmd","pmo"].includes(k))delete x[k];
 }
 await post({path,payload,received:Date.now()+offset});
 return;
 }catch(e){if(i===2)console.warn(e.message);await pause(300)}
 }
}
const busy=new Set();
for(;;){
 try{
 const jobs=await post({});
 for(const path of jobs)if(!busy.has(path)&&busy.size<6){
 busy.add(path);void send(path).finally(()=>busy.delete(path));
 }
 }catch(e){console.warn(e.message);await pause(4000)}
 await pause(3400);
}
