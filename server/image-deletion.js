import { managedPublicId } from '../public/js/images.js';
import { assetKey, deletionKeys, imageReferenceKeys } from './image-manager.js';
import { requireThat, roleFor } from './store.js';
const MAX_BATCH=20, LEASE=120000;
const matches=(url,key)=>deletionKeys(url).includes(key);

// Called only by the deletion endpoint, inside the same store transaction as
// product/CSV/library writes. No Cloudinary call occurs inside a transaction.
export function reserveDeletion(db,identity,input,{id,now,cloud}) {
  requireThat(roleFor(db,identity)==='owner','Owner access required',403);
  const ids=input.publicIds;
  requireThat(input.confirm==='DELETE' && Array.isArray(ids) && ids.length>0 && ids.length<=MAX_BATCH &&
    ids.every(managedPublicId) && new Set(ids.map(assetKey)).size===ids.length,'Confirm and select 1–20 Sunny Store images');
  const referenced=imageReferenceKeys(db,cloud);
  db.imageDeletion??={}; const state=db.imageDeletion;
  state.assets??={};
  requireThat(!state.lastAttempt || now-state.lastAttempt>=10000,'Wait 10 seconds before deleting again',429);
  const eligible=[], blocked=[], alreadyDeleted=[];
  for(const publicId of ids) {
    const key=assetKey(publicId), old=state.assets[key];
    if(referenced.has(key) || (old?.status==='pending' && now-old.at<LEASE)){blocked.push(publicId);continue;}
    if(old?.status==='deleted'){alreadyDeleted.push(publicId);continue;}
    // Quarantine first. Remove only library references, never product images.
    // On ambiguous provider failure keep the reservation; retry is safe.
    const entries=old?.entries || {};
    for(const [entryId,entry] of Object.entries(db.imageLibrary||{})){
      if(matches(entry.url,key)){entries[entryId]=entry;delete db.imageLibrary[entryId];}
    }
    state.assets[key]={status:'pending',at:now,operation:id,entries};
    eligible.push(publicId);
  }
  state.lastAttempt=now;
  return {eligible,blocked,alreadyDeleted};
}
export function finishDeletion(db,operation,outcomes,now) {
  const assets=db.imageDeletion?.assets||{};
  for(const [publicId,success] of Object.entries(outcomes)){
    const key=assetKey(publicId), old=assets[key];
    if(old?.operation!==operation || old.status!=='pending')continue;
    assets[key]=success ? {status:'deleted',at:now} : {...old,status:'retry',at:now};
  }
  db.signals??={};db.signals.staff=operation;
}
