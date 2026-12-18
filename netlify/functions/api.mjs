import { randomUUID, createHash } from 'node:crypto';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { catalog, dashboard, roleFor, requireThat } from '../../server/store.js';
import { transact, transactState } from '../../server/firebase-store.js';
import { reserveDeletion, finishDeletion } from '../../server/image-deletion.js';
import { requireCloudinary, listCloudinaryAssets, deleteCloudinaryAssets } from '../../server/cloudinary-assets.js';
import { enforceLimit, RateLimitError } from '../../server/rate-limit.js';
const env = process.env;
const json = (data, status = 200, cache = 'no-store') =>
  Response.json(data, { status, headers: { 'Cache-Control': cache } });
// Log only fixed diagnostic categories, never raw messages, tokens or configuration.
function diagnostic(stage, operation, error) {
  const message = String(error?.message || '');
  const code = String(error?.code || '');
  const combined = code + ' ' + message;
  let reason = 'unclassified';
  let requiredIndex;
  if (/index not defined|index.*required|no index|indexOn/i.test(combined)) {
    reason = 'missing-database-index';
    requiredIndex = /createdAt/i.test(message) ? 'createdAt' : /status/i.test(message) ? 'status' : undefined;
  } else if (/permission.denied|insufficient.permission|forbidden|not authorized|403/i.test(combined)) reason = 'permission-denied';
  else if (/invalid.grant|invalid.credential|private.key|service.account|credential|PEM|DECODER/i.test(combined)) reason = 'firebase-credential';
  else if (/database.?url|database.*not found|invalid.*url/i.test(combined)) reason = 'database-configuration';
  else if (/expired|revoked|invalid.id.token|argument.error/i.test(combined)) reason = 'authentication-token';
  else if (/timeout|timed out|network|ECONN|ENOTFOUND|unavailable/i.test(combined)) reason = 'connection';
  else if (error instanceof SyntaxError) reason = 'invalid-json';
  else if (error instanceof TypeError) reason = 'type-error';
  console.error('Sunny Store request failed', JSON.stringify({stage, operation, reason, ...(requiredIndex ? {requiredIndex} : {})}));
}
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
async function readRole(db, identity) {
  if (identity.provider !== 'password') return roleFor({}, identity);
  const value = (await db.child('userRoles/' + identity.uid).get()).val();
  return roleFor({ userRoles: { [identity.uid]: value } }, identity);
}
async function limit(db, subject, action, method) {
  const secret = env.SUNNY_RATE_LIMIT_SECRET;
  if (!secret || !subject) return;
  let overrides = {};
  try { overrides = JSON.parse(env.SUNNY_RATE_LIMITS_JSON || '{}') || {}; } catch {}
  await enforceLimit(db.root, {secret, subject, action, method, overrides});
}
export default async (request, context) => {
  let stage = 'request', operation = 'unknown';
  try {
    const url = new URL(request.url);
    const action = url.pathname.split('/').filter(Boolean).at(-1);
    operation = ['config','catalog','dashboard','staffPage','backup','upload'].includes(action) ? action : 'other';
    stage = 'web-config';
    if (request.method === 'GET' && action === 'config')
      return json({ firebase: JSON.parse(env.FIREBASE_WEB_CONFIG) });
    stage = 'firebase-initialization';
    const { db, auth } = services();
    stage = 'database-catalog';
    if (request.method === 'GET' && action === 'catalog') {
      // Netlify supplies the client IP via its trusted function context.
      await limit(db, context?.ip ? 'ip:' + context.ip : null, action, request.method);
      const parts = ['products', 'categories', 'shopSettings', 'imageLibrary'];
      const values = await Promise.all(parts.map((p) => db.child(p).get()));
      return json(
        catalog(Object.fromEntries(parts.map((p, i) => [p, values[i].val()])), env.CLOUDINARY_CLOUD_NAME),
        200,
        'public, max-age=20',
      );
    }
    stage = 'token-verification';
    let identity;
    try {
      const authorization = request.headers.get('Authorization');
      requireThat(authorization?.startsWith('Bearer '), 'Sign in again to continue.', 401);
      const token = await auth.verifyIdToken(authorization.slice(7), true);
      identity = { uid: token.uid, provider: token.firebase.sign_in_provider };
    } catch (error) {
      if (!error.status) diagnostic(stage, operation, error);
      return json({ error: 'Sign in again to continue.' }, 401);
    }
    stage = 'rate-limit';
    await limit(db, 'uid:' + identity.uid, action, request.method);
    stage = 'database-read';
    if (request.method === 'GET') {
      if (action === 'imageAssets') {
        requireThat(await readRole(db,identity)==='owner','Owner access required',403);
        return json(await listCloudinaryAssets(env,url.searchParams.get('cursor')||''));
      }
      if (action === 'staffPage') {
        const role = await readRole(db, identity);
        requireThat(role === 'owner', 'Staff access required', 403);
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
        stage = 'dashboard-role-read';
        const role = await readRole(db, identity);
        requireThat(role === 'owner', 'Staff access required', 403);
        stage = 'dashboard-collections';
        // Read only dashboard collections, not customer favourites,
        // idempotency keys, revisions, or other unrelated store data.
        const full = url.searchParams.get('full') === '1';
        const parts = ['categories', 'dailyAnalytics', 'shopSettings'];
        if (full) parts.push('orders', 'customers', 'products', 'inventory', 'inventoryTransactions', 'imageLibrary');
        else if (url.searchParams.get('products') === '1') parts.push('products', 'imageLibrary');
        if (role === 'owner') parts.push('deletionRequests');
        const snapshots = await Promise.all(parts.map(part => db.child(part).get()));
        const data = Object.fromEntries(parts.map((part, i) => [part, snapshots[i].val()]));
        data.userRoles = { [identity.uid]: role };
        if (!full) {
          stage = 'dashboard-order-index-queries';
          const activeStatuses = ['pending','revision','accepted','preparing','ready','out_for_delivery'];
          const orders = await Promise.all([
            ...activeStatuses.map(status => db.child('orders').orderByChild('status').equalTo(status).get()),
            db.child('orders').orderByChild('createdAt').limitToLast(5).get(),
          ]);
          data.orders = Object.assign({}, ...orders.map(s => s.val() || {}));
          stage = 'dashboard-product-read';
          if (!parts.includes('products') && Object.values(data.orders).some(o => ['pending','revision'].includes(o.status)))
            data.products = (await db.child('products').get()).val();
        }
        stage = 'dashboard-render';
        return json(dashboard(data, identity, env.CLOUDINARY_CLOUD_NAME));
      }
      if (action === 'backup') {
        requireThat(
          await readRole(db, identity) === 'owner',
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
    stage = 'mutation';
    requireThat(request.method === 'POST', 'Method not allowed', 405);
    const raw = await request.text();
    requireThat(raw.length <= (action === 'restore' ? 3500000 : 100000), 'Request is too large', 413);
    const input = JSON.parse(raw);
    requireThat(input && typeof input === 'object' && !Array.isArray(input), 'Invalid request');
    const now = Date.now(),
      id = randomUUID(),
      cloud = env.CLOUDINARY_CLOUD_NAME;
    if (action === 'deleteImages') {
      requireCloudinary(env);
      const reserved=await transactState(db,working=>reserveDeletion(working,identity,input,{id,now,cloud}));
      let outcomes={};
      if(reserved.eligible.length){
        try {outcomes=await deleteCloudinaryAssets(env,reserved.eligible);}
        catch {outcomes=Object.fromEntries(reserved.eligible.map(publicId=>[publicId,false]));}
        await transactState(db,working=>finishDeletion(working,id,outcomes,Date.now()));
      }
      return json({deleted:[...reserved.alreadyDeleted,...Object.keys(outcomes).filter(key=>outcomes[key])],blocked:reserved.blocked,failed:Object.keys(outcomes).filter(key=>!outcomes[key])});
    }
    if (action === 'upload') {
      const role = await readRole(db, identity);
      requireThat(role === 'owner', 'Staff access required', 403);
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
    return json(await transact(db, identity, action, input, { id, now, cloud }));
  } catch (error) {
    if (error instanceof RateLimitError) return Response.json({error:error.message}, {status:429, headers:{'Cache-Control':'no-store','Retry-After':String(error.retryAfter)}});
    if (!error.status) diagnostic(stage, operation, error);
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
