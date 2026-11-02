import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { prepareMistakeProposal } from './mistake-proposal.mjs';

const open = '## M066 : Sans recommandation\nStatut : ouverte\nRègle générée : R159.\n';
const written = '## M065 : Erreur simulée\nStatut : ouverte\nRecommandation : Vérifier les preuves avant de qualifier.\n';

async function fixture(text) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-mistake-proposal-'));
  const memory = path.join(directory, 'ai-memory'); await mkdir(memory);
  await writeFile(path.join(memory, 'VERSION.md'), '| Champ | Valeur |\n|---|---|\n| Version courante | 0.43.0 |\n[fin de VERSION.md]\n');
  await writeFile(path.join(memory, 'mistakes.md'), text);
  return { directory, memory };
}

test('erreur : une analyse est préparée sans écriture quand aucune recommandation n’existe', async () => {
  const { directory, memory } = await fixture(`${written}\n${open}`);
  const before = await readFile(path.join(memory, 'mistakes.md'), 'utf8');
  const proposal = await prepareMistakeProposal([directory], directory, 'M066');
  assert.equal(proposal.mistake.sourceId, 'M066');
  assert.match(proposal.message, /R159/);
  assert.match(proposal.message, /sans aucune écriture/i);
  assert.match(proposal.message, /accord explicite/);
  assert.equal(await readFile(path.join(memory, 'mistakes.md'), 'utf8'), before);
  assert.equal((await prepareMistakeProposal([directory], directory, 'M066', proposal.revision)).revision, proposal.revision);
});

test('erreur : une recommandation déjà écrite bloque l’analyse, un texte changé aussi', async () => {
  const { directory, memory } = await fixture(`${written}\n${open}`);
  await assert.rejects(prepareMistakeProposal([directory], directory, 'M065'), /déjà écrite/);
  const proposal = await prepareMistakeProposal([directory], directory, 'M066');
  await writeFile(path.join(memory, 'mistakes.md'), open.replace('R159', 'R160'));
  await assert.rejects(prepareMistakeProposal([directory], directory, 'M066', proposal.revision), /a changé/);
  await assert.rejects(prepareMistakeProposal([], directory, 'M066'), /périmètre/);
});
