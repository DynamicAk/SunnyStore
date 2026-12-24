import { api, el, button, notice, run, readLocal } from './core.js';

const vapid = import.meta.env.VITE_FIREBASE_VAPID_KEY;
const storageKey = 'sunny.ownerPushDevice';
const safeError = 'Notifications could not be updated. Check your connection and browser permissions, then try again.';
let registered = false, devices = [], ready = false, ownerUid, lastRefresh = 0;
let pending = Promise.resolve();
const serial = task => {
  const next = pending.catch(() => {}).then(task);
  pending = next;
  return next;
};
const local = () => readLocal(storageKey, null);
function setLocal(value) {
  if (value) localStorage.setItem(storageKey, JSON.stringify(value));
  else localStorage.removeItem(storageKey);
}
const available = session => Boolean(session?.app && vapid && 'Notification' in window &&
  'serviceWorker' in navigator && 'PushManager' in window);
const permission = () => 'Notification' in window ? Notification.permission : 'unsupported';
const deviceId = () => local()?.id;
const updateDevices = result => {
  devices = result.devices || [];
  registered = devices.some(d => d.id === deviceId());
};
async function messaging(session) {
  const sdk = await import('firebase/messaging');
  if (!await sdk.isSupported()) throw Error('Web push is not supported in this browser.');
  return { sdk, instance: sdk.getMessaging(session.app) };
}
async function activeWorker() {
  const reg = await navigator.serviceWorker.register('/owner/sw.js', {scope:'/owner/'});
  if (reg.active) return reg;
  const worker = reg.installing || reg.waiting;
  if (!worker) throw Error('The owner service worker is not ready. Reload the page.');
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { worker.removeEventListener('statechange', changed); reject(Error('Reload Sunny Store and try again.')); }, 10000);
    function changed() {
      if (!['activated','redundant'].includes(worker.state)) return;
      clearTimeout(timer);
      worker.removeEventListener('statechange', changed);
      if (worker.state === 'activated') resolve(); else reject(Error('Reload Sunny Store and try again.'));
    }
    worker.addEventListener('statechange', changed);
    changed();
  });
  return reg;
}
async function register(session, id, refresh = false) {
  const {sdk, instance} = await messaging(session);
  const reg = await activeWorker();
  const token = await sdk.getToken(instance, {vapidKey:vapid, serviceWorkerRegistration:reg});
  if (!token) throw Error(safeError);
  updateDevices(await api(refresh ? 'pushRefresh' : 'pushRegister', {deviceId:id, token}));
}
async function remove(session) {
  const record = local();
  if (!record || record.uid !== session?.user()?.uid) return;
  let revoked = false, unsubscribed = false;
  try {
    updateDevices(await api('pushRemove', {deviceId:record.id}));
    revoked = true;
  } catch {}
  try {
    const {sdk, instance} = await messaging(session);
    await sdk.deleteToken(instance);
    unsubscribed = true;
  } catch {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/owner/');
      if (reg) {
        const subscription = await reg.pushManager.getSubscription();
        unsubscribed = !subscription || await subscription.unsubscribe();
      }
    } catch {}
  }
  if (!revoked && !unsubscribed) throw Error('Notification removal failed. Reconnect or disable Sunny Store notifications in browser settings.');
  setLocal(null);
  registered = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/owner/');
    for (const notification of await reg?.getNotifications() || []) notification.close();
  } catch {}
}
export function refreshOwnerPush(session, redraw = () => {}, force = false) {
  if (!available(session)) return Promise.resolve();
  const uid = session.user()?.uid;
  if (!uid) return Promise.resolve();
  if (!force && ownerUid === uid && Date.now() - lastRefresh < 3600000) return Promise.resolve();
  ownerUid = uid;
  lastRefresh = Date.now();
  return serial(async () => {
    if (session.user()?.uid !== uid) return;
    try {
      updateDevices(await api('pushStatus', {}));
      // A revoked device must be explicitly enabled again, never silently restored.
      if (local()?.uid === uid && registered) {
        if (permission() !== 'granted') await remove(session);
        else await register(session, deviceId(), true);
      }
      ready = true;
    } catch {
      ready = false; lastRefresh = 0;
    }
    redraw();
  });
}
export async function revokeOnLogout(session) {
  return serial(async () => {
    if (session?.app && local()) {
      try { await remove(session); }
      catch { window.alert('Could not revoke notifications. Disable them in browser settings or remove this device from your other phone.'); }
    }
    ownerUid = undefined; lastRefresh = 0; registered = false; devices = []; ready = false;
  });
}

export function ownerPushPanel(session, redraw) {
  const supported = available(session);
  const enabled = supported && permission() === 'granted' && registered && local()?.uid === session.user()?.uid;
  const status = !supported ? 'Unavailable in this preview or browser' :
    permission() === 'denied' ? 'Blocked — enable Sunny Store notifications in browser and phone settings' :
    !ready ? 'Not verified — reconnect or enable notifications to check' : enabled ? 'Enabled on this device' : 'Disabled on this device';
  const enable = run(async () => {
    // Permission must be requested directly in response to the owner's click.
    const choice = await Notification.requestPermission();
    if (choice !== 'granted') { redraw(); throw Error('Allow notifications in Chrome and phone settings first.'); }
    await serial(async () => {
      const uid = session.user()?.uid;
      if (!uid) throw Error('Sign in again.');
      const id = local()?.id || crypto.randomUUID();
      setLocal({id, uid});
      try { await register(session, id); ready = true; }
      catch { throw Error(safeError); }
    });
    notice('New-order notifications enabled.','success'); redraw();
  });
  const disable = run(async () => {
    await serial(() => remove(session));
    notice('Notifications disabled on this device.','success'); redraw();
  });
  return el('section', {class:'panel stack', 'aria-label':'Push notifications'},
    el('h2', {}, 'Push notifications'),
    el('p', {role:'status', class:'muted'}, status),
    supported ? el('p', {class:'muted'}, 'New-order alerts can arrive when Sunny Store is closed. Phone settings may prevent delivery.') : null,
    supported ? button(enabled ? 'Disable notifications' : 'Enable notifications', enabled ? disable : enable, 'primary') : null,
    enabled ? button('Send test notification', run(async () => {
      await serial(() => api('pushTest', {deviceId:deviceId()}));
      notice('Test message accepted by Firebase. Check your notification panel.','success');
    })) : null,
    supported && local()?.uid === session.user()?.uid && !enabled ? button('Remove this device', disable) : null,
    ready && supported ? el('p', {class:'muted'}, devices.length + ' registered device' + (devices.length === 1 ? '' : 's')) : null,
    ready && supported && devices.some(d => d.id !== deviceId()) ?
      button('Remove other devices', run(async () => {
        if (!confirm('Stop notifications on your other registered devices?')) return;
        const id = deviceId() || crypto.randomUUID();
        await serial(async () => updateDevices(await api('pushRevokeOthers', {deviceId:id})));
        notice('Other devices removed.','success'); redraw();
      })) : null
  );
}
