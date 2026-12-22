import {describe,it,expect} from 'vitest';
import {historyFilters,historyCursor,demoOrderHistory} from '../../server/order-history.js';

const now=Date.parse('2026-12-22T06:00:00Z');
const today=Date.parse('2026-12-21T18:30:00Z');
const day=86400000;
const order=(id,createdAt=now,extra={})=>({id,createdAt,status:'completed',fulfilment:'pickup',name:'Test Customer',phone:'+91 99999 12345',...extra});
describe('owner order history',()=>{
  it('uses inclusive IST calendar days and exclusive next-day bounds',()=>{
    for(const [period,from,to] of [['today',today,today+day],['yesterday',today-day,today],['last7',today-6*day,today+day],['last30',today-29*day,today+day]])
      expect(historyFilters({period},now)).toMatchObject({from,to});
    expect(historyFilters({period:'custom',from:'2026-12-20',to:'2026-12-22'},now)).toMatchObject({from:today-2*day,to:today+day});
    expect(historyFilters({period:'today'},today-1).from).toBe(today-day);
  });
  it('rejects invalid dates, enum values, cursors and malformed filters',()=>{
    for(const input of [{period:'custom',from:'2026-02-31',to:'2026-03-02'},{period:'custom',from:'2026-12-22',to:'2026-12-21'},{status:'pending'},{type:'other'},{period:'week'},{name:42},{phone:'abc'}])
      expect(()=>historyFilters(input,now)).toThrow();
    for(const cursor of ['foo','1:','1:a:b','-1:abc','0:a/b'])expect(()=>historyCursor(cursor)).toThrow();
    expect(historyCursor('42:abc')).toEqual({time:42,key:'abc'});
  });
  it('combines filters and excludes active orders, even when newer',async()=>{
    const orders={match:order('match',today),pending:order('pending',now,{status:'pending'}),
      rejected:order('rejected',now,{status:'rejected'}),delivery:order('delivery',now,{fulfilment:'delivery'}),
      old:order('old',today-1),next:order('next',today+day),
      deleted:order('deleted',now,{name:null,phone:null}),other:order('other',now,{phone:'0000000000'})};
    const result=await demoOrderHistory(orders,{status:'completed',period:'today',type:'pickup',name:'  TEST   customer ',phone:'12345'},now);
    expect(result.rows.map(o=>o.id)).toEqual(['match']);
    expect(result.next).toBeNull();
    expect((await demoOrderHistory(orders,{},now)).rows.map(o=>o.id)).not.toContain('pending');
  });
  it('does not repeat or skip orders with equal timestamps',async()=>{
    const orders=Object.fromEntries(Array.from({length:45},(_,i)=>{const id='order'+String(i).padStart(2,'0');return [id,order(id)]}));
    const seen=[];let cursor;
    do{const result=await demoOrderHistory(orders,{status:'completed',cursor},now);seen.push(...result.rows.map(o=>o.id));cursor=result.next;}while(cursor);
    expect(seen).toEqual(Object.keys(orders).reverse());
  });
  it('continues through bounded sparse batches to find older results',async()=>{
    const orders=Object.fromEntries(Array.from({length:305},(_,i)=>['recent'+i,order('recent'+i,now-i,{name:'Other'})]));
    orders.old=order('old',now-1000);
    const first=await demoOrderHistory(orders,{name:'test'},now);
    expect(first.rows).toEqual([]);
    expect(first.next).toBeTruthy();
    const second=await demoOrderHistory(orders,{name:'test',cursor:first.next},now);
    expect(second.rows.map(o=>o.id)).toEqual(['old']);
    expect(second.next).toBeNull();
  });
});
