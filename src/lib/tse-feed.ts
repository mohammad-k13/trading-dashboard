import {sql} from "@/lib/db";
export async function feed(path:string){
 const age=path==="board"?35:path.startsWith("history/")?3600:18;
 const rows=await sql`select payload,received from tse_feed where path=${path} and received>now()-make_interval(secs=>${age})`;
 if(rows[0])return rows[0];
 await sql`insert into tse_feed(path) values(${path}) on conflict(path) do update set requested=now() where tse_feed.requested<now()-interval '4 seconds'`;
 for(let i=0;i<12;i++){
  await new Promise(r=>setTimeout(r,850));
  const [r]=await sql`select payload,received from tse_feed where path=${path} and received>now()-make_interval(secs=>${age})`;
  if(r)return r;
 }
 throw Error("Market feed offline");
}
