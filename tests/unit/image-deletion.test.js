import {describe,it} from 'vitest';
import assert from 'node:assert/strict';
import {reserveDeletion,finishDeletion} from '../../server/image-deletion.js';
import {deleteCloudinaryAssets,listCloudinaryAssets} from '../../server/cloudinary-assets.js';
import {mutate,catalog} from '../../server/store.js';
import {imagePublicId} from '../../public/js/images.js';
const cloud='test',owner={uid:'owner',provider:'password'},customer={uid:'buyer',provider:'anonymous'};
const a='sunny-store/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='sunny-store/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',c='sunny-store/cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const url=id=>'https://res.cloudinary.com/test/image/upload/v1/'+id+'.webp';
const ctx={id:'event',now:100000,cloud};
const input=(...ids)=>({publicIds:ids,confirm:'DELETE'});
const base=()=>({userRoles:{owner:'owner'},products:{},categories:{det:{id:'det',name:'Detergents',position:1,enabled:true}},shopSettings:{},imageLibrary:{}});
const product=(id,name,images=[])=>({id,name,category:'det',images,enabled:true,variants:[{id:'v',label:'1 kg',type:'packaged',price:100,enabled:true}]});
describe('secure image deletion',()=>{
  it('requires owner, explicit confirmation and exact app-generated asset IDs',()=>{
    const db=base();
    assert.throws(()=>reserveDeletion(db,customer,input(a),ctx),/Owner access/);
    assert.throws(()=>reserveDeletion(db,owner,{publicIds:[a]},ctx),/Confirm/);
    assert.throws(()=>reserveDeletion(db,owner,input('unrelated/image'),ctx),/Confirm/);
    assert.throws(()=>reserveDeletion(db,owner,input(a,a),ctx),/Confirm/);
    assert.equal(imagePublicId(url(a)),a);
  });
  it('protects manual and automatically matched references, disabled/deleted products, aliases and logo',()=>{
    const db=base();
    db.products.one={...product('one','Ariel',[]),variants:{v:{enabled:true}},deleted:true};
    db.imageLibrary.one={id:'one',category:'det',name:'Ariel',url:url(a)};
    db.products.two={...product('two','Tide',[url(b).replace('/v1/','/w_100/v1/')]),enabled:false};
    db.shopSettings.logo=url(c);
    const r=reserveDeletion(db,owner,input(a,b,c),ctx);
    assert.deepEqual(r.eligible,[]);assert.deepEqual(r.blocked,[a,b,c]);
  });
  it('reserves unused assets, removes matching reusable refs and rejects racing assignment or restore',()=>{
    const db=base();db.imageLibrary.one={id:'one',category:'det',name:'Ariel',url:url(a)};
    const r=reserveDeletion(db,owner,input(a,b),ctx);
    assert.deepEqual(r.eligible,[a,b]);assert.deepEqual(db.imageLibrary,{});
    assert.throws(()=>mutate(db,owner,'product',product('one','Ariel',[url(a)]),ctx),/Cloudinary images/);
    assert.throws(()=>mutate(db,owner,'imageLibrary',{entries:[{name:'Ariel',category:'det',url:url(a)}]},ctx),/Invalid library image/);
    assert.throws(()=>mutate(db,owner,'settings',{logo:url(a)},ctx),/Invalid logo/);
    assert.throws(()=>mutate(db,owner,'restore',{confirm:'RESTORE',backup:{version:1,state:{products:{one:product('one','Ariel',[url(a)])}}}},ctx),/deleted or pending/);
    assert.throws(()=>reserveDeletion(db,owner,input(c),{...ctx,now:ctx.now+1000}),/Wait/);
    const race=reserveDeletion(db,owner,input(a),{...ctx,id:'second',now:ctx.now+10001});
    assert.deepEqual(race.blocked,[a]);
    finishDeletion(db,ctx.id,{[a]:true,[b]:false},ctx.now+11000);
    assert.equal(db.imageDeletion.assets[a.split('/')[1]].status,'deleted');
    const retry=reserveDeletion(db,owner,input(a,b),{...ctx,id:'retry',now:ctx.now+21000});
    assert.deepEqual(retry.alreadyDeleted,[a]);assert.deepEqual(retry.eligible,[b]);
    finishDeletion(db,ctx.id,{[b]:true},ctx.now+22000);
    assert.equal(db.imageDeletion.assets[b.split('/')[1]].status,'pending');
  });
  it('sends only explicit IDs to Cloudinary, maps partial results, keeps credentials server-side',async()=>{
    const env={CLOUDINARY_CLOUD_NAME:cloud,CLOUDINARY_API_KEY:'test-key',CLOUDINARY_API_SECRET:'test-secret'};
    const result=await deleteCloudinaryAssets(env,[a,b],async(endpoint,opts)=>{
      assert.equal(opts.method,'DELETE');assert.deepEqual(endpoint.searchParams.getAll('public_ids[]'),[a,b]);
      assert.equal(endpoint.searchParams.has('prefix'),false);assert.equal(endpoint.searchParams.has('all'),false);
      assert.ok(opts.headers.Authorization.startsWith('Basic '));
      return {ok:true,json:async()=>({deleted:{[a]:'deleted',[b]:'error'}})};
    });
    assert.deepEqual(result,{[a]:true,[b]:false});
    const assets=await listCloudinaryAssets(env,'cursor',async(endpoint,opts)=>{
      assert.equal(opts.method,'GET');assert.equal(endpoint.searchParams.get('prefix'),'sunny-store/');assert.equal(endpoint.searchParams.get('next_cursor'),'cursor');
      return {ok:true,json:async()=>({resources:[{public_id:a,format:'webp'},{public_id:'unrelated/image'}],next_cursor:'next'})};
    });
    assert.equal(assets.assets.length,1);assert.equal(assets.assets[0].publicId,a);assert.equal(assets.next,'next');
  });
});
