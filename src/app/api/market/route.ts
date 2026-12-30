import {board,quote} from "@/lib/tse";
import {uid} from "@/lib/member";
export async function GET(req:Request){
 const owner=await uid();
 const params=new URL(req.url).searchParams;
 const symbol=params.get("symbol");
 const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
 try{
 if(symbol)return json(await quote(symbol));
 const {screen,screenTitle,rows,received}=await board();
 if(!params.has("filtered"))return json({rows,received});
 if(owner!==1)return json({error:"برای این حساب فیلتری ثبت نشده است."},403);
 if(!screen)return json({error:"تاریخچه فیلتر هنوز آماده نیست."},503);
 const hits=new Map(screen.map(x=>[x.id,x]));
 return json({received,screenTitle,rows:rows.filter(q=>hits.has(q.id)).map(q=>({...q,...hits.get(q.id)}))});
 }catch{return json({error:"دریافت قیمت ناموفق بود."},503)}
}
