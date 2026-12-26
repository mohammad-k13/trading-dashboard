import {expect,it} from "vitest";
import {portfolioHistory} from "../../src/lib/portfolio";
import {evaluateOrder} from "../../src/lib/risk";
import {DEFAULT_FEES} from "../../src/lib/money";
const buy={ts:new Date(),symbol:"A",qty:10,price:100,fee:1,side:"buy" as const};
it("does not invent history before a fill",()=>expect(portfolioHistory(1000,0,[])).toEqual([]));
it("revalues only the traded symbol and credits partial and final exits",()=>{
 const points=portfolioHistory(1000,0,[buy,{...buy,symbol:"B"},{...buy,side:"sell",qty:4,price:120},{...buy,side:"sell",qty:6,price:110}]);
 expect(points.map(p=>p.equity)).toEqual([1000,999,998,1017,1010]);
});
const ctx={fees:DEFAULT_FEES,marketOpen:true,maxLossPerTradeToman:5000,maxDailyLossToman:5000,maxPositionPct:20,accountValueToman:100000,todayPnlToman:0,openQty:0};
const order={side:"buy" as const,qty:100,priceRial:1000,stopRial:900};
it("includes fees in the cash limit",()=>expect(evaluateOrder(order,{...ctx,cashRial:100000}).verdict).toBe("BLOCK"));
it("includes existing lots in the symbol limit",()=>expect(evaluateOrder(order,{...ctx,openQty:110}).verdict).toBe("BLOCK"));
