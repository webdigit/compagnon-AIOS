import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash as nodeHash } from 'node:crypto';
import { createHash } from '../src/shims/crypto.js';
import path from '../src/shims/path.js';
import { host, nodeError } from '../src/host.js';
import { fingerprint } from '../../decision-format.mjs';

test('empreinte SHA-256 identique à node:crypto (reçus d’accord)', () => {
  for (const text of ['', 'Décision é à ç — 🙂', 'x'.repeat(100000)]) {
    assert.equal(createHash('sha256').update(text).digest('hex'), nodeHash('sha256').update(text).digest('hex'));
    assert.equal(createHash('sha256').update(text).digest('hex'), fingerprint(text));
  }
});

test('chemins selon la plateforme de l’utilisateur', () => {
  host.platform = 'win32';
  assert.equal(path.join('C:\\Users\\JC', 'Claude', 'Alice'), 'C:\\Users\\JC\\Claude\\Alice');
  assert.equal(path.resolve('C:\\a\\b', '..', 'c'), 'C:\\a\\c');
  assert.equal(path.dirname('C:\\a\\b'), 'C:\\a'); assert.equal(path.sep, '\\'); assert.equal(path.delimiter, ';');
  assert.ok(path.isAbsolute('C:/a')); assert.ok(!path.isAbsolute('a\\b'));
  host.platform = 'darwin';
  assert.equal(path.join('/Users/jc', 'Claude'), '/Users/jc/Claude'); assert.equal(path.sep, '/');
});

test('erreurs de l’API desktop converties en codes Node', () => {
  assert.equal(nodeError(Error('ENOENT: no such file')).code, 'ENOENT');
  assert.equal(nodeError(Error('EEXIST: exists')).code, 'EEXIST');
  assert.equal(nodeError(Error('boom')).code, undefined);
});
