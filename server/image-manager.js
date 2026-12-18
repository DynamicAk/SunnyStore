import { imageName } from '../public/js/images.js';
export { imageName };
export const matchKey = (category, name) => JSON.stringify([category, imageName(name)]);
export function safeImage(url, cloud) {
  if (typeof url !== 'string' || !cloud || url.length >= 600) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === 'https://res.cloudinary.com' && !parsed.username && !parsed.password &&
      parsed.pathname.startsWith('/' + cloud + '/image/upload/');
  } catch { return false; }
}
const list = value => Object.values(value || {});
const urls = (value, valid) => Array.isArray(value) ? [...new Set(value.filter(valid))].slice(0, 3) : [];
export function imageResolver(db, cloud) {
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

export function deletionKeys(url) {
  try {
    const u=new URL(url);
    if (u.origin!=='https://res.cloudinary.com') return [];
    return (decodeURIComponent(u.pathname).match(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi)||[]).map(id=>id.toLowerCase());
  } catch { return []; }
}
export const assetKey = id => id.slice('sunny-store/'.length).toLowerCase();
export function imageAvailable(db,url) {
  return !deletionKeys(url).some(key=>db.imageDeletion?.assets?.[key]);
}
export function imageReferenceKeys(db,cloud) {
  const result=new Set(), resolve=imageResolver(db,cloud);
  const add=url=>deletionKeys(url).forEach(key=>result.add(key));
  add(db.shopSettings?.logo);
  for(const p of list(db.products)) {
    for(const url of [...Object.values(p.images||{}),...resolve(p).images]) add(url);
  }
  return result;
}
