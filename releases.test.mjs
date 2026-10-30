import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, updateStatus, createReleaseChecker } from './releases.mjs';
test('versions : comparaison numérique et aucune mise à jour pour une version égale ou supérieure', () => {
  assert.equal(compareVersions('0.9.0', '0.41.0'), -1);
  assert.equal(updateStatus('0.41.0', { version: '0.41.0' }), 'current');
  assert.equal(updateStatus('0.42.0', { version: '0.41.0' }), 'ahead');
  assert.equal(updateStatus('0.40.0', { version: '0.41.0' }), 'available');
  assert.equal(updateStatus(null, { version: '0.41.0' }), 'unknown-version');
  assert.equal(updateStatus('0.41.0', { version: null, error: 'offline' }), 'unverified');
});
test('versions : sélection stable, pagination, cache et actualisation forcée', async () => {
  let calls = 0;
  const check = createReleaseChecker(async url => {
    calls++;
    const tags = url.endsWith('page=1') ? Array.from({ length: 100 }, () => ({ name: 'v0.9.0' })) : [{ name: 'v0.41.0' }, { name: 'v0.42.0-beta.1' }];
    return { ok: true, json: async () => tags };
  });
  assert.equal((await check()).version, '0.41.0'); await check(); assert.equal(calls, 2);
  await check(true); assert.equal(calls, 4);
});
test('versions : un échec ne conserve pas une ancienne confirmation', async () => {
  let offline = false;
  const check = createReleaseChecker(async () => { if (offline) throw Error('offline'); return { ok: true, json: async () => [{ name: 'v0.41.0' }] }; });
  await check(); offline = true;
  assert.equal((await check(true)).version, null);
});
