import { describe,it,expect,vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { activeDevices, registerDevice, managePush, notifyNewOrder, isNewOrder } from '../../server/owner-push.js';

const now = Date.now(), id = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const token = 'syntheticRegistrationTokenOne', second = 'syntheticRegistrationTokenTwo';
const identity = { uid:'ownerA' };
const fakeRef = initial => {
  let state = initial;
  const snap = () => ({val:()=>structuredClone(state)});
  return { get:async()=>snap(), transaction:async apply=>{
    state = apply(structuredClone(state)); return {committed:true,snapshot:snap()};
  } };
};
const registration = (deviceId=id,t=token,uid=identity.uid) => ({uid,deviceId,token:t,now});
const fakeMessaging=()=>({sendEachForMulticast:vi.fn(async ({tokens})=>({
  successCount:tokens.length,responses:tokens.map(()=>({success:true}))
}))});

describe('owner push registry',()=>{
  it('only triggers on the committed new order, not an idempotent replay or other edit',()=>{
    expect(isNewOrder('place',{id},id)).toBe(true);
    expect(isNewOrder('place',{id},other)).toBe(false);
    expect(isNewOrder('accept',{id},id)).toBe(false);
  });
  it('rotates tokens and deduplicates the same token across devices',()=>{
    const a=registerDevice({},registration());
    const b=registerDevice(a,registration(id,second));
    expect(b[id].token).toBe(second);
    const c=registerDevice(b,registration(other,second));
    expect(Object.keys(c)).toEqual([other]);
    expect(()=>registerDevice({},registration(id,'bad'))).toThrow('Invalid notification');
    expect(activeDevices(c,now+91*86400000)).toEqual({});
  });
  it('rejects all push requests by non-owner accounts and never returns tokens',async()=>{
    const ref=fakeRef({}), messaging=fakeMessaging();
    for(const action of ['pushRegister','pushRefresh','pushStatus','pushRemove','pushRevokeOthers','pushTest'])
      await expect(managePush(ref,messaging,identity,'customer',action,{deviceId:id,token},now)).rejects.toMatchObject({status:403});
    const result=await managePush(ref,messaging,identity,'owner','pushRegister',{deviceId:id,token},now);
    expect(result).toEqual({devices:[{id,updatedAt:now}]});
    expect(JSON.stringify(result)).not.toContain(token);
  });
  it('targets only authorized owners, uses generic payload, and removes invalid tokens',async()=>{
    const ref=fakeRef(registerDevice(registerDevice({},registration()),registration(other,second,'formerOwner')));
    const messaging=fakeMessaging();
    messaging.sendEachForMulticast.mockResolvedValueOnce({successCount:0,responses:[{error:{code:'messaging/registration-token-not-registered'}}]});
    await notifyNewOrder(ref,messaging,async uid=>uid==='ownerA'?'owner':'guest',id,now);
    expect(messaging.sendEachForMulticast).toHaveBeenCalledWith({
      tokens:[token],data:{kind:'sunny-order',eventId:id},webpush:{headers:{TTL:'300',Urgency:'high'}}
    });
    expect((await ref.get()).val()[id]).toBeUndefined();
    expect((await ref.get()).val()[other]).toBeDefined();
  });
  it('revoke actions only affect the authenticated owner, and tests are rate limited',async()=>{
    const ref=fakeRef(registerDevice(registerDevice({},registration()),registration(other,second,'ownerB')));
    const messaging=fakeMessaging();
    await managePush(ref,messaging,identity,'owner','pushTest',{deviceId:id},now);
    await expect(managePush(ref,messaging,identity,'owner','pushTest',{deviceId:id},now+1000)).rejects.toMatchObject({status:429});
    await managePush(ref,messaging,identity,'owner','pushRemove',{deviceId:other},now);
    expect((await ref.get()).val()[other]).toBeDefined();
    await managePush(ref,messaging,identity,'owner','pushRemove',{deviceId:id},now);
    expect((await ref.get()).val()[id]).toBeUndefined();
    await expect(managePush(ref,messaging,identity,'owner','pushRefresh',{deviceId:id,token},now)).rejects.toMatchObject({status:409});
  });
});
describe('owner service worker push',()=>{
  it('displays only fixed notification text and opens the owner orders page',async()=>{
    const handlers={};
    const showNotification=vi.fn(async()=>{}), openWindow=vi.fn(async()=>{});
    const self={addEventListener:(name,handler)=>{handlers[name]=handler;},
      registration:{showNotification},location:{origin:'https://example.test'},clients:{matchAll:async()=>[],openWindow}};
    vm.runInNewContext(readFileSync(new URL('../../public/static/owner/sw.js',import.meta.url),'utf8'),{self,URL});
    let done;
    handlers.push({data:{json:()=>({data:{kind:'sunny-order',eventId:id,name:'private'}})},waitUntil:p=>{done=p;}});
    await done;
    expect(showNotification).toHaveBeenCalledWith('Sunny Store',expect.objectContaining({body:'New order received. Open Sunny Store to view it.',tag:'sunny-order-'+id}));
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain('private');
    const close=vi.fn();
    handlers.notificationclick({notification:{data:{openOrders:true},close},waitUntil:p=>{done=p;}});
    await done;
    expect(close).toHaveBeenCalled();expect(openWindow).toHaveBeenCalledWith('https://example.test/owner/?orders=1');
  });
});
