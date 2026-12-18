import { createHash } from 'node:crypto';
import { managedPublicId } from './legacy-image-names.js';

// No user-supplied asset IDs. Use signed Upload API destroy, not the
// previous Admin API listing/deletion route. Failure remains retryable.
export async function destroyRetiredAsset(env, id, fetcher = fetch) {
  if (!managedPublicId(id) || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) return false;
  try {
    const timestamp = String(Math.floor(Date.now()/1000));
    const signature = createHash('sha256').update('invalidate=true&public_id='+id+'&timestamp='+timestamp+env.CLOUDINARY_API_SECRET).digest('hex');
    const body = new URLSearchParams({public_id:id,invalidate:'true',timestamp,api_key:env.CLOUDINARY_API_KEY,signature});
    const response = await fetcher('https://api.cloudinary.com/v1_1/'+encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)+'/image/destroy', {
      method:'POST', body, signal:AbortSignal.timeout(3500), redirect:'error',
    });
    if (!response.ok) return false;
    return ['ok','not found','not_found'].includes((await response.json()).result);
  } catch { return false; }
}
