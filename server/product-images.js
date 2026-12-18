export function safeImage(url, cloud) {
  if (typeof url !== 'string' || !cloud || url.length >= 600) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === 'https://res.cloudinary.com' && !parsed.username && !parsed.password &&
      parsed.pathname.startsWith('/' + cloud + '/image/upload/');
  } catch { return false; }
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
