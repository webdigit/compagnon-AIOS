import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { instructionsText, noyauName } from './instructions.mjs';

async function agent(noyau, local) {
  const dir = await mkdtemp(path.join(tmpdir(), 'aios-instr-'));
  await mkdir(path.join(dir, 'ai-memory'));
  if (noyau !== null) await writeFile(path.join(dir, 'ai-memory', 'NOYAU-instructions-projet.md'), noyau);
  if (local !== null) await writeFile(path.join(dir, 'ai-memory', 'noyau-local.md'), local);
  return dir;
}
const NOYAU = '> avertissement\n\n# NOYAU : Mode d\'emploi exécutoire de Lyra\n\nRègles.\n\n[fin de NOYAU-instructions-projet.md]\n';
const LOCAL = '# Spécificités de cette instance\n\nRien.\n\n[fin de noyau-local.md]\n\n';

test('le nom vient du NOYAU rempli, jamais du gabarit', () => {
  assert.equal(noyauName(NOYAU), 'Lyra');
  assert.equal(noyauName('# NOYAU : Mode d\'emploi exécutoire de <NOM DE L\'AGENT>'), null);
});

test('les Instructions complètes : NOYAU puis spécificités, les deux marqueurs en place', async () => {
  const dir = await agent(NOYAU, LOCAL);
  try {
    const text = await instructionsText(dir, 'full');
    assert.ok(text.startsWith('> avertissement'));
    assert.ok(text.indexOf('[fin de NOYAU-instructions-projet.md]') < text.indexOf('# Spécificités'));
    assert.ok(text.endsWith('[fin de noyau-local.md]\n'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('rien n’est copié sans les marqueurs, ou depuis le gabarit vide', async () => {
  for (const [noyau, local, error] of [
    [NOYAU.replace('[fin de NOYAU-instructions-projet.md]', ''), LOCAL, /ne finit pas par \[fin de NOYAU/],
    [NOYAU, LOCAL.replace('[fin de noyau-local.md]', 'suite'), /noyau-local\.md ne finit pas/],
    [NOYAU.replace('Lyra', '<NOM DE L\'AGENT>'), LOCAL, /gabarit/],
    [NOYAU, null, /noyau-local\.md est introuvable/]
  ]) {
    const dir = await agent(noyau, local);
    try { await assert.rejects(instructionsText(dir, 'full'), error); }
    finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('le pointeur porte le nom et le chemin, et demande de lire les fichiers', async () => {
  const dir = await agent(NOYAU, LOCAL);
  try {
    const text = await instructionsText(dir, 'pointer', 'Autre nom');
    assert.ok(text.startsWith('# Lyra\n'));
    assert.ok(text.includes('`' + path.resolve(dir) + '`'));
    assert.ok(text.includes('ai-memory/noyau-local.md') && text.includes('ne travaille pas'));
    assert.ok(!/<[A-Z][^>]*>/.test(text), 'aucun trou entre chevrons');
  } finally { await rm(dir, { recursive: true, force: true }); }
  const bare = await agent(null, null);
  try { assert.ok((await instructionsText(bare, 'pointer', 'Nova')).startsWith('# Nova\n')); }
  finally { await rm(bare, { recursive: true, force: true }); }
  await assert.rejects(instructionsText('/x', 'autre'), /non reconnue/);
});
