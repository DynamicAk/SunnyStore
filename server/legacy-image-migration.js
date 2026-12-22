import { safeImage, imageAvailable, deletionKeys, assetKey } from './product-images.js';
import { imageName, imagePublicId, managedPublicId } from './legacy-image-names.js';
export { imageName };
export const matchKey = (category, name) => JSON.stringify([category, imageName(name)]);
const list = value => Object.values(value || {});
const urls = (value, valid) => Array.isArray(value) ? [...new Set(value.filter(valid))].slice(0, 3) : [];
export function legacyResolver(db, cloud) {
  // Legacy URLs already accepted by the app can be reused even when no
  // Cloudinary configuration is available in an offline/demo environment.
  const valid = url => imageAvailable(db,url) && typeof url === 'string' &&
    (cloud ? safeImage(url, cloud) : /^https:\/\/res\.cloudinary\.com\/[a-zA-Z0-9_-]+\/image\/upload\//.test(url));
  const candidates = new Map(), library = new Map();
  for (const p of list(db.products)) {
    if (!imageName(p.name)) continue;
    const images = urls(p.images, valid);
    if (!images.length) continue;
    const key = matchKey(p.category, p.name);
    const previous = candidates.get(key);
    if (previous === undefined) candidates.set(key, images);
    else if (previous && previous[0] !== images[0]) candidates.set(key, null);
  }
  for (const entry of list(db.imageLibrary)) {
    if (!entry || !imageName(entry.name) || !valid(entry.url)) continue;
    const key = matchKey(entry.category, entry.name);
    if (!library.has(key)) library.set(key, entry.url);
    else if (library.get(key) !== entry.url) library.set(key, null);
  }
  return p => {
    const manual = urls(p.images, valid);
    const key = matchKey(p.category, p.name);
    const registered = imageName(p.name) && library.get(key);
    const existing = imageName(p.name) && candidates.get(key);
    if (manual.length) return {images: manual, source:'manual'};
    if (registered) return {images:[registered], source:'library'};
    if (existing?.length) return {images:existing, source:'matched'};
    return {images:[], source:'generic'};
  };
}


// One-time retirement: materialize the old display images on existing
// products BEFORE removing registrations. Never infer unused assets by folder.
export function migrateLegacyImages(db, cloud) {
  if (db.imageMigration?.complete || !cloud) return false;
  const resolve = legacyResolver(db, cloud);
  const products = Object.values(db.products || {});
  const resolved = products.map(p => [p, resolve(p)]);
  const refs = new Set();
  const protect = url => deletionKeys(url).forEach(key => refs.add(key));
  protect(db.shopSettings?.logo);
  for (const p of products) Object.values(p.images || {}).forEach(protect);
  for (const [p, result] of resolved) {
    if (result.source !== 'manual' && result.images.length) {
      p.images = result.images;
      result.images.forEach(protect);
    }
  }
  for (const c of Object.values(db.categories || {})) protect(c.image);
  const candidates = new Set();
  const candidate = entry => {
    if (!safeImage(entry?.url, cloud)) return;
    const id = imagePublicId(entry.url);
    if (id && !refs.has(assetKey(id))) candidates.add(id);
  };
  Object.values(db.imageLibrary || {}).forEach(candidate);
  for (const old of Object.values(db.imageDeletion?.assets || {})) {
    if (old.status === 'pending' || old.status === 'retry') Object.values(old.entries || {}).forEach(candidate);
  }
  db.imageDeletion ??= {};
  db.imageDeletion.assets ??= {};
  const pending = {};
  for (const id of candidates) {
    const key = assetKey(id);
    if (db.imageDeletion.assets[key]?.status === 'deleted') continue;
    db.imageDeletion.assets[key] = {status:'retired',at:Date.now()};
    pending[key] = id;
  }
  delete db.imageLibrary;
  db.imageMigration = {complete:true,pending};
  return true;
}

function protectedImageKeys(db) {
  const protectedKeys = new Set();
  const protect = url => deletionKeys(url).forEach(key => protectedKeys.add(key));
  protect(db.shopSettings?.logo);
  for (const p of Object.values(db.products || {})) Object.values(p.images || {}).forEach(protect);
  for (const c of Object.values(db.categories || {})) protect(c.image);
  return protectedKeys;
}

// Queue exact Sunny Store-managed assets only after product removal and
// after legacy references have been materialized.
export function retireProductImages(db, images, cloud, now) {
  if (!db.imageMigration?.complete || !cloud) return;
  const protectedKeys = protectedImageKeys(db);
  for (const url of Object.values(images || {})) {
    if (!safeImage(url, cloud)) continue;
    const id = imagePublicId(url);
    if (!id) continue;
    const key = assetKey(id);
    if (protectedKeys.has(key) || db.imageDeletion?.assets?.[key]) continue;
    db.imageDeletion ??= {};
    db.imageDeletion.assets ??= {};
    db.imageMigration.pending ??= {};
    db.imageDeletion.assets[key] = {status:'retired',at:now};
    db.imageMigration.pending[key] = id;
  }
}

// Recheck all references inside a transaction. A tombstone prevents the
// normal product/CSV/restore flows from attaching a retiring asset.
export function reserveRetiredAssets(db, operation, now) {
  const migration = db.imageMigration;
  if (!migration?.complete || now - (migration.lastAttempt || 0) < 60000) return [];
  const protectedKeys = protectedImageKeys(db);
  const eligible = [];
  const queue = Object.entries(migration.pending || {}).sort(([a],[b]) => (db.imageDeletion?.assets?.[a]?.at || 0) - (db.imageDeletion?.assets?.[b]?.at || 0));
  for (const [key,id] of queue) {
    const old = db.imageDeletion?.assets?.[key];
    if (protectedKeys.has(key) || !old || !managedPublicId(id) || assetKey(id) !== key) continue;
    if (old.status === 'deleted') { delete migration.pending[key]; continue; }
    if (old.status === 'retiring' && now-old.at<120000) continue;
    if (!['retired','retiring'].includes(old.status)) continue;
    db.imageDeletion.assets[key] = {status:'retiring',at:now,operation};
    eligible.push(id);
    if (eligible.length >= 5) break;
  }
  if (eligible.length) migration.lastAttempt = now;
  return eligible;
}
export function finishRetiredAssets(db, operation, outcomes, now) {
  for (const [id,ok] of Object.entries(outcomes)) {
    const key = assetKey(id), old = db.imageDeletion?.assets?.[key];
    if (old?.operation !== operation || old.status !== 'retiring') continue;
    db.imageDeletion.assets[key] = {status:ok?'deleted':'retired',at:now};
    if (ok) delete db.imageMigration.pending[key];
  }
  return null;
}
