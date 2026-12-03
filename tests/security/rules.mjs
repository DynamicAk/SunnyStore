import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { transact } from '../../server/firebase-store.js';
const projectId = 'demo-sunny-store';
const namespace = projectId + '-default-rtdb';
const endpoint = 'http://127.0.0.1:9000';
const auth = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ returnSecureToken: true }),
});
assert.equal(auth.status, 200);
const { idToken, localId } = await auth.json();
const read = (path, token = '', method = 'GET') =>
  fetch(
    endpoint +
      '/store/' +
      path +
      '.json?ns=' +
      namespace +
      (token ? '&auth=' + encodeURIComponent(token) : ''),
    { method, ...(method === 'PUT' ? { body: '{}' } : {}) },
  );
for (const token of ['', idToken]) {
  for (const path of [
    'products',
    'inventory',
    'orders',
    'userRoles',
    'activityLogs',
    'signals/staff',
    'signals/customers/other',
  ]) {
    for (const method of ['GET', 'PUT'])
      assert.equal((await read(path, token, method)).status, 401, method + ' ' + path);
  }
}
assert.equal((await read('signals/customers/' + localId, idToken)).status, 200);
assert.equal((await read('signals/customers/' + localId, idToken, 'PUT')).status, 401);
console.log('Database rules denied 29 unauthorized requests and allowed the customer’s own signal read.');

const options = { projectId, databaseURL: endpoint + '?ns=' + namespace };
const apps = [initializeApp(options, 'first'), initializeApp(options, 'second')];
const [primary, secondary] = apps.map((app) => getDatabase(app).ref('store'));
const identity = { uid: 'emulator-staff', provider: 'password' };
const buyer = { uid: localId, provider: 'anonymous' };
const now = Date.now();
const apply = (db, who, action, input) => transact(db, who, action, input, { id: randomUUID(), now });
try {
  await primary.set({
    userRoles: { [identity.uid]: 'admin' },
    shopSettings: { accepting: true, pickup: true, delivery: true, rounding: 5 },
    categories: { dairy: { id: 'dairy', name: 'Dairy', position: 1, enabled: true } },
    products: {
      milk: {
        id: 'milk',
        name: 'Milk',
        category: 'dairy',
        enabled: true,
        variants: {
          standard: { id: 'standard', label: '500 ml', type: 'packaged', price: 2800, enabled: true },
        },
      },
    },
    inventory: { 'milk:standard': 1 },
  });
  const input = {
    name: 'Emulator customer',
    phone: '9999999999',
    consent: true,
    requestId: 'retry',
    fulfilment: 'pickup',
    payment: 'cash',
    lines: [{ product: 'milk', variant: 'standard', quantity: 1 }],
  };
  const duplicates = await Promise.all([
    apply(primary, buyer, 'place', input),
    apply(secondary, buyer, 'place', input),
  ]);
  assert.equal(duplicates[0].id, duplicates[1].id);
  const last = await apply(primary, buyer, 'place', { ...input, requestId: 'second' });
  const race = await Promise.allSettled([
    apply(primary, identity, 'accept', duplicates[0]),
    apply(secondary, identity, 'accept', duplicates[0]),
  ]);
  assert.equal(race.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(race.find((result) => result.status === 'rejected').reason.message, /Only pending orders/);
  // Stock tracking is no longer required. A different order may be accepted
  // independently, while concurrent acceptance of the same order is rejected.
  await apply(secondary, identity, 'accept', last);
  const state = (await primary.get()).val();
  assert.equal(state.inventory['milk:standard'], 1);
  assert.equal(Object.keys(state.orders).length, 2);
  assert.equal(Object.values(state.orders).filter((order) => order.status === 'accepted').length, 2);
  console.log('Concurrent Firebase transactions deduplicated checkout and prevented duplicate acceptance without stock tracking.');
} finally {
  for (const app of apps) await deleteApp(app);
}
