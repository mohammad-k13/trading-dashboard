import {board} from "@/lib/tse";
export async function GET(){
 try{const b=await board();return Response.json({source:"TSETMC",count:b.rows.length,received:b.received})}
 catch(e){return Response.json({source:"TSETMC",error:e instanceof Error?e.name:"offline"},{status:503})}
}
