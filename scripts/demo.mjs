import { createServer, preview } from 'vite';
import { randomUUID } from 'node:crypto';
import { catalog, dashboard, mutate, DEFAULTS } from '../server/store.js';
import { demoOrderHistory } from '../server/order-history.js';
let state = {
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
};
function addDemoRoutes(server) {
  server.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith('/api/')) return next();
    const url = new URL(req.url, 'http://localhost');
    const action = url.pathname.split('/').at(-1),
      uid = req.headers['x-demo-role'];
    const identity = { uid, provider: uid === 'customer' ? 'anonymous' : 'password' };
    function send(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    }
    try {
      if (action === 'config') return send(200, { demo: true });
      if (action === 'catalog') return send(200, catalog(state));
      if (action === 'staffPage') {
        if (!['owner'].includes(uid)) return send(403, { error:'Staff access required' });
        const kind = url.searchParams.get('kind'), cursor = url.searchParams.get('cursor');
        if (!['orders','products'].includes(kind)) return send(400, { error:'Unknown page' });
        const size = kind === 'orders' ? 20 : 30;
        const rows = Object.values(state[kind] || {}).sort((a,b) => kind === 'orders' ? b.createdAt - a.createdAt || b.id.localeCompare(a.id) : a.id.localeCompare(b.id));
        const key = r => kind === 'orders' ? r.createdAt + ':' + r.id : r.id;
        const start = cursor ? rows.findIndex(r => key(r) === cursor) + 1 : 0;
        const page = rows.slice(start,start+size);
        return send(200,{ rows:page, next:rows.length > start+size ? key(page.at(-1)) : null });
      }
      if (action === 'dashboard') return send(200, dashboard(state, identity));
      if (action === 'backup' && uid === 'owner') return send(200, { version: 1, state });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if(action==='orderHistory'){
        if(uid!=='owner')return send(403,{error:'Owner access required'});
        return send(200,await demoOrderHistory(state.orders,body));
      }
      const working = structuredClone(state);
      const result = mutate(working, identity, action, body, { id: randomUUID(), now: Date.now() });
      state = working;
      send(200, result);
    } catch (error) {
      send(error.status || 400, { error: error.message });
    }
  });
}
const demo = {
  name: 'sunny-local-demo',
  configureServer: addDemoRoutes,
  configurePreviewServer: addDemoRoutes,
};
const options = { host: '127.0.0.1', port: Number(process.env.SUNNY_DEMO_PORT || 4173), strictPort: true };
const built = process.argv.includes('--built');
const server = built
  ? await preview({ plugins: [demo], preview: options })
  : await createServer({ plugins: [demo], server: options });
if (!built) await server.listen();
server.printUrls();
