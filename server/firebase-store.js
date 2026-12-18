import { mutate, requireThat, roleFor } from './store.js';

// Simple customer writes touch only the necessary records. Multi-location
// updates publish the change marker atomically with the data.
async function customerWrite(db, identity, action, input, context) {
  requireThat(roleFor({}, identity) === 'customer', 'Access denied', 403);
  const uid = identity.uid;
  const state = {};
  if (action === 'favourite') {
    requireThat(typeof input.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id) &&
      !['constructor', 'prototype', '__proto__'].includes(input.id), 'Unknown product');
    const product = await db.child('products/' + input.id).get();
    state.products = Object.fromEntries([[input.id, product.val()]]);
  }
  const result = mutate(state, identity, action, input, context);
  const updates = { ['signals/customers/' + uid]: context.id };
  if (action === 'favourite') {
    updates['favourites/' + uid + '/' + input.id] = input.enabled === true ? input.id : null;
  } else {
    updates['customers/' + uid] = state.customers[uid];
    updates['signals/staff'] = context.id;
  }
  await db.update(updates);
  return result;
}

export async function transact(db, identity, action, input, context) {
  if (action === 'favourite' || action === 'saveProfile') {
    return customerWrite(db, identity, action, input, context);
  }
  return transactState(db, working => mutate(working,identity,action,input,context));
}

export async function transactState(db, apply) {
  let result, rejection;
  const update = await db.transaction(
    (current) => {
      const working = structuredClone(current || {});
      try {
        result = apply(working);
        rejection = undefined;
        return working;
      } catch (error) {
        // Writing back the unchanged value allows a retry if the SDK's initial
        // local snapshot is empty or stale.
        rejection = error;
        return current;
      }
    },
    undefined,
    false,
  );
  if (rejection) throw rejection;
  if (!update.committed) throw Error('Database transaction did not commit');
  return result;
}
