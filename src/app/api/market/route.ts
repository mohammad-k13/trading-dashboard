import {board,quote} from "@/lib/tse";
import {uid} from "@/lib/member";
export async function GET(req:Request){
 await uid();
 const symbol=new URL(req.url).searchParams.get("symbol");
 try{return Response.json(symbol?await quote(symbol):await board(),{headers:{"Cache-Control":"private, no-store"}})}
 catch{return Response.json({error:"قیمت در دسترس نیست"},{status:503})}
}
