import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSheet, fetchRemoteRows } from '../src/lib/sheets.js';

const realFetch = globalThis.fetch;

function stubFetch(fn) {
  globalThis.fetch = fn;
}

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('fetchRemoteRows returns clean rows with ok:true', async () => {
  let url = '';
  stubFetch(async (u) => {
    url = u;
    return { ok: true, json: async () => ([
      { name: '  Juan  ', time: '2026-05-05T08:00:00.000Z', device: 'PC-1' },
      { name: '', time: '2026-05-05T08:00:00.000Z' },
      { name: 'NoTime' },
    ]) };
  });
  const res = await fetchRemoteRows('https://x/exec', 's3cret');
  assert.equal(res.ok, true);
  assert.equal(url, 'https://x/exec?token=s3cret');
  assert.deepEqual(res.rows, [{ name: '  Juan  ', time: '2026-05-05T08:00:00.000Z', device: 'PC-1', webinar: '' }]);
});

test('fetchRemoteRows appends the token with & when the URL already has a query', async () => {
  let url = '';
  stubFetch(async (u) => {
    url = u;
    return { ok: true, json: async () => [] };
  });
  assert.equal((await fetchRemoteRows('https://x/exec?foo=1', 'a b')).ok, true);
  assert.equal(url, 'https://x/exec?foo=1&token=a%20b');
});

test('fetchRemoteRows never throws and reports ok:false offline or without a token', async () => {
  stubFetch(async () => { throw new Error('offline'); });
  assert.deepEqual(await fetchRemoteRows('https://x/exec', 'tok'), { rows: [], ok: false });
  assert.deepEqual(await fetchRemoteRows('', 'tok'), { rows: [], ok: false });
  assert.deepEqual(await fetchRemoteRows('https://x/exec', ''), { rows: [], ok: false });
});

test('fetchRemoteRows treats the unauthorized JSON reply as failure', async () => {
  stubFetch(async () => ({ ok: true, json: async () => ({ ok: false, error: 'unauthorized' }) }));
  assert.deepEqual(await fetchRemoteRows('https://x/exec', 'wrong'), { rows: [], ok: false });
});

test('clearSheet POSTs action=clear with the token and reads the cleared flag', async () => {
  let url = '';
  let opts = null;
  stubFetch(async (u, o) => {
    url = u;
    opts = o;
    return { ok: true, json: async () => ({ ok: true, cleared: true }) };
  });
  assert.deepEqual(await clearSheet('https://x/exec', 's3cret'), { ok: true });
  assert.equal(url, 'https://x/exec');
  assert.equal(opts.method, 'POST');
  assert.deepEqual(JSON.parse(opts.body), { token: 's3cret', action: 'clear' });
});

test('clearSheet reports ok:false when the sheet refuses or there is no token', async () => {
  stubFetch(async () => ({ ok: true, json: async () => ({}) }));
  assert.deepEqual(await clearSheet('https://x/exec', 'tok'), { ok: false });
  stubFetch(async () => { throw new Error('offline'); });
  assert.deepEqual(await clearSheet('https://x/exec', 'tok'), { ok: false });
  assert.deepEqual(await clearSheet('https://x/exec', ''), { ok: false });
});
