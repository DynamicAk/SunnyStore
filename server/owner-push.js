import { createHash } from 'node:crypto';
import { requireThat } from './store.js';

const MAX_DEVICES = 20;
const MAX_AGE = 90 * 86400000;
const idPattern = /^[a-f0-9-]{36}$/i;
const tokenPattern = /^[A-Za-z0-9_.:\-]{20,2048}$/;
export const isNewOrder = (action, result, requestId) => action === 'place' && result?.id === requestId;
export const pushActions = new Set(['pushStatus', 'pushRegister', 'pushRefresh', 'pushRemove', 'pushRevokeOthers', 'pushTest']);
export const pushRegistry = (db, origin) =>
  db.root.child('ownerPushDevices/' + createHash('sha256').update(origin).digest('hex'));

export function activeDevices(value, now) {
  return Object.fromEntries(Object.entries(value || {}).filter(([id, device]) =>
    idPattern.test(id) && device && typeof device.uid === 'string' &&
    tokenPattern.test(device.token || '') && Number.isFinite(device.updatedAt) &&
    device.updatedAt > now - MAX_AGE));
}

export function registerDevice(value, { uid, deviceId, token, now }) {
  requireThat(typeof deviceId === 'string' && idPattern.test(deviceId), 'Invalid device');
  requireThat(typeof token === 'string' && tokenPattern.test(token), 'Invalid notification registration');
  const devices = activeDevices(value, now);
  const old = devices[deviceId];
  for (const [id, device] of Object.entries(devices)) {
    if (id !== deviceId && device.token === token) delete devices[id];
  }
  requireThat(old || Object.keys(devices).length < MAX_DEVICES, 'Device limit reached. Remove an old device first.', 409);
  devices[deviceId] = { uid, token, updatedAt: now, lastTest: old?.lastTest || 0 };
  return devices;
}

function publicDevices(value, uid, now) {
  return Object.entries(activeDevices(value, now)).filter(([, d]) => d.uid === uid)
    .map(([id, d]) => ({ id, updatedAt: d.updatedAt }));
}
async function update(ref, apply) {
  let error;
  const result = await ref.transaction(value => {
    try { error = undefined; return apply(value); }
    catch (e) { error = e; return value; }
  }, undefined, false);
  if (error) throw error;
  if (!result.committed) throw Error('Notification registration was not saved');
  return result.snapshot.val();
}

export async function managePush(ref, messaging, identity, role, action, input, now) {
  requireThat(role === 'owner', 'Owner access required', 403);
  const uid = identity.uid, deviceId = input.deviceId;
  if (action === 'pushStatus') return { devices: publicDevices((await ref.get()).val(), uid, now) };
  requireThat(typeof deviceId === 'string' && idPattern.test(deviceId), 'Invalid device');
  if (action === 'pushRegister' || action === 'pushRefresh') {
    const value = await update(ref, v => {
      if (action === 'pushRefresh') requireThat(activeDevices(v, now)[deviceId]?.uid === uid, 'Device was removed. Enable notifications again.', 409);
      return registerDevice(v, {uid, deviceId, token:input.token, now});
    });
    return { devices: publicDevices(value, uid, now) };
  }
  if (action === 'pushRemove' || action === 'pushRevokeOthers') {
    const value = await update(ref, v => {
      const devices = activeDevices(v, now);
      for (const [id, device] of Object.entries(devices)) {
        if (device.uid === uid && (action === 'pushRemove' ? id === deviceId : id !== deviceId)) delete devices[id];
      }
      return devices;
    });
    return { devices: publicDevices(value, uid, now) };
  }
  if (action === 'pushTest') {
    const value = await update(ref, v => {
      const devices = activeDevices(v, now), device = devices[deviceId];
      requireThat(device?.uid === uid, 'Enable notifications on this device first', 409);
      requireThat(now - device.lastTest >= 60000, 'Wait one minute before another test', 429);
      device.lastTest = now;
      return devices;
    });
    const device = value[deviceId];
    const result = await sendPush(ref, messaging, [[deviceId, device]], 'sunny-test', String(now));
    requireThat(result.sent === 1, 'Test message could not be sent. Re-enable notifications and try again.', 503);
    return { ok:true };
  }
  throw Error('Unknown push action');
}

// Data-only messages: the owner service worker displays fixed, non-sensitive text.
export async function sendPush(ref, messaging, devices, kind, eventId) {
  if (!devices.length) return { sent:0 };
  const response = await messaging.sendEachForMulticast({
    tokens: devices.map(([, device]) => device.token),
    data: { kind, eventId },
    webpush: { headers: { TTL:'300', Urgency:'high' } },
  });
  const obsolete = devices.filter((_, i) =>
    ['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(response.responses[i]?.error?.code));
  if (obsolete.length) {
    // Do not delete a replacement registration that raced with sending.
    await update(ref, v => {
      const next = {...(v || {})};
      for (const [id, device] of obsolete) {
        if (next[id]?.token === device.token && next[id]?.updatedAt === device.updatedAt) delete next[id];
      }
      return next;
    });
  }
  return { sent:response.successCount };
}

export async function notifyNewOrder(ref, messaging, readRole, orderId, now) {
  const devices = Object.entries(activeDevices((await ref.get()).val(), now));
  const uids = [...new Set(devices.map(([,d]) => d.uid))];
  const roles = new Map(await Promise.all(uids.map(async uid => [uid, await readRole(uid)])));
  return sendPush(ref, messaging, devices.filter(([,d]) => roles.get(d.uid) === 'owner'), 'sunny-order', orderId);
}
