import { catalog, dashboard, mutate, DEFAULTS } from '../../server/store.js';
import { demoOrderHistory } from '../../server/order-history.js';
const key = 'sunny-preview-mock-v1';
const viewKey = 'sunny-preview-customer-view-v1';
const seed = () => ({
  shopSettings: { ...DEFAULTS },
  userRoles: { owner: 'owner' },
  categories: {
    pantry: { id: 'pantry', name: 'Pantry', position: 1, enabled: true },
    dairy: { id: 'dairy', name: 'Dairy', position: 2, enabled: true },
  },
  products: Object.fromEntries(
    [
      ['rice', 'Basmati Rice', 'pantry', 'loose', 8000, 'Loose rice'],
      ['sugar', 'Sugar', 'pantry', 'loose', 6000, 'Loose sugar'],
      ['milk', 'Milk', 'dairy', 'packaged', 2800, '500 ml'],
      ['flour', 'Wheat Flour', 'pantry', 'packaged', 4500, '1 kg'],
    ].map(([id, name, category, type, price, label]) => [
      id,
      {
        id,
        name,
        category,
        enabled: true,
        variants: {
          standard: { id: 'standard', type, price, label, min: type === 'loose' ? 50 : 1, enabled: true },
        },
      },
    ]),
  ),
  inventory: { 'rice:standard': 150000, 'sugar:standard': 100000, 'milk:standard': 50, 'flour:standard': 50 },
});
let state = seed();
try { const saved = sessionStorage.getItem(key); if (saved) state = JSON.parse(saved); } catch {}
export async function mockApi(action, data, role) {
  const url = new URL('/api/' + action, 'https://mock.invalid');
  const name = url.pathname.split('/').at(-1);
  try {
    const view = localStorage.getItem(viewKey);
    if (['catalogue','individual'].includes(view)) state.shopSettings.customerProductView = view;
  } catch {}
  if (name === 'config') return { demo: true, preview: true };
  if (name === 'catalog') return catalog(state);
  const identity = { uid: role, provider: role === 'customer' ? 'anonymous' : 'password' };
  if (!['owner','customer'].includes(role)) throw Error('Sign in to the demo first.');
  if (name === 'dashboard') return dashboard(state, identity);
  if(name==='orderHistory'){
    if(role!=='owner')throw Error('Owner access required');
    return demoOrderHistory(state.orders,data);
  }
  if (name === 'staffPage') {
    if (!['owner'].includes(role)) throw Error('Staff access required');
    const kind = url.searchParams.get('kind'), cursor = url.searchParams.get('cursor');
    if (!['orders','products'].includes(kind)) throw Error('Unknown page');
    const size = kind === 'orders' ? 20 : 30;
    const rows = Object.values(state[kind] || {}).sort((a,b) => kind === 'orders' ? b.createdAt - a.createdAt || b.id.localeCompare(a.id) : a.id.localeCompare(b.id));
    const keyFor = r => kind === 'orders' ? r.createdAt + ':' + r.id : r.id;
    const start = cursor ? rows.findIndex(r => keyFor(r) === cursor) + 1 : 0;
    const page = rows.slice(start,start+size);
    return {rows:page,next:rows.length > start+size ? keyFor(page.at(-1)) : null};
  }
  if (name === 'backup' && role === 'owner') return {version:1,state:structuredClone(state)};
  if (name === 'upload') throw Error('External uploads are disabled in demo mode.');
  const working = structuredClone(state);
  const result = mutate(working, identity, name, data, {id:crypto.randomUUID(),now:Date.now()});
  state = working;
  if ((name === 'settings' && data?.customerProductView !== undefined) || name === 'restore') {
    try { localStorage.setItem(viewKey, state.shopSettings.customerProductView === 'individual' ? 'individual' : 'catalogue'); } catch {}
  }
  try { sessionStorage.setItem(key, JSON.stringify(state)); } catch {}
  return result;
}
