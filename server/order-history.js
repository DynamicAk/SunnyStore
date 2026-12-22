import {requireThat} from './store.js';

const active = new Set(['pending','revision','accepted','preparing','ready','out_for_delivery']);
const statuses = ['','completed','rejected','cancelled'];
const types = ['','pickup','delivery'];
const periods = ['','today','yesterday','last7','last30','custom'];
const dayMs=86400000, istOffset=19800000;
const pageSize=20, scanSize=100, maxBatches=3;
const normalName=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-IN');
const digits=value=>String(value??'').replace(/\D/g,'');
const keyPattern=/^[a-zA-Z0-9_-]{1,128}$/;

function dateStart(value) {
  requireThat(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value),'Enter a valid date range');
  const time=Date.parse(value+'T00:00:00+05:30');
  requireThat(Number.isFinite(time) && new Date(time+istOffset).toISOString().slice(0,10)===value,'Enter a valid date range');
  return time;
}

export function historyFilters(input={}, now=Date.now()) {
  requireThat(input && typeof input==='object' && !Array.isArray(input),'Invalid history filters');
  const status=input.status??'',type=input.type??'',period=input.period??'';
  requireThat(statuses.includes(status)&&types.includes(type)&&periods.includes(period),'Invalid history filters');
  const name=input.name??'',phone=input.phone??'';
  requireThat(typeof name==='string'&&name.length<=80,'Invalid customer name filter');
  requireThat(typeof phone==='string'&&phone.length<=24&&/^[0-9+()\s-]*$/.test(phone),'Invalid mobile number filter');
  const today=Math.floor((now+istOffset)/dayMs)*dayMs-istOffset;
  let from=0,to=Number.MAX_SAFE_INTEGER;
  if(period==='today'){from=today;to=today+dayMs;}
  else if(period==='yesterday'){from=today-dayMs;to=today;}
  else if(period==='last7'||period==='last30'){from=today-((period==='last7'?7:30)-1)*dayMs;to=today+dayMs;}
  else if(period==='custom'){
    from=dateStart(input.from);to=dateStart(input.to)+dayMs;
    requireThat(from<to && from>=0,'Invalid date range');
  }
  return {status,type,period,name:normalName(name),phone:digits(phone),from,to};
}

export function historyCursor(value) {
  if(value==null||value==='')return null;
  requireThat(typeof value==='string','Invalid history cursor');
  const parts=value.split(':'), time=Number(parts[0]),key=parts[1];
  requireThat(parts.length===2&&/^\d+$/.test(parts[0])&&Number.isSafeInteger(time)&&time>=0&&keyPattern.test(key),'Invalid history cursor');
  return {time,key};
}

export function matchesHistory(order,filters) {
  return Boolean(order && Number.isSafeInteger(order.createdAt) &&
    order.createdAt>=filters.from && order.createdAt<filters.to && !active.has(order.status) &&
    (!filters.status||order.status===filters.status) &&
    (!filters.type||order.fulfilment===filters.type) &&
    (!filters.name||normalName(order.name).includes(filters.name)) &&
    (!filters.phone||digits(order.phone).includes(filters.phone)));
}

// The loader returns descending (createdAt, key) rows within the supplied range,
// with one extra record for continuation. Stop at the last scanned key, not the
// last match, so sparse filters never skip or repeat a page of history.
export async function readOrderHistory(loadBatch,input={},now=Date.now()) {
  const filters=historyFilters(input,now);
  let cursor=historyCursor(input.cursor);
  if(cursor&&cursor.time<filters.from)return {rows:[],next:null};
  const rows=[];
  const size=filters.status||filters.type||filters.name||filters.phone?scanSize:pageSize+10;
  for(let batchNumber=0;batchNumber<maxBatches;batchNumber++){
    const batch=await loadBatch(filters,cursor,size+1);
    const count=Math.min(size,batch.length);
    for(let i=0;i<count;i++){
      const {key,value}=batch[i];
      cursor={time:value.createdAt,key};
      if(matchesHistory(value,filters))rows.push(value);
      if(rows.length===pageSize)return {rows,next:i+1<batch.length?cursor.time+':'+cursor.key:null};
    }
    if(batch.length<=size)return {rows,next:null};
  }
  return {rows,next:cursor.time+':'+cursor.key};
}

// Shared in-memory adapter for isolated demo/preview and tests.
export function demoOrderHistory(orders,input,now) {
  return readOrderHistory(async (filters,cursor,limit)=>
    Object.entries(orders||{}).map(([key,value])=>({key,value})).filter(({key,value})=>
      Number.isSafeInteger(value.createdAt)&&value.createdAt>=filters.from&&value.createdAt<filters.to&&
      (!cursor||value.createdAt<cursor.time||(value.createdAt===cursor.time&&key<cursor.key)))
      .sort((a,b)=>b.value.createdAt-a.value.createdAt||(a.key<b.key?1:a.key>b.key?-1:0)).slice(0,limit),input,now);
}
