import {expect,it} from "vitest";
import {find,parseBoard} from "../../src/lib/tse";
const sample={insCode:"46348559193224090",lva:"كالا",pdv:200,pcl:190,py:180,pf:182,pmn:180,pmx:210,qtj:1,ztt:1,qtc:200,hEven:103000,flow:1,yVal:300};
it("preserves TSETMC ids, distinguishes last from close and normalizes search",()=>{
 const rows=parseBoard([sample]);
 expect(find(rows,"کالا")).toMatchObject({last:200,close:190,id:sample.insCode});
 expect(find([...rows,...rows],"کالا")).toBeUndefined();
});
it("rejects a broken feed",()=>expect(()=>parseBoard([{}])).toThrow());
