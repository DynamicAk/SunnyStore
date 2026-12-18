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
  const valid = url => typeof url === 'string' &&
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
    const fallback = db.categories?.[p.category]?.image;
    const categoryImage = valid(fallback) ? fallback : '';
    const key = matchKey(p.category, p.name);
    const registered = imageName(p.name) && library.get(key);
    const existing = imageName(p.name) && candidates.get(key);
    if (manual.length) return {images: manual, source:'manual', categoryImage};
    if (registered) return {images:[registered], source:'library', categoryImage};
    if (existing?.length) return {images:existing, source:'matched', categoryImage};
    return {images:categoryImage ? [categoryImage] : [], source:categoryImage ? 'category' : 'generic', categoryImage};
  };
}
