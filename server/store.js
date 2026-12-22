import { safeImage, imageAvailable } from './product-images.js';
import { legacyResolver, migrateLegacyImages, retireProductImages } from './legacy-image-migration.js';
export class StoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function requireThat(condition, message, status) {
  if (!condition) throw new StoreError(message, status);
}
export const DEFAULTS = {
  name: 'Sunny Store',
  location: 'Kirari Suleman Nagar, Delhi',
  hours: '7 AM – 10 PM',
  accepting: true,
  delivery: true,
  pickup: true,
  rounding: 5,
  customerProductView: 'catalogue',
};
export const customerProductView = settings => settings?.customerProductView === 'individual' ? 'individual' : 'catalogue';
const staff = (role) => role === 'owner';
const items = (value) => Object.values(value || {});
const clean = (value, max = 200) =>
  String(value ?? '')
    .trim()
    .slice(0, max);
const categoryName = value => clean(value, 80).replace(/\s+/g, ' ').toLowerCase();
const defaultCategories = ['Grains & Pulses','Flour & Rice','Dairy','Oil & Ghee','Spices & Masala','Snacks & Biscuits','Beverages','Breakfast & Packaged Food','Sugar & Salt','Personal Care','Cleaning & Detergents','Household Essentials','Fruits & Vegetables'];
function withOther(categories) {
  const result = { ...categories };
  const existing = items(result).find(c => categoryName(c.name) === 'other');
  const id = existing?.id || (result.other ? 'default-other' : 'other');
  result[id] = { ...existing, id, name: 'Other', position: 9999, enabled: true };
  return result;
}
const integer = (value, min, max = 100000000) => Number.isSafeInteger(value) && value >= min && value <= max;
const key = (value) =>
  typeof value === 'string' &&
  /^[a-zA-Z0-9_-]{1,128}$/.test(value) &&
  !['constructor', 'prototype', '__proto__'].includes(value);
const day = (now) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
const selected = (object, fields) =>
  Object.fromEntries(
    fields.filter((field) => object?.[field] !== undefined).map((field) => [field, object[field]]),
  );
const active = ['pending', 'revision', 'accepted', 'preparing', 'ready', 'out_for_delivery'];
const next = {
  accepted: ['completed'],
  preparing: ['completed'],
  ready: ['completed'],
  out_for_delivery: ['completed'],
};
const fields = [
  'products',
  'categories',
  'inventory',
  'orders',
  'customers',
  'customerOrders',
  'orderRevisions',
  'inventoryTransactions',
  'dailyAnalytics',
  'deletionRequests',
  'idempotencyKeys',
  'userRoles',
  'favourites',
];
export function roleFor(db, identity) {
  return identity?.provider === 'password' && db.userRoles?.[identity.uid] === 'owner'
    ? db.userRoles[identity.uid]
    : identity?.provider === 'anonymous'
      ? 'customer'
      : 'guest';
}
export function catalog(db, cloud) {
  const legacy = db.imageMigration?.complete ? null : legacyResolver(db, cloud);
  const resolveImage = p => legacy ? legacy(p).images : (Array.isArray(p.images) ? p.images.filter(url => imageAvailable(db,url) && (cloud ? safeImage(url,cloud) : typeof url === 'string')) : []);
  const settings = {
    ...DEFAULTS,
    ...selected(db.shopSettings, [
      'name',
      'location',
      'hours',
      'accepting',
      'delivery',
      'pickup',
      'rounding',
      'phone',
      'whatsapp',
      'upi',
      'announcement',
      'logo',
    ]),
  };
  settings.customerProductView = customerProductView(db.shopSettings);
  const categories = items(withOther(db.categories))
    .filter((c) => c.enabled)
    .sort((a, b) => a.position - b.position).map(({image,...category})=>category);
  const enabled = new Set(categories.map((c) => c.id));
  const products = items(db.products)
    .filter((p) => p.enabled && !p.deleted && enabled.has(p.category))
    .map((p) => { return {
      ...selected(p, ['id', 'name', 'category', 'keywords', 'description']),
      images: resolveImage(p),
      variants: items(p.variants)
        .filter((v) => v.enabled)
        .map((v) => selected(v, ['id', 'label', 'type', 'price', 'offer', 'min'])),
    }; })
    .filter((p) => p.variants.length);
  return { settings, categories, products };
}
export function dashboard(db, identity, cloud) {
  const role = roleFor(db, identity);
  if (role === 'customer')
    return {
      role,
      customerProductView: customerProductView(db.shopSettings),
      profile: db.customers?.[identity.uid],
      orders: items(db.customerOrders?.[identity.uid])
        .map((id) => db.orders?.[id])
        .filter(Boolean),
      favourites: items(db.favourites?.[identity.uid]),
    };
  requireThat(staff(role), 'Staff access required', 403);
  const data = selected(db, [
    'orders',
    'customers',
    'categories',
    'products',
      'inventory',
    'inventoryTransactions',
    'dailyAnalytics',
    'shopSettings',
  ]);
  return {
    role,
    ...data,
    categories: Object.fromEntries(Object.entries(withOther(db.categories)).map(([id,{image,...category}])=>[id,category])),
    ...(role === 'owner' ? selected(db, ['deletionRequests']) : {}),
  };
}
function quote(db, lines, revision = false) {
  requireThat(Array.isArray(lines) && lines.length && lines.length <= 60, 'Choose between 1 and 60 items');
  const picks = new Map();
  for (const line of lines) {
    requireThat(key(line.product) && key(line.variant), 'Invalid product selection');
    const product = db.products[line.product],
      variant = product?.variants?.[line.variant];
    requireThat(
      product?.enabled && !product.deleted && db.categories[product.category]?.enabled && variant?.enabled,
      'An item is no longer available',
      409,
    );
    const loose = variant.type === 'loose',
      id = product.id + '/' + variant.id;
    const unitPrice =
      revision && line.unitPrice !== undefined ? line.unitPrice : (variant.offer ?? variant.price);
    requireThat(
      integer(unitPrice, 1) && integer(line.quantity, 1, loose ? 1000000 : 999),
      'Invalid item price or quantity',
    );
    const prior = picks.get(id);
    requireThat(!prior || prior.unitPrice === unitPrice, 'Each item must have one price');
    const quantity = (prior?.quantity || 0) + line.quantity;
    requireThat(
      integer(quantity, loose ? variant.min || 1 : 1, loose ? 1000000 : 999) &&
        (!loose || quantity % (db.shopSettings.rounding || 5) === 0),
      'Invalid weight or quantity',
    );
    picks.set(id, {
      product: product.id,
      variant: variant.id,
      name: product.name,
      label: variant.label,
      unitPrice,
      quantity,
      type: variant.type,
      stock: product.id + ':' + (variant.shared ? 'bulk' : variant.id),
      units: quantity * (variant.shared ? variant.grams : 1),
      total: loose ? Math.round((unitPrice * quantity) / 1000) : unitPrice * quantity,
    });
  }
  const result = [...picks.values()];
  requireThat(
    result.every((l) => l.total > 0),
    'Item total must be positive',
  );
  return { lines: result, subtotal: result.reduce((sum, l) => sum + l.total, 0) };
}
export function mutate(db, identity, action, input, { id, now, cloud }) {
  db.shopSettings = { ...DEFAULTS, ...db.shopSettings };
  for (const field of fields) db[field] ??= {};
  const role = roleFor(db, identity),
    uid = identity.uid;
  const customer = ['place', 'confirm', 'cancel', 'favourite', 'requestDeletion', 'saveProfile'].includes(action);
  const owner = ['settings', 'processDeletion', 'restore'].includes(action);
  requireThat(customer ? role === 'customer' : owner ? role === 'owner' : staff(role), 'Access denied', 403);
  if (role === 'owner' && ['category','product','importProducts','importCsv'].includes(action)) db.categories = withOther(db.categories);
  if (role === 'owner' && !db.imageMigration?.complete) migrateLegacyImages(db, cloud);
  let record,
    customerNotice,
    result = { ok: true };
  const signal = (target, staffChanged = true) => {
    db.signals ??= {};
    if (staffChanged) db.signals.staff = id;
    if (target) (db.signals.customers ??= {})[target] = id;
  };
  if (action === 'saveProfile') {
    const name = clean(input.name, 80);
    const phone = clean(input.phone, 24).replace(/[ ()-]/g, '');
    const address = clean(input.address, 400);
    requireThat(name && /^\+?\d{10,15}$/.test(phone) && input.consent === true,
      'Enter valid contact details and accept the privacy notice');
    db.customers[uid] = { name, phone, address, consentAt: now };
    signal(uid);
    return result;
  }
  if (action === 'place') {
    requireThat(key(input.requestId), 'Missing submission key');
    const requests = (db.idempotencyKeys[uid] ??= {});
    if (Object.hasOwn(requests, input.requestId)) return { id: requests[input.requestId] };
    const settings = db.shopSettings;
    requireThat(
      settings.accepting && ['delivery', 'pickup'].includes(input.fulfilment) && settings[input.fulfilment],
      'This order option is currently unavailable',
      409,
    );
    const name = clean(input.name, 80),
      phone = clean(input.phone, 24).replace(/[ ()-]/g, ''),
      address = input.fulfilment === 'delivery' ? clean(input.address, 400) : '';
    requireThat(
      name &&
        /^\+?\d{10,15}$/.test(phone) &&
        (input.fulfilment === 'pickup' || address) &&
        input.consent === true,
      'Enter your contact details and accept the privacy notice',
    );
    requireThat(['cash', 'upi'].includes(input.payment), 'Select a payment method');
    const preferred = clean(input.preferred, 16);
    requireThat(
      !preferred ||
        (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(preferred) && Date.parse(preferred + '+05:30') > now),
      'Choose a future preferred time',
    );
    const priced = quote(db, input.lines);
    requireThat(
      input.fulfilment !== 'delivery' || priced.subtotal >= 50000,
      'Delivery requires a ₹500 product subtotal',
    );
    const profile = { name, phone, address: address || db.customers[uid]?.address || '', consentAt: now };
    db.customers[uid] = profile;
    db.orders[id] = {
      id,
      uid,
      name,
      phone,
      address,
      ...priced,
      deliveryFee: 0,
      total: priced.subtotal,
      fulfilment: input.fulfilment,
      payment: input.payment,
      preferred,
      instructions: clean(input.instructions, 500),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    (db.customerOrders[uid] ??= {})[id] = id;
    requests[input.requestId] = id;
    signal(uid);
    return { id };
  }
  if (action === 'favourite') {
    requireThat(key(input.id) && (input.enabled !== true || db.products[input.id]), 'Unknown product');
    const saved = (db.favourites[uid] ??= {});
    if (input.enabled === true) saved[input.id] = input.id;
    else delete saved[input.id];
    signal(uid, false);
    return result;
  }
  if (action === 'requestDeletion') {
    requireThat(db.deletionRequests[uid]?.status !== 'pending', 'A request is already pending', 409);
    db.deletionRequests[uid] = { uid, status: 'pending', at: now };
    signal(uid);
    return result;
  }
  if (action === 'processDeletion') {
    requireThat(key(input.uid) && db.deletionRequests[input.uid]?.status === 'pending', 'No pending request');
    const target = input.uid;
    requireThat(
      !items(db.orders).some((o) => o.uid === target && active.includes(o.status)),
      'Resolve active orders before removing customer information',
      409,
    );
    for (const order of items(db.orders).filter((o) => o.uid === target)) {
      for (const field of ['uid', 'name', 'phone', 'address', 'instructions', 'preferred'])
        delete order[field];
    }
    delete db.customers[target];
    delete db.customerOrders[target];
    delete db.favourites[target];
    delete db.idempotencyKeys[target];
    db.deletionRequests[target] = { uid: target, status: 'processed', at: now };
    record = target;
    customerNotice = target;
  } else if (action === 'settings') {
    if (input.customerProductView !== undefined) {
      requireThat(['catalogue', 'individual'].includes(input.customerProductView), 'Invalid customer product view');
      db.shopSettings.customerProductView = input.customerProductView;
    }
    for (const field of ['name', 'location', 'hours', 'phone', 'whatsapp', 'upi', 'announcement'])
      if (input[field] !== undefined)
        db.shopSettings[field] = clean(input[field], field === 'announcement' ? 300 : 100);
    for (const field of ['accepting', 'delivery', 'pickup'])
      if (typeof input[field] === 'boolean') db.shopSettings[field] = input[field];
    if (input.rounding !== undefined) {
      requireThat([1, 5, 10].includes(input.rounding), 'Invalid rounding');
      db.shopSettings.rounding = input.rounding;
    }
    if (input.logo !== undefined) {
      requireThat(input.logo === '' || (safeImage(input.logo, cloud) && imageAvailable(db,input.logo)), 'Invalid logo URL');
      db.shopSettings.logo = input.logo;
    }
  } else if (action === 'category') {
    const other = items(db.categories).find(c => categoryName(c.name) === 'other');
    const nextPosition = () => Math.min(9998, Math.max(-1, ...items(db.categories).filter(c => c.id !== other.id).map(c => c.position || 0)) + 1);
    if (input.operation === 'defaults') {
      defaultCategories.forEach((name, index) => {
        if (!items(db.categories).some(c => categoryName(c.name) === categoryName(name))) {
          const record = id + '-category-' + index;
          db.categories[record] = { id: record, name, position: nextPosition(), enabled: true };
        }
      });
    } else if (input.operation === 'delete') {
      record = input.id;
      requireThat(key(record) && db.categories[record] && record !== other.id, 'Cannot delete this category');
      for (const product of items(db.products)) if (product.category === record) product.category = other.id;
      delete db.categories[record];
    } else {
      record = input.id || id;
      const name = clean(input.name, 80).replace(/\s+/g, ' ');
      const previous = db.categories[record];
      const position = input.position ?? previous?.position ?? nextPosition();
      requireThat(key(record) && name && integer(position, 0, 9999), 'Invalid category');
      requireThat(record !== other.id, 'Other is a permanent category');
      requireThat(!items(db.categories).some(c => c.id !== record && categoryName(c.name) === categoryName(name)), 'Category already exists', 409);
      db.categories[record] = { ...previous, id: record, name, position, enabled: input.enabled === undefined ? (previous?.enabled ?? true) : input.enabled === true };
    }
  } else if (action === 'product') {
    record = input.id || id;
    if (input.editExisting === true)
      requireThat(key(input.id) && Object.hasOwn(db.products, input.id), 'Product no longer exists', 404);
    const name = clean(input.name, 100);
    requireThat(
      key(record) && name && key(input.category) && db.categories[input.category],
      'Invalid product or category',
    );
    requireThat(
      Array.isArray(input.variants) && input.variants.length > 0 && input.variants.length <= 20,
      'Add one to twenty variants',
    );
    const images = input.images ?? db.products[record]?.images ?? [];
    requireThat(
      Array.isArray(images) && images.length <= 3 && images.every((url) => safeImage(url, cloud) && imageAvailable(db,url)),
      'Use up to three Cloudinary images',
    );
    const variants = {};
    for (const variant of input.variants) {
      requireThat(
        key(variant.id) &&
          !variants[variant.id] &&
          variant.id !== 'bulk' &&
          ['loose', 'packaged'].includes(variant.type) &&
          clean(variant.label, 70) &&
          integer(variant.price, 1),
        'Invalid variant',
      );
      requireThat(variant.offer == null || integer(variant.offer, 1, variant.price), 'Invalid offer price');
      const shared = variant.shared === true,
        loose = variant.type === 'loose',
        grams = loose ? 1 : variant.grams;
      requireThat(
        !shared || integer(grams, 1, 1000000),
        'Enter the package weight in grams for shared stock',
      );
      const min = loose ? variant.min || 1 : 1;
      requireThat(integer(min, 1, 1000000), 'Invalid minimum weight');
      variants[variant.id] = {
        id: variant.id,
        label: clean(variant.label, 70),
        type: variant.type,
        price: variant.price,
        offer: variant.offer ?? null,
        enabled: variant.enabled === true,
        shared,
        grams: grams || 1,
        min,
      };

    }
    db.products[record] = {
      id: record,
      name,
      category: input.category,
      description: clean(input.description, 1500),
      keywords: clean(input.keywords, 500),
      images,
      enabled: input.enabled === true,
      deleted: input.editExisting === true ? false : db.products[record]?.deleted === true,
      variants,
    };
  } else if (action === 'importProducts') {
    requireThat(Array.isArray(input.rows) && input.rows.length <= 500, 'Import up to 500 rows at a time');
    const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    const validText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
    const cents = value => /^\d+(?:\.\d{1,2})?$/.test(String(value ?? '').trim()) ? Math.round(Number(value) * 100) : NaN;
    // Equivalent pack labels such as "500g" and "500 g" identify the same size.
    const sizeKey = value => normalize(value).replace(/(\d)\s+(?=[a-z])/g, '$1');
    const sameSize = (variant, type, label) => variant.type === type &&
      (type === 'loose' || sizeKey(variant.label) === sizeKey(label));
    const created = new Set(), touched = new Set(), seen = new Set(), metadata = new Map();
    const errors = [];
    let added = 0, updated = 0, unchanged = 0, newProducts = 0, newVariants = 0;
    for (const [index, row] of input.rows.entries()) {
      const reject = reason => errors.push({ index, reason });
      if (!row || typeof row !== 'object' || Array.isArray(row)) { reject('Malformed CSV row'); continue; }
      const r = row, name = String(r.name ?? '').trim(), label = String(r.size ?? '').trim();
      const categories = items(db.categories).filter(c => normalize(c.name) === normalize(r.category));
      const category = categories.length === 1 ? categories[0] : null;
      const type = normalize(r.type), price = cents(r.price);
      const offerText = String(r.offer ?? '').trim(), explicitOffer = offerText ? cents(offerText) : null;
      const minText = String(r.min ?? '').trim(), explicitMin = Number(minText);
      const description = String(r.description ?? '').trim(), image = String(r.image ?? '').trim();
      const productId = String(r.productId ?? '').trim(), variantId = String(r.variantId ?? '').trim();
      if (!validText(r.name, 100)) { reject('Missing or invalid product name (maximum 100 characters)'); continue; }
      if (!category) { reject('Category does not exist or is ambiguous'); continue; }
      if (!['loose', 'packaged'].includes(type)) { reject('Type must be loose or packaged'); continue; }
      if (!validText(r.size, 70)) { reject('Missing or invalid size (maximum 70 characters)'); continue; }
      if (!integer(price, 1)) { reject('Price must be greater than zero, with at most two decimal places'); continue; }
      if (offerText && !integer(explicitOffer, 1, price)) { reject('Offer price must be greater than zero and no higher than price'); continue; }
      if (type === 'loose' && minText && !integer(explicitMin, 1, 1000000)) { reject('Invalid minimum loose weight'); continue; }
      if (description.length > 1500) { reject('Description exceeds 1500 characters'); continue; }
      if (image && (!safeImage(image, cloud) || !imageAvailable(db,image))) { reject('Invalid or unavailable Cloudinary image URL'); continue; }

      const named = items(db.products).filter(p => normalize(p.name) === normalize(name));
      const matches = named.filter(p => p.category === category.id);
      let previous;
      if (productId) {
        if (!key(productId) || !Object.hasOwn(db.products, productId)) { reject('Unknown product ID; use an exported ID or leave it blank for a new product'); continue; }
        previous = db.products[productId];
        if (matches.some(p => p.id !== productId)) { reject('Product name and category already belong to another product'); continue; }
      } else {
        if (matches.length > 1) { reject('Multiple matching products; use an exported product ID'); continue; }
        previous = matches[0];
        if (!previous && named.length) { reject('Product name exists in a different category; use its exported product ID to move it'); continue; }
      }
      const productKey = previous?.id || id + '-p' + index;
      const priorVariants = previous?.variants || {};
      const sizes = items(priorVariants).filter(v => sameSize(v, type, label));
      let priorVariant;
      if (variantId) {
        if (!previous || !key(variantId) || !Object.hasOwn(priorVariants, variantId)) { reject('Unknown variant ID for this product'); continue; }
        priorVariant = priorVariants[variantId];
        if (priorVariant.type !== type) { reject('Cannot change a variant type by CSV; edit it in the owner dashboard'); continue; }
        if (sizes.some(v => v.id !== variantId)) { reject('Size already belongs to another variant'); continue; }
      } else {
        if (sizes.length > 1) { reject('Multiple matching sizes; use an exported variant ID'); continue; }
        priorVariant = sizes[0];
      }
      if (type === 'loose' && !['1 kg','1kg','kg','loose'].includes(normalize(label)) &&
          (!priorVariant || normalize(priorVariant.label) !== normalize(label))) {
        reject('Loose products must use the 1 kg selling unit'); continue;
      }
      if (!priorVariant && items(priorVariants).length >= 20) { reject('Product already has 20 variants'); continue; }

      // Preserve product and variant IDs, flags, keywords, and unrelated legacy fields.
      // A blank optional field is not a request to erase data.
      const variantKey = priorVariant?.id || id + '-v' + index;
      const nextVariant = {
        ...(priorVariant || { id: variantKey, enabled: true, shared: false, grams: 1 }),
        label: priorVariant && (!variantId || type === 'loose') ? priorVariant.label : type === 'loose' ? '1 kg' : label,
        type, price,
        offer: offerText ? explicitOffer : (priorVariant?.offer != null && priorVariant.offer <= price ? priorVariant.offer : null),
        min: type === 'loose' ? (minText ? explicitMin : priorVariant?.min || 1) : 1,
      };
      const nextProduct = {
        ...(previous || { id: productKey, enabled: true, deleted: false, description: '', keywords: '', images: [], variants: {} }),
        name: previous && !productId ? previous.name : name, category: category.id,
        ...(previous?.deleted ? {enabled: false, deleted: false} : {}),
      };
      const priorMeta = metadata.get(productKey);
      if (priorMeta && (priorMeta.name !== normalize(nextProduct.name) || priorMeta.category !== category.id ||
          (description && priorMeta.description && description !== priorMeta.description))) {
        reject('Conflicting product details in this CSV'); continue;
      }
      if (description) nextProduct.description = description;
      if (image) {
        const images = Array.isArray(nextProduct.images) ? nextProduct.images : [];
        if (!previous || created.has(productKey)) {
          if (!images.includes(image) && images.length >= 3) { reject('A product can have at most three images'); continue; }
          nextProduct.images = [...new Set([...images, image])];
        } else {
          if (priorMeta?.image && priorMeta.image !== image) { reject('Conflicting image URLs for an existing product'); continue; }
          if (images[0] !== image) nextProduct.images = [image, ...images.slice(1).filter(u => u !== image)].slice(0, 3);
        }
      }
      // Compare effective values, including null/missing offers (Firebase omits nulls).
      const variantChanged = !priorVariant || nextVariant.label !== priorVariant.label || nextVariant.price !== priorVariant.price ||
        (nextVariant.offer ?? null) !== (priorVariant.offer ?? null) || nextVariant.min !== (priorVariant.min ?? 1);
      const productChanged = !previous || nextProduct.name !== previous.name || nextProduct.category !== previous.category ||
        nextProduct.enabled !== previous.enabled || nextProduct.deleted !== previous.deleted ||
        (nextProduct.description ?? '') !== (previous.description ?? '') ||
        JSON.stringify(nextProduct.images || []) !== JSON.stringify(previous.images || []);
      const rowKey = productKey + '/' + variantKey;
      if (seen.has(rowKey) && (variantChanged || productChanged)) { reject('Conflicting duplicate variant row in this CSV'); continue; }
      if (!variantChanged && !productChanged) {
        unchanged++;
      } else {
        if (variantChanged) nextProduct.variants = { ...priorVariants, [variantKey]: nextVariant };
        db.products[productKey] = nextProduct;
        touched.add(productKey);
        if (!previous) { created.add(productKey); newProducts++; added++; }
        else if (!priorVariant) { newVariants++; added++; }
        else updated++;
      }
      seen.add(rowKey);
      metadata.set(productKey, { name: normalize(nextProduct.name), category: category.id,
        description: description || priorMeta?.description, image: image || priorMeta?.image });
    }
    result = { added, updated, unchanged, rejected: errors.length, errors, newProducts, newVariants,
      imported: added + updated, discarded: errors.length, products: touched.size };
  } else if (action === 'productState') {
    record = input.id;
    requireThat(
      key(record) && Object.hasOwn(db.products, record) && ['hide', 'show', 'purge', 'delete', 'recover'].includes(input.mode),
      'Invalid product operation',
    );
    const product = db.products[record];
    if (input.mode === 'purge') {
      requireThat(input.confirmPermanent === true, 'Confirm permanent product deletion');
      delete db.products[record];
      // Historical order lines and analytics are snapshots, not catalogue references.
      for (const stock of Object.keys(db.inventory))
        if (stock.startsWith(record + ':')) delete db.inventory[stock];
      for (const favourites of items(db.favourites))
        if (favourites && typeof favourites === 'object') delete favourites[record];
      retireProductImages(db, product.images, cloud, now);
    } else if (input.mode === 'hide' || input.mode === 'show') {
      product.enabled = input.mode === 'show';
      product.deleted = false;
    } else {
      // Cached owner PWAs may still send the old delete mode. Never purge it.
      product.deleted = input.mode === 'delete';
    }
  } else if (action === 'bulk') {
    requireThat(
      Array.isArray(input.changes) && input.changes.length && input.changes.length <= 100,
      'Enter one to 100 updates',
    );
    for (const [index, change] of input.changes.entries()) {
      requireThat(key(change.product) && key(change.variant), 'Invalid stock or price selection');
      const variant = db.products[change.product]?.variants?.[change.variant];
      requireThat(variant, 'Unknown variant');
      if (change.price !== undefined) {
        requireThat(integer(change.price, 1), 'Invalid price');
        variant.price = change.price;
        if (variant.offer > variant.price) delete variant.offer;
      }
      if (change.quantity !== undefined) {
        const stock = change.product + ':' + (variant.shared ? 'bulk' : variant.id),
          old = db.inventory[stock] || 0;
        requireThat(
          ['add', 'reduce', 'set'].includes(change.mode) && integer(change.quantity, 0),
          'Invalid stock adjustment',
        );
        const quantity =
          change.mode === 'set'
            ? change.quantity
            : old + (change.mode === 'add' ? change.quantity : -change.quantity);
        requireThat(integer(quantity, 0), 'Stock cannot be negative');
        db.inventory[stock] = quantity;
        db.inventoryTransactions[id + '_' + index] = { changes: { [stock]: quantity - old }, at: now };
      }
    }
  } else if (action === 'restore') {
    const backup = structuredClone(input.backup);
    requireThat(
      backup?.version === 1 && backup.state && typeof backup.state === 'object',
      'Invalid Sunny Store backup',
    );
    requireThat(input.confirm === 'RESTORE', 'Enter RESTORE to confirm');
    if (!backup.state.imageMigration?.complete) migrateLegacyImages(backup.state, cloud);
    const restoredImages = [
      backup.state.shopSettings?.logo,
      ...items(backup.state.products).flatMap(p=>Object.values(p?.images||{})),
    ];
    requireThat(restoredImages.every(url=>imageAvailable(db,url)), 'Backup references a deleted or pending-deletion image', 409);
    for (const field of fields.filter((f) => f !== 'userRoles')) {
      requireThat(
        backup.state[field] === undefined || Object.getPrototypeOf(backup.state[field]) === Object.prototype,
        'Invalid backup collection',
      );
      db[field] = backup.state[field] || {};
    }
    db.shopSettings = { ...DEFAULTS, ...backup.state.shopSettings, accepting: false };
  } else {
    requireThat(key(input.id) && db.orders[input.id], 'Order not found', 404);
    const order = db.orders[input.id];
    record = order.id;
    customerNotice = order.uid;
    requireThat(!customer || order.uid === uid, 'Order not found', 404);
    if (action === 'revise') {
      requireThat(['pending', 'revision'].includes(order.status), 'This order cannot be revised', 409);
      const proposed = quote(db, input.lines, true),
        deliveryFee = order.fulfilment === 'delivery' ? input.deliveryFee : 0;
      requireThat(integer(deliveryFee, 0, 1000000), 'Invalid delivery charge');
      const signature = lines => JSON.stringify(lines.map(l => [l.product, l.variant, l.quantity, l.unitPrice]).sort((a, b) => (a[0] + '/' + a[1]).localeCompare(b[0] + '/' + b[1])));
      requireThat(signature(proposed.lines) !== signature(order.lines) || deliveryFee !== order.deliveryFee,
        'No order changes. Accept the original order directly.');
      const revision = {
        id,
        ...proposed,
        deliveryFee,
        total: proposed.subtotal + deliveryFee,
        at: now,
        reason: clean(input.reason, 300),
      };
      (db.orderRevisions[order.id] ??= {})[id] = revision;
      order.proposal = revision;
      order.status = 'revision';
    } else if (action === 'confirm') {
      requireThat(
        order.status === 'revision' && order.proposal?.id === input.proposal,
        'This proposal is no longer current',
        409,
      );
      Object.assign(order, selected(order.proposal, ['lines', 'subtotal', 'deliveryFee', 'total']));
      order.confirmedRevision = order.proposal.id;
      delete order.proposal;
      order.status = 'pending';
    } else if (action === 'accept') {
      requireThat(['pending', 'revision'].includes(order.status), 'Only pending orders can be accepted', 409);
      requireThat(
        order.fulfilment !== 'delivery' || input.radiusVerified === true,
        'Verify delivery is within 10 km',
      );
      delete order.proposal;
      order.status = 'accepted';
    } else if (action === 'reject') {
      requireThat(
        ['pending', 'revision'].includes(order.status),
        'Only unaccepted orders can be rejected',
        409,
      );
      order.status = 'rejected';
      delete order.proposal;
      order.reason = clean(input.reason, 300);
    } else if (action === 'staffCancel') {
      requireThat(
        active.includes(order.status) && !['pending', 'revision'].includes(order.status),
        'This order cannot enter cancellation',
        409,
      );
      order.cancellationRequested = true;
    } else if (action === 'cancel') {
      requireThat(['pending', 'revision'].includes(order.status), 'Only pending orders can be cancelled', 409);
      order.status = 'cancelled';
      delete order.proposal;
    } else if (action === 'resolveCancellation') {
      requireThat(order.cancellationRequested && active.includes(order.status), 'No cancellation request');
      if (input.approve === true) {
        order.status = 'cancelled';
      }
      delete order.cancellationRequested;
    } else if (action === 'status') {
      requireThat(
        next[order.status]?.includes(input.status),
        'Invalid order transition',
        409,
      );
      requireThat(
        input.status !== 'out_for_delivery' || order.fulfilment === 'delivery',
        'Pickup orders cannot be dispatched',
      );
      requireThat(
        input.status !== 'ready' || order.fulfilment === 'pickup',
        'Delivery orders must be dispatched',
      );
      order.status = input.status;
      delete order.cancellationRequested;
      if (order.status === 'completed') {
        const total = (db.dailyAnalytics[day(now)] ??= { count: 0, value: 0, products: {} });
        total.count++;
        total.value += order.total;
        for (const line of order.lines) {
          const product = (total.products[line.product] ??= { name: line.name, count: 0, value: 0 });
          product.count++;
          product.value += line.total;
        }
      }
    } else throw new StoreError('Unknown operation', 404);
    order.updatedAt = now;
  }
  signal(customerNotice);
  return result;
}
