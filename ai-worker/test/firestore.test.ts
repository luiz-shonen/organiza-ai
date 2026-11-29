import { describe, expect, it } from 'vitest';
import { Firestore } from '../src/firestore';

/**
 * Like Cloudflare's own fetch: called as a method of another object, it throws "Illegal
 * invocation". A plain test function never does, which hid every failed read in production.
 */
function strictFetch(this: unknown, _input: RequestInfo | URL): Promise<Response> {
  if (this !== undefined && this !== globalThis) {
    return Promise.reject(new TypeError('Illegal invocation'));
  }
  return Promise.resolve(new Response('{}', { status: 404 }));
}

describe('Firestore', () => {
  it('calls fetch on its own, as Cloudflare requires', async () => {
    const db = new Firestore('organiza-ai-3416f', 'token', strictFetch as typeof fetch);
    await expect(db.get('events/nao-existe')).resolves.toBeNull();
    await expect(db.commit([])).resolves.toBe(404);
  });
});
