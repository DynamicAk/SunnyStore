import { mutate } from './store.js';
export async function transact(db, identity, action, input, context) {
  let result, rejection;
  const update = await db.transaction(
    (current) => {
      const working = structuredClone(current || {});
      try {
        result = mutate(working, identity, action, input, context);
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
