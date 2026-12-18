import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { catalog, dashboard, mutate } from '../../server/store.js';
import { imageName, imageResolver } from '../../server/image-manager.js';
const cloud = 'test-cloud';
const url = name => 'https://res.cloudinary.com/' + cloud + '/image/upload/' + name + '.webp';
const owner = {uid:'owner',provider:'password'}, customer = {uid:'customer',provider:'anonymous'};
function fixture(){
  const db={userRoles:{owner:'owner'},categories:{det:{id:'det',name:'Detergents',enabled:true,position:1},other:{id:'other',name:'Other',enabled:true,position:2}},products:{}};
  let i=0;
  const apply=(action,input,identity=owner)=>mutate(db,identity,action,input,{id:'event'+(++i),now:1,cloud});
  const product=(id,name,images=[],category='det')=>apply('product',{id,name,category,images,enabled:true,variants:[{id:'v',type:'packaged',label:'500g',price:1000,enabled:true}]});
  const resolved=id=>catalog(db,cloud).products.find(p=>p.id===id).images;
  return {db,apply,product,resolved};
}
describe('smart images',()=>{
  it('normalizes size tokens without removing product or brand differences',()=>{
    assert.equal(imageName('Surf Excel 500g'),'surf excel');
    assert.equal(imageName('SURF-EXCEL-1-kg'),'surf excel');
    assert.notEqual(imageName('Ghadi Smart Matic 1kg'),imageName('Ghadi 1kg'));
    assert.notEqual(imageName('Colgate Max Fresh 100 g'),imageName('Colgate 100 g'));
  });
  it('reuses existing product images including for CSV imports, without copying URLs into manual fields',()=>{
    const f=fixture();
    f.product('one','Surf Excel 500g',[url('surf')]);
    f.product('two','Surf Excel 1kg');
    assert.deepEqual(f.resolved('two'),[url('surf')]);
    f.apply('importProducts',{rows:[{name:'Surf Excel 3kg',category:'Detergents',type:'packaged',size:'3kg',price:'100'}]});
    const imported=Object.values(f.db.products).find(p=>p.name==='Surf Excel 3kg');
    assert.deepEqual(imported.images,[]);
    assert.deepEqual(f.resolved(imported.id),[url('surf')]);
    f.apply('productState',{id:'one',mode:'delete'});
    assert.deepEqual(f.resolved('two'),[url('surf')]);
  });
  it('prefers manual images, then registered library, then category, then generic',()=>{
    const f=fixture();
    f.product('one','Ariel',[url('manual')]); f.product('two','Ariel 1kg'); f.product('three','Tide'); f.product('four','Tide',[],'other');
    f.apply('categoryImage',{category:'det',url:url('category')});
    f.apply('imageLibrary',{entries:[{name:'Ariel',category:'det',url:url('library')}]});
    assert.deepEqual(f.resolved('one'),[url('manual')]);
    assert.deepEqual(f.resolved('two'),[url('library')]);
    assert.deepEqual(f.resolved('three'),[url('category')]);
    assert.deepEqual(f.resolved('four'),[]);
    const data=dashboard(f.db,owner,cloud);
    assert.deepEqual(data.products.two.images,[]);
    assert.deepEqual(data.products.two.displayImages,[url('library')]);
    assert.equal(data.products.two.imageSource,'library');
    assert.equal(catalog(f.db,cloud).imageLibrary,undefined);
    assert.equal(dashboard(f.db,customer,cloud).imageLibrary,undefined);
    f.apply('category',{id:'det',name:'Laundry'});
    assert.deepEqual(f.resolved('three'),[url('category')]);
    f.product('two','Ariel 1kg',[url('override')]);
    f.apply('imageLibrary',{entries:[{name:'Ariel',category:'det',url:url('new')}]});
    assert.deepEqual(f.resolved('two'),[url('override')]);
    f.product('two','Ariel 1kg',[]);
    assert.deepEqual(f.resolved('two'),[url('new')]);
  });
  it('does not match conflicting product photos, other categories or different brands',()=>{
    const f=fixture();
    f.product('one','Ghadi 500g',[url('a')]);f.product('two','Ghadi 1kg',[url('b')]);
    f.product('three','Ghadi 3kg');f.product('four','Ghadi Smart Matic');f.product('five','Ghadi 3kg',[],'other');
    assert.deepEqual(f.resolved('three'),[]);assert.deepEqual(f.resolved('four'),[]);assert.deepEqual(f.resolved('five'),[]);
  });
  it('restricts library writes to owners and the configured Cloudinary account',()=>{
    const f=fixture();
    assert.throws(()=>f.apply('imageLibrary',{entries:[{name:'Ariel',category:'det',url:url('a')}]},customer),/Access denied/);
    assert.throws(()=>f.apply('imageLibrary',{entries:[{name:'Ariel',category:'det',url:'https://example.com/a.webp'}]}),/Invalid library image/);
    assert.throws(()=>f.apply('categoryImage',{category:'det',url:'https://res.cloudinary.com/wrong/image/upload/a.webp'}),/Invalid category image/);
    assert.deepEqual(imageResolver({products:{},imageLibrary:{}},cloud)({name:'X',category:'det'}).images,[]);
  });
});
