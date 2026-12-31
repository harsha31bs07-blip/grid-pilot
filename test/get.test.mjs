import assert from 'node:assert/strict';
import test from 'node:test';
import { get } from '../src/get.js';

test('a lost request is asked again, a missing file is not', async (t) => {
  let calls = 0;
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  globalThis.fetch = async () => {
    if (++calls < 3) throw new TypeError('Failed to fetch');
    return new Response('{"a":1}');
  };
  assert.deepEqual(await get('x', 'json'), { a: 1 });
  assert.equal(calls, 3);
  calls = 0;
  globalThis.fetch = async () => (calls++, new Response('', { status: 404 }));
  await assert.rejects(get('x', 'json'), /404/);
  assert.equal(calls, 1);
});
