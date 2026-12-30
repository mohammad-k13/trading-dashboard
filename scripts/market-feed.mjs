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
let levels, expires=0;
async function updateLevels(){
 if(Date.now()<expires)return;
 expires=Date.now()+60000;
 try{
 const response=await fetch("https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyAllInst",{signal:AbortSignal.timeout(35000)});
 const records=(await response.json()).closingPriceDailyAllInst;
 const groups=new Map();
 for(const row of records){
 if(!groups.has(row.i))groups.set(row.i,[]);
 groups.get(row.i).push(row);
 }
 const next=new Map();
 const period=Number(process.env.TSE_PERIOD);
 for(const [id,rows] of groups){
 if(rows.length<period+1)continue;
 const window=rows.sort((a,b)=>b.d-a.d).slice(1,period+1);
 const resistance=Math.max(...window.map(r=>r.x));
 const average=window.reduce((s,r)=>s+r.q,0)/period;
 if(resistance>0&&average>0)next.set(id,{resistance,average});
 }
 if(next.size){levels=next;expires=Date.now()+300000}
 }catch{console.warn("History unavailable")}
}
void updateLevels();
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
  void updateLevels();
  if(levels&&Date.now()<expires&&process.env.TSE_RVOL){
    payload.screen=payload.marketwatch.flatMap(x=>{
      const level=levels.get(x.insCode);
      if(!level||x.pcl<=level.resistance||x.qtj/level.average<Number(process.env.TSE_RVOL))return [];
      return [{id:x.insCode,...level,rvol:x.qtj/level.average}];
    });
    payload.screenTitle=process.env.TSE_SCREEN_TITLE;
  }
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
