import { createHmac } from 'node:crypto';

// Fixed one-minute windows. A single transaction per request, outside /store
// so counters never enter customer backups or contend with order transactions.
export const DEFAULT_LIMITS = Object.freeze({
  catalog: 120, dashboard: 60, staffPage: 60, orderHistory: 40, place: 10, favourite: 90,
  saveProfile: 15, upload: 30, backup: 3, restore: 2, mutation: 40, read: 60,
});
export function bucketFor(action, method) {
  return Object.hasOwn(DEFAULT_LIMITS, action) ? action : method === 'GET' ? 'read' : 'mutation';
}
export function counterKey(secret, subject, bucket) {
  return createHmac('sha256', secret).update(bucket + '\0' + subject).digest('hex');
}
export function nextCounter(current, now, limit) {
  const window = Math.floor(now / 60000);
  const count = current?.window === window && Number.isSafeInteger(current.count) && current.count >= 0 ? current.count : 0;
  return count >= limit ? undefined : { window, count: count + 1 };
}
export class RateLimitError extends Error {
  constructor(now) {
    super('Too many requests. Please wait a moment and try again.');
    this.status = 429;
    this.retryAfter = Math.max(1, Math.ceil((60000 - now % 60000) / 1000));
  }
}
export async function enforceLimit(root, { secret, subject, action, method, now = Date.now(), overrides = {} }) {
  // Explicit configuration required; do not store raw UIDs or IP addresses.
  if (!secret || !subject) return;
  const bucket = bucketFor(action, method), configured = overrides[bucket];
  const limit = Number.isSafeInteger(configured) && configured > 0 && configured <= 10000 ? configured : DEFAULT_LIMITS[bucket];
  const result = await root.child('sunnyRateLimits/' + counterKey(secret, subject, bucket))
    .transaction(current => nextCounter(current, now, limit), undefined, false);
  if (!result.committed) throw new RateLimitError(now);
}
