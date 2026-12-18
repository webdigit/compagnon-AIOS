import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { discover } from './lib.mjs';
import { prepareHealthRepair } from './health-repair.mjs';

async function fixture(readme) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-doctor-repair-'));
  const memory = path.join(directory, 'ai-memory'); await mkdir(memory);
  await writeFile(path.join(memory, 'VERSION.md'), '| Champ | Valeur |\n|---|---|\n| Version courante | 0.42.0 |\n[fin de VERSION.md]\n');
  if (readme !== undefined) await writeFile(path.join(memory, 'README.md'), readme);
  const data = await discover([directory]);
  const finding = data.health.agents[0].findings.find(f => f.file === 'README.md');
  return { directory, memory, finding };
}

test('docteur : demande contextualisée sans écriture et accord requis avant application', async () => {
  const { directory, memory, finding } = await fixture();
  const before = await readdir(memory);
  const proposal = await prepareHealthRepair([directory], directory, finding.id);
  assert.equal(proposal.finding.rule, 'FILE_MISSING'); assert.match(proposal.message, /README.md/);
  assert.match(proposal.message, /sans aucune écriture/); assert.match(proposal.message, /accord explicite/);
  assert.deepEqual(await readdir(memory), before);
  assert.equal((await prepareHealthRepair([directory], directory, finding.id, proposal.revision)).revision, proposal.revision);
});

test('docteur : anomalie résolue ou constat changé bloque la demande périmée', async () => {
  const { directory, memory, finding } = await fixture();
  const proposal = await prepareHealthRepair([directory], directory, finding.id);
  await writeFile(path.join(memory, 'README.md'), '[fin de README.md]\n');
  await assert.rejects(prepareHealthRepair([directory], directory, finding.id, proposal.revision), /plus confirmée/);
  await writeFile(path.join(memory, 'README.md'), 'Fin incorrecte A');
  const data = await discover([directory]); const marker = data.health.agents[0].findings.find(f => f.file === 'README.md');
  const preview = await prepareHealthRepair([directory], directory, marker.id);
  await writeFile(path.join(memory, 'README.md'), 'Fin incorrecte B');
  await assert.rejects(prepareHealthRepair([directory], directory, marker.id, preview.revision), /constat a changé/);
});

test('docteur : ni agent hors scan ni point à examiner ne peuvent servir de correctif confirmé', async () => {
  const { directory, memory, finding } = await fixture();
  await assert.rejects(prepareHealthRepair([], directory, finding.id), /plus confirmée/);
  await writeFile(path.join(memory, 'VERSION.md'), '| Champ | Valeur |\n|---|---|\n| Version courante | 0.9.0 |');
  const data = await discover([directory]); const review = data.health.agents[0].findings.find(f => f.severity === 'review');
  await assert.rejects(prepareHealthRepair([directory], directory, review.id), /plus confirmée/);
});
test('docteur : une décision sans recommandation peut être confiée à l’agent', async () => {
  const { directory, memory } = await fixture();
  await writeFile(path.join(memory, 'report.md'), '## En attente d’une décision\n| # | Sujet | Recommandation |\n|---|---|---|\n| 01 | Garder le plugin ? | |\n[fin de report.md]\n');
  const data = await discover([directory]);
  const missing = data.health.agents[0].findings.find(f => f.rule === 'RECOMMENDATION_MISSING');
  assert.ok(missing, 'constat attendu');
  const preview = await prepareHealthRepair([directory], directory, missing.id);
  assert.match(preview.message, /colonne Recommandation/); assert.match(preview.message, /Attends mon accord explicite/);
});
