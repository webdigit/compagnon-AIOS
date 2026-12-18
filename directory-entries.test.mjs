import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { entryKind } from './directory-entries.mjs';

// readdir de Windows annonce « lien » pour un dossier en nuage (point d'analyse) :
// on simule cette entrée et on vérifie que lstat tranche.
const asLink = name => ({ name, isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false });
const plain = (name, dir) => ({ name, isSymbolicLink: () => false, isDirectory: () => dir, isFile: () => !dir });

test('un dossier annoncé comme lien mais réel (Drive, OneDrive) compte comme dossier', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-entries-'));
  try {
    await mkdir(path.join(root, 'Compagnon'));
    await writeFile(path.join(root, 'note.md'), 'x');
    assert.equal(await entryKind(root, asLink('Compagnon')), 'directory');
    assert.equal(await entryKind(root, asLink('note.md')), 'file');
    assert.equal(await entryKind(root, plain('Compagnon', true)), 'directory');
    assert.equal(await entryKind(root, asLink('absent')), 'link');
    if (process.platform !== 'win32') {
      await symlink(path.join(root, 'Compagnon'), path.join(root, 'raccourci'));
      assert.equal(await entryKind(root, asLink('raccourci')), 'link');
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
