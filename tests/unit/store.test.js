import { describe, it, expect } from 'vitest';
import { mutate, catalog, dashboard } from '../../server/store.js';
import { matches, quantityForBudget } from '../../public/js/search.js';
const customer = { uid: 'buyer', provider: 'anonymous' },
  admin = { uid: 'staff', provider: 'password' },
  owner = { uid: 'owner', provider: 'password' };
function fixture() {
  let state = { shopSettings: { rounding: 5 }, userRoles: { staff: 'admin', owner: 'owner' } },
    sequence = 0;
  function apply(identity, action, input) {
    const copy = structuredClone(state);
    const result = mutate(copy, identity, action, input, { id: 'event-' + ++sequence, now: 1796127249000 });
    state = copy;
    return result;
  }
  apply(owner, 'category', { id: 'pantry', name: 'Pantry', position: 1, enabled: true });
  apply(owner, 'product', {
    id: 'rice',
    name: 'Basmati rice',
    category: 'pantry',
    enabled: true,
    variants: [
      {
        id: 'loose',
        label: 'Loose',
        type: 'loose',
        price: 8000,
        shared: true,
        min: 50,
        stock: 10000,
        enabled: true,
      },
      {
        id: 'bag',
        label: '1 kg',
        type: 'packaged',
        price: 9000,
        shared: true,
        grams: 1000,
        stock: 0,
        enabled: true,
      },
    ],
  });
  const lines = [
    { product: 'rice', variant: 'loose', quantity: 500 },
    { product: 'rice', variant: 'bag', quantity: 1 },
  ];
  const place = (more = {}) =>
    apply(customer, 'place', {
      name: 'Test Buyer',
      phone: '9999999999',
      consent: true,
      requestId: 'first',
      lines,
      fulfilment: 'pickup',
      payment: 'cash',
      ...more,
    });
  return { apply, place, lines, state: () => state };
}
describe('order rules', () => {
  it('places an idempotent order, applies current prices and scopes customer history', () => {
    const f = fixture(),
      order = f.place();
    expect(f.place()).toEqual(order);
    expect(f.state().orders[order.id].subtotal).toBe(13000);
    expect(f.state().inventory['rice:bulk']).toBeUndefined();
    expect(dashboard(f.state(), { uid: 'other', provider: 'anonymous' }).orders).toEqual([]);
    expect(catalog(f.state()).products[0].variants[0]).not.toHaveProperty('shared');
    expect(catalog(f.state())).not.toHaveProperty('inventory');
  });
  it('requires the delivery subtotal, confirmation and radius verification', () => {
    const f = fixture();
    expect(() => f.place({ fulfilment: 'delivery', address: 'Test address' })).toThrow('₹500');
    const lines = [{ product: 'rice', variant: 'loose', quantity: 6500 }];
    const { id } = f.place({ fulfilment: 'delivery', address: 'Test address', lines });
    f.apply(owner, 'revise', { id, lines, deliveryFee: 5000, reason: 'Distance' });
    const proposal = f.state().orders[id].proposal.id;
    expect(() => f.apply(customer, 'confirm', { id, proposal: 'old' })).toThrow('no longer current');
    f.apply(customer, 'confirm', { id, proposal });
    expect(() => f.apply(owner, 'accept', { id })).toThrow('10 km');
    f.apply(owner, 'accept', { id, radiusVerified: true });
    expect(f.state().orders[id].total).toBe(57000);
    expect(f.state().inventory['rice:bulk']).toBeUndefined();
  });
  it('accepts without stock and preserves legacy inventory when cancelling', () => {
    const f = fixture(), { id } = f.place();
    f.apply(owner, 'bulk', { changes: [{ product: 'rice', variant: 'bag', mode: 'set', quantity: 0 }] });
    const before = structuredClone(f.state().inventory);
    f.apply(owner, 'accept', { id });
    expect(f.state().orders[id].status).toBe('accepted');
    expect(() => f.apply(owner, 'accept', { id })).toThrow('pending');
    expect(() => f.apply(customer, 'cancel', { id })).toThrow('pending');
    f.apply(owner, 'status', { id, status: 'completed' });
    expect(f.state().inventory).toEqual(before);
  });
  it('does not require customer approval for an unchanged order', () => {
    const f = fixture(), { id } = f.place();
    expect(() => f.apply(owner, 'revise', { id, lines: f.lines, deliveryFee: 0 })).toThrow('No order changes');
    f.apply(owner, 'accept', { id });
    expect(f.state().orders[id].status).toBe('accepted');
  });
  it('creates products without stock and assigns category position automatically', () => {
    const f = fixture();
    f.apply(owner, 'category', { id: 'snacks', name: 'Snacks' });
    f.apply(owner, 'product', { id: 'chips', name: 'Chips', category: 'snacks', enabled: true,
      variants: [{ id: 'small', label: '50 g', type: 'packaged', price: 1000, enabled: true }] });
    expect(f.state().categories.snacks.position).toBe(2);
    expect(f.state().products.chips.variants.small.min).toBe(1);
    expect(f.state().inventory['chips:small']).toBeUndefined();
  });
  it('records completed order value once and supports authorised anonymization', () => {
    const f = fixture(),
      { id } = f.place();
    f.apply(customer, 'requestDeletion', {});
    expect(() => f.apply(owner, 'processDeletion', { uid: 'buyer' })).toThrow('active');
    f.apply(owner, 'accept', { id });
    expect(() => f.apply(owner, 'status', { id, status: 'preparing' })).toThrow('transition');
    f.apply(owner, 'status', { id, status: 'completed' });
    expect(() => f.apply(owner, 'status', { id, status: 'completed' })).toThrow('transition');
    expect(Object.values(f.state().dailyAnalytics)[0]).toMatchObject({ count: 1, value: 13000 });
    expect(() => f.apply(admin, 'processDeletion', { uid: 'buyer' })).toThrow('Access denied');
    f.apply(owner, 'processDeletion', { uid: 'buyer' });
    expect(f.state().orders[id]).not.toHaveProperty('phone');
    expect(f.state().orders[id].lines).toHaveLength(2);
    expect(f.state()).not.toHaveProperty('activityLogs');
  });
  it('enforces staff and owner permissions', () => {
    const f = fixture();
    expect(() => f.apply(customer, 'bulk', {})).toThrow('Access denied');
    expect(() => f.apply(admin, 'settings', { accepting: false })).toThrow('Access denied');
    expect(() => f.apply(owner, 'manageAdmin', { uid: 'other', enabled: true })).toThrow();
    expect(() => f.apply(admin, 'accept', { id: 'missing' })).toThrow('Access denied');
    expect(() => dashboard(f.state(), admin)).toThrow();
    expect(dashboard(f.state(), owner)).not.toHaveProperty('activityLogs');
    expect(f.state()).not.toHaveProperty('activityLogs');
  });
});
it('finds Hindi, Hinglish and misspellings and rounds a budget down to a weight step', () => {
  const product = { name: 'Basmati Rice' };
  for (const query of ['चावल', 'chawal', 'rce', 'rice']) expect(matches(product, query)).toBe(true);
  expect(matches(product, 'riice')).toBe(true);
  expect(matches(product, 'milk')).toBe(false);
  expect(quantityForBudget(1234, 8000, 5)).toBe(150);
});

it('saves only the authenticated anonymous customer profile with consent', () => {
  const f = fixture();
  const data = { name: 'Buyer', phone: '9999999999', address: 'Example', consent: true, uid: 'other' };
  expect(() => f.apply(owner, 'saveProfile', data)).toThrow('Access denied');
  expect(() => f.apply(customer, 'saveProfile', { ...data, consent: false })).toThrow('privacy');
  f.apply(customer, 'saveProfile', data);
  expect(dashboard(f.state(), customer).profile.name).toBe('Buyer');
  expect(dashboard(f.state(), { uid: 'other', provider: 'anonymous' }).profile).toBeUndefined();
});

describe('owner product visibility and permanent deletion', () => {
  it('hides and shows a product without changing its sizes or stored favourites', () => {
    const f = fixture();
    f.apply(customer, 'favourite', { id:'rice', enabled:true });
    const original = structuredClone(f.state().products.rice.variants);
    f.apply(owner,'productState',{id:'rice',mode:'hide'});
    expect(catalog(f.state()).products).toEqual([]);
    expect(f.state().products.rice.variants).toEqual(original);
    expect(f.state().favourites.buyer.rice).toBe('rice');
    expect(() => f.place()).toThrow('no longer available');
    f.apply(owner,'productState',{id:'rice',mode:'show'});
    expect(catalog(f.state()).products[0].id).toBe('rice');
    expect(f.state().products.rice.variants).toEqual(original);
  });
  it('requires owner and explicit confirmation, preserves orders and removes catalogue references', () => {
    const f = fixture(), {id} = f.place();
    const original = structuredClone(f.state().orders[id]);
    f.apply(customer,'favourite',{id:'rice',enabled:true});
    f.state().inventory['rice:bulk'] = 5;
    f.state().inventory['other:bulk'] = 10;
    for (const identity of [customer,admin])
      expect(() => f.apply(identity,'productState',{id:'rice',mode:'purge',confirmPermanent:true})).toThrow('Access denied');
    expect(() => f.apply(owner,'productState',{id:'rice',mode:'purge'})).toThrow('Confirm permanent');
    expect(f.state().products.rice).toBeDefined();
    f.apply(owner,'productState',{id:'rice',mode:'purge',confirmPermanent:true});
    expect(f.state().products.rice).toBeUndefined();
    expect(f.state().favourites.buyer.rice).toBeUndefined();
    expect(f.state().inventory).toEqual({'other:bulk':10});
    expect(f.state().orders[id]).toEqual(original);
    expect(catalog(f.state()).products).toEqual([]);
    expect(() => f.place({requestId:'another'})).toThrow('no longer available');
    expect(() => f.apply(owner,'product',{id:'rice',editExisting:true})).toThrow('no longer exists');
    expect(() => f.apply(owner,'productState',{id:'rice',mode:'show'})).toThrow('Invalid product operation');
    f.apply(owner,'accept',{id});
    f.apply(owner,'status',{id,status:'completed'});
    expect(f.state().orders[id].lines).toEqual(original.lines);
    expect(Object.values(f.state().dailyAnalytics)[0].products.rice.name).toBe('Basmati rice');
  });
  it('keeps old cached delete requests non-destructive and allows legacy hidden products to show', () => {
    const f = fixture();
    f.apply(owner,'productState',{id:'rice',mode:'delete'});
    expect(f.state().products.rice.deleted).toBe(true);
    expect(catalog(f.state()).products).toEqual([]);
    f.apply(owner,'productState',{id:'rice',mode:'show'});
    expect(f.state().products.rice.deleted).toBe(false);
    expect(catalog(f.state()).products[0].id).toBe('rice');
  });
});


describe('customer storefront view', () => {
  it('defaults to catalogue and only allows owner to persist supported views without changing products', () => {
    const f = fixture();
    expect(catalog(f.state()).settings.customerProductView).toBe('catalogue');
    expect(catalog({...f.state(),shopSettings:{customerProductView:'invalid'}}).settings.customerProductView).toBe('catalogue');
    const before = structuredClone(f.state().products);
    expect(() => f.apply(customer,'settings',{customerProductView:'individual'})).toThrow('Access denied');
    expect(() => f.apply(owner,'settings',{customerProductView:'grid'})).toThrow('Invalid customer product view');
    f.apply(owner,'settings',{customerProductView:'individual'});
    expect(catalog(f.state()).settings.customerProductView).toBe('individual');
    expect(dashboard(f.state(),customer).customerProductView).toBe('individual');
    expect(dashboard(f.state(),owner).shopSettings.customerProductView).toBe('individual');
    f.apply(owner,'settings',{hours:'Test hours'});
    expect(catalog(f.state()).settings.customerProductView).toBe('individual');
    expect(f.state().products).toEqual(before);
    expect(catalog(f.state()).products[0].variants).toHaveLength(2);
    f.apply(owner,'settings',{customerProductView:'catalogue'});
    expect(catalog(f.state()).settings.customerProductView).toBe('catalogue');
    expect(f.state().products).toEqual(before);
  });
});
