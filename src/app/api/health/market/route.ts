import {board,quote} from "@/lib/tse";
export async function GET(req:Request){
 try{const b=await board();const test=new URL(req.url).searchParams.has("sample")?await quote("فولاد"):undefined;return Response.json({source:"TSETMC",count:b.rows.length,received:b.received,test})}
 catch(e){return Response.json({source:"TSETMC",error:e instanceof Error?e.name:"offline"},{status:503})}
}
