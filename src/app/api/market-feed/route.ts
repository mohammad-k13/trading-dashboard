import {sql} from "@/lib/db";
import {safeEqual} from "@/lib/password";
export async function POST(req:Request){
 const key=process.env.TSE_FEED_KEY;
 if(!key||!safeEqual(req.headers.get("authorization")??"","Bearer "+key))return new Response(null,{status:403});
 const {path,payload,received}=await req.json();
 if(path){
  if(!/^(board|(quote|history)\/\d{1,22})$/.test(path)||!payload||!(Math.abs(Date.now()-Number(received))<30000))return new Response(null,{status:400});
  await sql`update tse_feed set payload=${JSON.stringify(payload)}::text::jsonb,received=${new Date(received).toISOString()}::timestamptz where path=${path} and (received is null or received<${new Date(received).toISOString()}::timestamptz)`;
 }
 const jobs=await sql`select path from tse_feed where requested>now()-interval '40 seconds' and (received is null or received<requested) order by requested desc limit 20`;
 return Response.json(jobs.map(x=>x.path));
}
