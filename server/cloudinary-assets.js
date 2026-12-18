import { managedPublicId } from '../public/js/images.js';
import { requireThat } from './store.js';
const configured=env=>env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET;
export function requireCloudinary(env) {
  requireThat(configured(env),'Image management is not configured',503);
}
async function request(env,method,params,fetcher) {
  requireCloudinary(env);
  const endpoint=new URL('https://api.cloudinary.com/v1_1/'+encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)+'/resources/image/upload');
  endpoint.search=params.toString();
  const response=await fetcher(endpoint,{method,headers:{Authorization:'Basic '+Buffer.from(env.CLOUDINARY_API_KEY+':'+env.CLOUDINARY_API_SECRET).toString('base64')},signal:AbortSignal.timeout(8000),redirect:'error'});
  requireThat(response.ok,'Cloudinary image management is unavailable. Check account permissions and quota.',502);
  return response.json();
}
export async function listCloudinaryAssets(env,cursor='',fetcher=fetch) {
  requireThat(typeof cursor==='string'&&cursor.length<=1024,'Invalid image page');
  const query=new URLSearchParams({prefix:'sunny-store/',max_results:'100'});
  if(cursor)query.set('next_cursor',cursor);
  const data=await request(env,'GET',query,fetcher);
  requireThat(Array.isArray(data.resources),'Unexpected image list',502);
  return {assets:data.resources.filter(item=>managedPublicId(item.public_id)).map(item=>({
    publicId:item.public_id,
    url:'https://res.cloudinary.com/'+env.CLOUDINARY_CLOUD_NAME+'/image/upload/'+item.public_id+(typeof item.format==='string'&&/^[a-z0-9]+$/i.test(item.format)?'.'+item.format:'')
  })),next:typeof data.next_cursor==='string'?data.next_cursor:null};
}
export async function deleteCloudinaryAssets(env,ids,fetcher=fetch) {
  requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=20&&ids.every(managedPublicId),'Invalid deletion selection');
  const params=new URLSearchParams();
  for(const id of ids)params.append('public_ids[]',id);
  // Never pass prefix/all or user-selected provider parameters to deletion.
  const data=await request(env,'DELETE',params,fetcher);
  return Object.fromEntries(ids.map(id=>[id,['deleted','not_found','not found'].includes(data.deleted?.[id])]));
}
