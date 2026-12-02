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
  apply(admin, 'category', { id: 'pantry', name: 'Pantry', position: 1, enabled: true });
  apply(admin, 'product', {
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
    f.apply(admin, 'revise', { id, lines, deliveryFee: 5000, reason: 'Distance' });
    expect(() => f.apply(admin, 'accept', { id, radiusVerified: true })).toThrow('pending');
    const proposal = f.state().orders[id].proposal.id;
    expect(() => f.apply(customer, 'confirm', { id, proposal: 'old' })).toThrow('no longer current');
    f.apply(customer, 'confirm', { id, proposal });
    expect(() => f.apply(admin, 'accept', { id })).toThrow('10 km');
    f.apply(admin, 'accept', { id, radiusVerified: true });
    expect(f.state().orders[id].total).toBe(57000);
    expect(f.state().inventory['rice:bulk']).toBeUndefined();
  });
  it('accepts without stock and preserves legacy inventory when cancelling', () => {
    const f = fixture(), { id } = f.place();
    f.apply(admin, 'bulk', { changes: [{ product: 'rice', variant: 'bag', mode: 'set', quantity: 0 }] });
    const before = structuredClone(f.state().inventory);
    f.apply(admin, 'accept', { id });
    expect(f.state().orders[id].status).toBe('accepted');
    expect(() => f.apply(admin, 'accept', { id })).toThrow('pending');
    f.apply(customer, 'cancel', { id });
    f.apply(admin, 'resolveCancellation', { id, approve: true, restoreStock: true });
    expect(f.state().inventory).toEqual(before);
    expect(() => f.apply(admin, 'resolveCancellation', { id, approve: true })).toThrow('No cancellation');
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
    f.apply(admin, 'accept', { id });
    for (const status of ['preparing', 'ready', 'completed']) f.apply(admin, 'status', { id, status });
    expect(() => f.apply(admin, 'status', { id, status: 'completed' })).toThrow('transition');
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
    f.apply(owner, 'manageAdmin', { uid: 'other', enabled: true });
    expect(() => f.apply(owner, 'manageAdmin', { uid: 'third', enabled: true })).toThrow('slots');
    expect(dashboard(f.state(), admin)).not.toHaveProperty('activityLogs');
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
  expect(() => f.apply(admin, 'saveProfile', data)).toThrow('Access denied');
  expect(() => f.apply(customer, 'saveProfile', { ...data, consent: false })).toThrow('privacy');
  f.apply(customer, 'saveProfile', data);
  expect(dashboard(f.state(), customer).profile.name).toBe('Buyer');
  expect(dashboard(f.state(), { uid: 'other', provider: 'anonymous' }).profile).toBeUndefined();
});
