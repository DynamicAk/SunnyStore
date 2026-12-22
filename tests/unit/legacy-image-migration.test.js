import {describe,it} from 'vitest';
import assert from 'node:assert/strict';
import {migrateLegacyImages,reserveRetiredAssets,finishRetiredAssets} from '../../server/legacy-image-migration.js';
import {destroyRetiredAsset} from '../../server/retired-image-cleanup.js';
import {catalog, mutate, dashboard} from '../../server/store.js';
const cloud='test', owner={uid:'owner',provider:'password'};
const id=n=>'sunny-store/'+n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const url=n=>'https://res.cloudinary.com/test/image/upload/v1/'+id(n)+'.webp';
const product=(name,images=[],extra={})=>({id:name,name,category:'det',images,enabled:true,variants:{v:{id:'v',label:'1 kg',type:'packaged',price:100,enabled:true}},...extra});
const entry=(name,n)=>({name,category:'det',url:url(n)});
const fixture=()=>({userRoles:{owner:'owner'},categories:{det:{id:'det',name:'Detergents',enabled:true,position:1}},products:{one:product('Ariel 500g',[url('a')]),two:product('Ariel 1kg'),three:product('Tide',[],{deleted:true}),four:product('Ghadi',[url('d')],{enabled:false})},imageLibrary:{one:entry('Ariel','b'),two:entry('Tide','c'),three:entry('Unused','e'),four:entry('Logo','f'),five:entry('Hidden','d'),six:entry('Manual','a')},shopSettings:{logo:url('f')}});
const ctx={cloud,id:'event',now:100000};
describe('retire image library',()=>{
  it('materializes existing matched, manual and hidden references before deleting registrations',()=>{
    const db=fixture();
    assert.equal(catalog(db,cloud).products.find(p=>p.name==='Ariel 1kg').images[0],url('b'));
    assert.equal(migrateLegacyImages(db,cloud),true);
    assert.deepEqual(db.products.one.images,[url('a')]);
    assert.deepEqual(db.products.two.images,[url('b')]);
    assert.deepEqual(db.products.three.images,[url('c')]);
    assert.deepEqual(db.products.four.images,[url('d')]);
    assert.equal(db.imageLibrary,undefined);
    assert.deepEqual(Object.values(db.imageMigration.pending),[id('e')]);
    assert.equal(migrateLegacyImages(db,cloud),false);
    assert.equal(dashboard(db,owner,cloud).imageLibrary,undefined);
  });
  it('stops new-product and CSV matching; keeps manual images and validation',()=>{
    const db=fixture();migrateLegacyImages(db,cloud);
    mutate(db,owner,'product',{...product('Ariel 3kg'),id:'new',variants:[{id:'v',label:'3 kg',type:'packaged',price:100,enabled:true}]},ctx);
    assert.deepEqual(catalog(db,cloud).products.find(p=>p.id==='new').images,[]);
    mutate(db,owner,'importProducts',{rows:[{name:'Ariel 5kg',category:'Detergents',type:'packaged',size:'5 kg',price:'100'}]},ctx);
    assert.deepEqual(catalog(db,cloud).products.find(p=>p.name==='Ariel 5kg').images,[]);
    assert.throws(()=>mutate(db,owner,'product',{...product('Another',['https://example.com/bad']),variants:[{id:'v',label:'1 kg',type:'packaged',price:100,enabled:true}]},ctx),/Cloudinary images/);
    assert.throws(()=>mutate(db,owner,'imageLibrary',{},ctx));
  });
  it('blocks retiring assets from assignment and safely retries failed provider deletion',()=>{
    const db=fixture();migrateLegacyImages(db,cloud);
    assert.throws(()=>mutate(db,owner,'settings',{logo:url('e')},ctx),/Invalid logo/);
    assert.deepEqual(reserveRetiredAssets(db,'op',100000),[id('e')]);
    assert.deepEqual(reserveRetiredAssets(db,'race',100001),[]);
    finishRetiredAssets(db,'op',{[id('e')]:false},100001);
    assert.deepEqual(reserveRetiredAssets(db,'retry',170000),[id('e')]);
    finishRetiredAssets(db,'retry',{[id('e')]:true},170001);
    assert.deepEqual(db.imageMigration.pending,{});
  });
  it('rechecks asset references, preserves unknown uploads and does not use folder deletion',async()=>{
    const db=fixture();migrateLegacyImages(db,cloud);
    db.products.extra=product('new',[url('e')]);
    assert.deepEqual(reserveRetiredAssets(db,'op',100000),[]);
    const env={CLOUDINARY_CLOUD_NAME:cloud,CLOUDINARY_API_KEY:'test-key',CLOUDINARY_API_SECRET:'test-secret'};
    assert.equal(await destroyRetiredAsset(env,id('e'),async(endpoint,opts)=>{
      assert.ok(endpoint.endsWith('/image/destroy'));
      assert.equal(opts.method,'POST');assert.equal(opts.body.get('public_id'),id('e'));assert.equal(opts.body.get('invalidate'),'true');assert.ok(opts.body.get('signature'));assert.equal(opts.body.has('prefix'),false);
      return {ok:true,json:async()=>({result:'ok'})};
    }),true);
    assert.equal(await destroyRetiredAsset(env,'unrelated/image',async()=>{throw Error('unexpected call');}),false);
    assert.equal(await destroyRetiredAsset(env,id('e'),async()=>({ok:false})),false);
  });
});

it('queues only unreferenced managed product images on permanent deletion, not on hide',()=>{
  const db=fixture();migrateLegacyImages(db,cloud);
  db.products.one.images=[url('a'),url('d'),url('f')];
  db.products.extra=product('Unknown',['https://res.cloudinary.com/test/image/upload/unknown.webp']);
  mutate(db,owner,'productState',{id:'one',mode:'hide'},ctx);
  assert.deepEqual(Object.values(db.imageMigration.pending),[id('e')]);
  mutate(db,owner,'productState',{id:'one',mode:'purge',confirmPermanent:true},ctx);
  assert.equal(db.products.one,undefined);
  assert.deepEqual(new Set(Object.values(db.imageMigration.pending)),new Set([id('e'),id('a')]));
  assert.throws(()=>mutate(db,owner,'settings',{logo:url('a')},ctx),/Invalid logo/);
  mutate(db,owner,'productState',{id:'extra',mode:'purge',confirmPermanent:true},ctx);
  assert.deepEqual(new Set(Object.values(db.imageMigration.pending)),new Set([id('e'),id('a')]));
  assert.deepEqual(new Set(reserveRetiredAssets(db,'purge-op',200000)),new Set([id('e'),id('a')]));
});
