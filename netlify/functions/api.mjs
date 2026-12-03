import { randomUUID, createHash } from 'node:crypto';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { catalog, dashboard, roleFor, requireThat } from '../../server/store.js';
import { transact } from '../../server/firebase-store.js';
const env = process.env;
const json = (data, status = 200, cache = 'no-store') =>
  Response.json(data, { status, headers: { 'Cache-Control': cache } });
function services() {
  const app =
    getApps()[0] ||
    initializeApp({
      projectId: env.FIREBASE_PROJECT_ID,
      databaseURL: env.FIREBASE_DATABASE_URL,
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY?.replaceAll('\\n', '\n'),
      }),
    });
  return { db: getDatabase(app).ref('store'), auth: getAuth(app) };
}
export default async (request) => {
  try {
    const url = new URL(request.url);
    const action = url.pathname.split('/').filter(Boolean).at(-1);
    if (request.method === 'GET' && action === 'config')
      return json({ firebase: JSON.parse(env.FIREBASE_WEB_CONFIG) });
    const { db, auth } = services();
    if (request.method === 'GET' && action === 'catalog') {
      const parts = ['products', 'categories', 'shopSettings'];
      const values = await Promise.all(parts.map((p) => db.child(p).get()));
      return json(
        catalog(Object.fromEntries(parts.map((p, i) => [p, values[i].val()]))),
        200,
        'public, max-age=20',
      );
    }
    let identity;
    try {
      const authorization = request.headers.get('Authorization');
      requireThat(authorization?.startsWith('Bearer '), 'Sign in again to continue.', 401);
      const token = await auth.verifyIdToken(authorization.slice(7), true);
      identity = { uid: token.uid, provider: token.firebase.sign_in_provider };
    } catch {
      return json({ error: 'Sign in again to continue.' }, 401);
    }
    if (request.method === 'GET') {
      if (action === 'staffPage') {
        const role = roleFor({ userRoles: (await db.child('userRoles').get()).val() }, identity);
        requireThat(role === 'owner' || role === 'admin', 'Staff access required', 403);
        const kind = url.searchParams.get('kind'), cursor = url.searchParams.get('cursor');
        requireThat(['orders','products'].includes(kind), 'Unknown page');
        const size = kind === 'orders' ? 20 : 30;
        let query = db.child(kind);
        if (kind === 'orders') {
          query = query.orderByChild('createdAt');
          if (cursor) {
            const [time, key] = cursor.split(':');
            requireThat(/^\d+$/.test(time) && /^[a-zA-Z0-9_-]{1,128}$/.test(key), 'Invalid cursor');
            query = query.endBefore(Number(time), key);
          }
          query = query.limitToLast(size + 1);
        } else {
          query = query.orderByKey();
          if (cursor) {
            requireThat(/^[a-zA-Z0-9_-]{1,128}$/.test(cursor), 'Invalid cursor');
            query = query.startAfter(cursor);
          }
          query = query.limitToFirst(size + 1);
        }
        const snap = await query.get(), rows = [];
        snap.forEach(child => { rows.push({ key: child.key, value: child.val() }); });
        if (kind === 'orders') rows.reverse();
        const more = rows.length > size;
        const page = rows.slice(0, size), last = page.at(-1);
        return json({ rows: page.map(r => r.value), next: more ? (kind === 'orders' ? last.value.createdAt + ':' + last.key : last.key) : null });
      }
      if (action === 'dashboard') {
        if (identity.provider === 'anonymous') {
          const index = await db.child('customerOrders/' + identity.uid).get();
          const ids = Object.values(index.val() || {});
          const [orders, profile, favourites] = await Promise.all([
            Promise.all(ids.map((id) => db.child('orders/' + id).get())),
            db.child('customers/' + identity.uid).get(),
            db.child('favourites/' + identity.uid).get(),
          ]);
          return json({
            role: 'customer',
            profile: profile.val(),
            orders: orders.map((o) => o.val()).filter((o) => o?.uid === identity.uid),
            favourites: Object.values(favourites.val() || {}),
          });
        }
        const role = roleFor({ userRoles: (await db.child('userRoles').get()).val() }, identity);
        requireThat(role === 'owner' || role === 'admin', 'Staff access required', 403);
        // Read only dashboard collections, not customer favourites,
        // idempotency keys, revisions, or other unrelated store data.
        const full = url.searchParams.get('full') === '1';
        const parts = ['categories', 'dailyAnalytics', 'shopSettings', 'userRoles'];
        if (full) parts.push('orders', 'customers', 'products', 'inventory', 'inventoryTransactions');
        if (role === 'owner') parts.push('deletionRequests');
        const snapshots = await Promise.all(parts.map(part => db.child(part).get()));
        const data = Object.fromEntries(parts.map((part, i) => [part, snapshots[i].val()]));
        if (!full) {
          const activeStatuses = ['pending','revision','accepted','preparing','ready','out_for_delivery'];
          const orders = await Promise.all([
            ...activeStatuses.map(status => db.child('orders').orderByChild('status').equalTo(status).get()),
            db.child('orders').orderByChild('createdAt').limitToLast(5).get(),
          ]);
          data.orders = Object.assign({}, ...orders.map(s => s.val() || {}));
          if (Object.values(data.orders).some(o => ['pending','revision'].includes(o.status)))
            data.products = (await db.child('products').get()).val();
        }
        return json(dashboard(data, identity));
      }
      if (action === 'backup') {
        requireThat(
          roleFor({ userRoles: (await db.child('userRoles').get()).val() }, identity) === 'owner',
          'Owner access required',
          403,
        );
        const state = (await db.get()).val() || {};
        requireThat(roleFor(state, identity) === 'owner', 'Owner access required', 403);
        const { activityLogs: legacyActivityLogs, ...backupState } = state;
        return json({ version: 1, state: backupState });
      }
      return json({ error: 'Unknown request' }, 404);
    }
    requireThat(request.method === 'POST', 'Method not allowed', 405);
    const raw = await request.text();
    requireThat(raw.length <= (action === 'restore' ? 3500000 : 100000), 'Request is too large', 413);
    const input = JSON.parse(raw);
    requireThat(input && typeof input === 'object' && !Array.isArray(input), 'Invalid request');
    const now = Date.now(),
      id = randomUUID(),
      cloud = env.CLOUDINARY_CLOUD_NAME;
    if (action === 'upload') {
      const role = roleFor({ userRoles: (await db.child('userRoles').get()).val() }, identity);
      requireThat(role === 'owner' || role === 'admin', 'Staff access required', 403);
      requireThat(
        cloud && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
        'Image uploads are not configured',
        503,
      );
      const timestamp = Math.floor(now / 1000),
        asset_folder = 'sunny-store',
        public_id = asset_folder + '/' + id,
        overwrite = 'false';
      const signature = createHash('sha256')
        .update(
          'asset_folder=' +
            asset_folder +
            '&overwrite=' +
            overwrite +
            '&public_id=' +
            public_id +
            '&timestamp=' +
            timestamp +
            env.CLOUDINARY_API_SECRET,
        )
        .digest('hex');
      return json({ cloud, api_key: env.CLOUDINARY_API_KEY, timestamp, asset_folder, public_id, overwrite, signature });
    }
    if (action === 'manageAdmin' && input.enabled === true) {
      const role = roleFor({ userRoles: (await db.child('userRoles').get()).val() }, identity);
      requireThat(role === 'owner', 'Owner access required', 403);
      const target = await auth.getUser(input.uid);
      requireThat(
        !target.disabled && target.providerData.some((p) => p.providerId === 'password'),
        'Use an enabled email/password account',
      );
    }
    return json(await transact(db, identity, action, input, { id, now, cloud }));
  } catch (error) {
    if (!error.status && !(error instanceof SyntaxError))
      console.error('Sunny Store request failed', error.code || error.name);
    return json(
      {
        error: error.status
          ? error.message
          : error instanceof SyntaxError
            ? 'Invalid JSON'
            : 'The request could not be completed.',
      },
      error.status || (error instanceof SyntaxError ? 400 : 500),
    );
  }
};
