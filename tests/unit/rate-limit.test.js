import { describe, it, expect } from 'vitest';
import { bucketFor, counterKey, nextCounter, enforceLimit } from '../../server/rate-limit.js';

describe('rate limiting', () => {
  it('resets the window and refuses requests at the limit', () => {
    expect(nextCounter(null, 120001, 2)).toEqual({window:2,count:1});
    expect(nextCounter({window:2,count:1}, 120001, 2)).toEqual({window:2,count:2});
    expect(nextCounter({window:2,count:2}, 120001, 2)).toBeUndefined();
    expect(nextCounter({window:2,count:2}, 180001, 2)).toEqual({window:3,count:1});
  });
  it('uses separate opaque keys and bounded buckets', () => {
    expect(counterKey('secret','uid:example','place')).toMatch(/^[a-f0-9]{64}$/);
    expect(counterKey('secret','uid:example','place')).not.toBe(counterKey('secret','uid:example','upload'));
    expect(bucketFor('unknown','POST')).toBe('mutation');
  });
  it('allows one request and returns retry information when exhausted', async () => {
    let current;
    const root = { child: () => ({transaction: async fn => {
      const next = fn(current);
      if (next === undefined) return {committed:false};
      current = next; return {committed:true};
    }}) };
    const args = {secret:'test',subject:'uid:test',action:'place',method:'POST',now:120001,overrides:{place:1}};
    await enforceLimit(root,args);
    await expect(enforceLimit(root,args)).rejects.toMatchObject({status:429,retryAfter:60});
  });
});
