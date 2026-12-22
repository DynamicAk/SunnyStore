import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { mutate } from '../../server/store.js';
import { parseProductCSV, errorCSV } from '../../public/js/product-csv.js';

const owner = { uid:'owner', provider:'password' };
const image = name => 'https://res.cloudinary.com/demo/image/upload/' + name + '.webp';
const row = (patch = {}) => ({ name:'Aashirvaad Atta', category:'Flour', type:'packaged', size:'5 kg', price:'260', ...patch });
function fixture() {
  const db = {
    userRoles:{owner:'owner'}, imageMigration:{complete:true},
    categories:{ flour:{id:'flour', name:'Flour', enabled:true}, pantry:{id:'pantry', name:'Pantry', enabled:true} },
    products:{},
  };
  let seq = 0;
  const run = (rows, identity=owner) => mutate(db, identity, 'importProducts', { rows }, {id:'csv-'+ ++seq, now:1, cloud:'demo'});
  return {db,run};
}
describe('Product CSV import', () => {
  it('adds products and variants, then skips an identical repeat import', () => {
    const {db,run} = fixture();
    const rows = [row({image:image('atta')}), row({size:'10 kg',price:'510',image:image('atta')})];
    const first = run(rows);
    assert.deepEqual([first.added,first.updated,first.unchanged,first.rejected,first.newProducts,first.newVariants], [2,0,0,0,1,1]);
    const before = structuredClone(db.products);
    const repeat = run(rows);
    assert.deepEqual([repeat.added,repeat.updated,repeat.unchanged,repeat.rejected], [0,0,2,0]);
    assert.deepEqual(db.products,before);
  });
  it('updates a matching variant, preserves IDs, extra fields and empty optional data', () => {
    const {db,run} = fixture();
    run([row({offer:'240',description:'Old description',image:image('atta')}),row({size:'1 kg',price:'60'})]);
    const p = Object.values(db.products)[0];
    p.keywords = 'wheat'; p.enabled = false; p.images.push(image('detail'));
    const v = Object.values(p.variants)[0]; v.enabled = false;
    const result = run([row({name:'  aashirvaad   atta ',size:'5kg',price:'250'})]);
    assert.equal(result.updated,1);
    const after = db.products[p.id];
    assert.equal(after.variants[v.id].price,25000);
    assert.equal(after.variants[v.id].offer,24000);
    assert.equal(after.variants[v.id].enabled,false);
    assert.equal(after.enabled,false);
    assert.equal(after.keywords,'wheat');
    assert.equal(after.description,'Old description');
    assert.deepEqual(after.images,[image('atta'),image('detail')]);
    assert.equal(Object.keys(after.variants).length,2);
  });
  it('allows an explicit image change, rename, category move and packaged size edit using IDs', () => {
    const {db,run} = fixture();
    run([row({image:image('atta')})]);
    const p = Object.values(db.products)[0], v = Object.values(p.variants)[0];
    p.images.push(image('detail'));
    const result = run([row({productId:p.id, variantId:v.id, name:'Whole Wheat Atta', category:'Pantry', size:'6 kg', price:'300',image:image('new')})]);
    assert.equal(result.updated,1);
    const after = db.products[p.id];
    assert.equal(after.category,'pantry');
    assert.equal(after.name,'Whole Wheat Atta');
    assert.equal(after.variants[v.id].label,'6 kg');
    assert.deepEqual(after.images,[image('new'),image('detail')]);
    assert.equal(Object.keys(db.products).length,1);
  });
  it('adds a new size on an existing product, leaves unmatched sizes and rejects conflicting duplicate rows', () => {
    const {db,run} = fixture();
    run([row()]);
    const result = run([row({size:'10 kg',price:'500'}),row({size:'10kg',price:'501'}),row({size:'10 kg',price:'500'})]);
    assert.deepEqual([result.added,result.newVariants,result.unchanged,result.rejected],[1,1,1,1]);
    assert.match(result.errors[0].reason,/duplicate/i);
    assert.equal(Object.keys(Object.values(db.products)[0].variants).length,2);
  });
  it('returns exact row indexes and reasons without applying rejected changes', () => {
    const {db,run} = fixture();
    const result = run([row({price:'0'}),row({size:''}),row({category:'Missing'}),row({image:'https://example.test/no.png'}),row()]);
    assert.deepEqual(result.errors.map(e=>e.index),[0,1,2,3]);
    assert.match(result.errors[0].reason,/price/i);
    assert.match(result.errors[1].reason,/size/i);
    assert.match(result.errors[2].reason,/category/i);
    assert.match(result.errors[3].reason,/image/i);
    assert.equal(result.added,1);
    assert.equal(Object.keys(db.products).length,1);
  });
  it('rejects stale and wrong IDs or category moves, but updates legacy hidden products', () => {
    const {db,run} = fixture();
    run([row()]);
    const p = Object.values(db.products)[0];
    const result = run([row({productId:'unknown'}),row({productId:p.id,variantId:'unknown'}),row({category:'Pantry'})]);
    assert.equal(result.rejected,3);
    assert.equal(Object.keys(db.products).length,1);
    p.deleted = true;
    assert.equal(run([row({price:'270'})]).updated,1);
    assert.equal(db.products[p.id].enabled,false);
    assert.equal(db.products[p.id].deleted,false);
    mutate(db,owner,'productState',{id:p.id,mode:'purge',confirmPermanent:true},{id:'remove',now:2,cloud:'demo'});
    assert.match(run([row({productId:p.id})]).errors[0].reason,/Unknown product ID/);
    assert.equal(run([row()]).added,1);
    assert.notEqual(Object.values(db.products)[0].id,p.id);
  });
  it('preserves loose variant identity and minimum weight and clears an offer above the new price', () => {
    const {db,run} = fixture();
    run([row({type:'loose',size:'kg',price:'60',offer:'50',min:'100'})]);
    const p = Object.values(db.products)[0], v = Object.values(p.variants)[0];
    assert.equal(run([row({type:'loose',size:'1kg',price:'40'})]).updated,1);
    assert.equal(db.products[p.id].variants[v.id].min,100);
    assert.equal(db.products[p.id].variants[v.id].offer,null);
    assert.equal(Object.keys(db.products[p.id].variants).length,1);
  });
  it('blocks customer imports', () => {
    const {run} = fixture();
    assert.throws(()=>run([row()],{uid:'buyer',provider:'anonymous'}),/Access denied/);
  });
});

describe('CSV parsing and error downloads',()=>{
  it('retains physical source line numbers, malformed rows, unknown columns and raw values',()=>{
    const parsed = parseProductCSV('Product Name,Category,Type,Size,Price,Note\r\n"First\nItem",Flour,packaged,1 kg,20,"original, note"\r\n\r\nSecond,Flour,packaged,1 kg,0,=1+1\r\nBroken,Flour,packaged,1 kg\r\n');
    assert.deepEqual(parsed.records.map(r=>r.line),[2,5,6]);
    assert.equal(parsed.records[0].data.name,'First\nItem');
    assert.equal(parsed.records[2].reason,'Expected 6 columns, found 4');
    const errors = [{record:parsed.records[1],reason:'Invalid price'},{record:parsed.records[2],reason:parsed.records[2].reason}];
    const report = errorCSV(parsed.header, errors);
    assert.match(report,/"'=1\+1"/);
    assert.match(report,/"5","Invalid price"/);
    assert.match(report,/"Broken,Flour,packaged,1 kg"/);
    const retry = parseProductCSV(report);
    assert.equal(retry.records.length,2);
    assert.equal(retry.records[0].data.name,'Second');
    assert.equal(retry.records[1].data.price,'');
  });
  it('rejects bad quoting and parses optional stable IDs and image URLs',()=>{
    const parsed = parseProductCSV('name,category,type,weight,price,imageUrl,Product ID,Variant ID\nGood,Flour,packaged,5 kg,260,'+image('atta')+',p1,v1\nBad"Name,Flour,packaged,5 kg,260,,,');
    assert.equal(parsed.records[0].data.productId,'p1');
    assert.equal(parsed.records[0].data.variantId,'v1');
    assert.equal(parsed.records[0].data.image,image('atta'));
    assert.equal(parsed.records[1].reason,'Malformed CSV quoting');
  });
});
