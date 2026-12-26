import {feeRial,rialToToman} from "./money";

type Execution={ts:Date;symbol:string;qty:number;price:number;fee:number;side:"buy"|"sell"};

/** Revalue the remaining shares at each actual execution. No draft or quote is an execution. */
export function portfolioHistory(startToman:number,sellPpm:number,events:Execution[]){
  let cash=startToman*10;
  const positions=new Map<string,{qty:number;price:number}>();
  const points=events[0]?[{ts:events[0].ts,equity:startToman}]:[];
  for(const e of events){
    const delta=e.side==="buy"?e.qty:-e.qty;
    cash-=delta*e.price+e.fee*10;
    positions.set(e.symbol,{qty:(positions.get(e.symbol)?.qty??0)+delta,price:e.price});
    let equity=cash;
    for(const {qty,price} of positions.values()){
      equity+=qty*price-feeRial(qty*price,sellPpm);
    }
    points.push({ts:e.ts,equity:rialToToman(equity)});
  }
  return points;
}
