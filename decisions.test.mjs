import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse, discover } from './lib.mjs';
import { previewDecision, acceptDecision, readReceipts } from './decision-receipts.mjs';

test('erreur : accord traçable, source intacte et recommandation modifiée refusée', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-mistake-'));
  const memory = path.join(root, 'ai-memory'); await mkdir(memory);
  const text = '## M065 : Faux urgent\nStatut : ouverte\nRecommandation : Croiser les preuves avant de qualifier.\n';
  await writeFile(path.join(memory, 'mistakes.md'), text);
  const item = parse({ 'mistakes.md': text }).items[0];
  const preview = await previewDecision(root, item.decisionKey, item.revision);
  assert.equal(preview.sourceId, 'M065');
  const receipt = await acceptDecision(root, item.decisionKey, item.revision);
  assert.equal(receipt.source.file, 'mistakes.md'); assert.equal(receipt.source.sectionId, 'M065');
  assert.equal((await readReceipts(root))[0].id, receipt.id);
  assert.equal(await readFile(path.join(memory, 'mistakes.md'), 'utf8'), text);
  await writeFile(path.join(memory, 'mistakes.md'), text.replace('Croiser les preuves', 'Lire les preuves'));
  await assert.rejects(acceptDecision(root, item.decisionKey, item.revision), /changé|disparu/);
});
const report = '# Rapport\n## En attente d’une décision\n| # | Sujet | Ce qui manque pour trancher | Recommandation |\n|---|---|---|---|\n| 1 | Choisir la date ? | Votre accord | Retenir lundi, pour laisser le temps de préparer. |\n';
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-decision-'));
  const memory = path.join(root, 'ai-memory'); await mkdir(memory);
  await writeFile(path.join(memory, 'report.md'), report);
  return { root, memory, item: parse({ 'report.md': report }).items[0] };
}
test('recommandations : lecture des rapports, attentes exclues, sources distinctes et identifiants ambigus refusés', () => {
  const result = parse({ 'report.md': report, 'operational-state.md': '## Points chauds\n| # | Sujet | Type | Recommandation |\n|---|---|---|---|\n| 1 | Attendre | attente | Patienter |\n| 2 | Choisir ? | décision | Option A |' });
  assert.equal(result.items.filter(i => i.decisionKey).length, 2);
  assert.notEqual(result.items[1].decisionKey, result.items[2].decisionKey);
  assert.ok(parse({ 'report.md': report + '| 1 | Autre ? | Accord | A |' }).items.every(i => i.acceptanceReason));
  assert.equal(parse({ 'report.md': report.replace('Retenir lundi, pour laisser le temps de préparer.', '') }).items[0].recommendation, null);
  assert.equal(parse({ 'report.md': report.replace('Retenir lundi, pour laisser le temps de préparer.', 'non préparée : date inconnue') }).items[0].recommendation, null);
});
test('accord : prévisualisation sans écriture, reçu durable, idempotence et aucun changement de source', async () => {
  const { root, memory, item } = await fixture();
  await previewDecision(root, item.decisionKey, item.revision);
  assert.deepEqual(await readdir(memory), ['report.md']);
  const receipt = await acceptDecision(root, item.decisionKey, item.revision);
  assert.equal(receipt.recommendation, item.recommendation); assert.equal(receipt.execution, 'not-started');
  assert.equal((await acceptDecision(root, item.decisionKey, item.revision)).id, receipt.id);
  assert.equal((await readReceipts(root)).length, 1);
  assert.equal(await readFile(path.join(memory, 'report.md'), 'utf8'), report);
  const scan = await discover([root]); assert.equal(scan.agents[0].items[0].acceptance.id, receipt.id);
});
test('accord : recommandation changée, supprimée ou absente refusée avant écriture', async () => {
  const { root, memory, item } = await fixture();
  await writeFile(path.join(memory, 'report.md'), report.replace('lundi', 'mardi'));
  await assert.rejects(acceptDecision(root, item.decisionKey, item.revision), /changé|disparu/);
  assert.deepEqual(await readdir(memory), ['report.md']);
  const noRec = report.replace('Retenir lundi, pour laisser le temps de préparer.', '');
  await writeFile(path.join(memory, 'report.md'), noRec);
  const missing = parse({ 'report.md': noRec }).items[0];
  await assert.rejects(acceptDecision(root, missing.decisionKey, missing.revision), /préparer|absente/);
});
test('accord : dossier des reçus lié à un autre emplacement refusé', async () => {
  const { root, memory, item } = await fixture();
  const outside = await mkdtemp(path.join(os.tmpdir(), 'aios-decision-outside-'));
  await symlink(outside, path.join(memory, 'decisions-operateur-aios'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(acceptDecision(root, item.decisionKey, item.revision), /non régulier/);
  assert.deepEqual(await readdir(outside), []);
});

test('accord : un rapport renouvelé garde l’accord du même point, pas d’une autre question', async () => {
  const { root, memory, item } = await fixture();
  const receipt = await acceptDecision(root, item.decisionKey, item.revision);
  // L'agent réécrit son rapport pendant la session : le point accepté n'attend plus de décision.
  await writeFile(path.join(memory, 'report.md'), report + '\nRapport du lendemain.\n');
  let scan = await discover([root]);
  assert.notEqual(scan.agents[0].items[0].decisionKey, item.decisionKey);
  assert.equal(scan.agents[0].items[0].acceptance?.id, receipt.id);
  // Le numéro 1 repris pour une autre question demande un nouvel accord.
  await writeFile(path.join(memory, 'report.md'), report.replace('Choisir la date ?', 'Choisir le lieu ?'));
  scan = await discover([root]);
  assert.equal(scan.agents[0].items[0].acceptance, null);
});
test('accord : évaluation recommandée enregistrée sans changer de grade ni de capacité', async () => {
  const { root, memory } = await fixture();
  const caps = '## Grades actuels\n| Compétence | Grade |\n|---|---|\n| C01 | stagiaire |\n## Registre\n| Date | Capacité | Décision | Par | Rappels | Recommandation |\n|---|---|---|---|---|---|\n| 01/11/2026 | Évaluation C01 | en attente | | | Maintenir stagiaire : preuves insuffisantes. |';
  await writeFile(path.join(memory, 'capabilities.md'), caps);
  const item = parse({ 'capabilities.md': caps }).items[0];
  const receipt = await acceptDecision(root, item.decisionKey, item.revision);
  assert.equal(receipt.source.file, 'capabilities.md');
  assert.equal(await readFile(path.join(memory, 'capabilities.md'), 'utf8'), caps);
});
test('accord : un point chaud retouché sans changer la recommandation reste accepté', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-retouche-')), memory = path.join(root, 'ai-memory');
  await mkdir(memory);
  const state = (attente, depuis) => `# État\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 43 | Publier la note ? | ${attente} | décision | ${depuis} | Publier vendredi. |\n`;
  for (const f of ['capabilities.md', 'mistakes.md', 'learned-rules.md', 'objectives.md', 'VERSION.md']) await writeFile(path.join(memory, f), `# ${f}\n`);
  await writeFile(path.join(memory, 'operational-state.md'), state('Opérateur', '12/12/2026'));
  let item = (await discover([root])).agents[0].items.find(i => i.sourceId === '43');
  const receipt = await acceptDecision(root, item.decisionKey, item.revision);
  // L'agent note le suivi dans sa ligne : la clé change, mais l'accord donné vaut toujours.
  await writeFile(path.join(memory, 'operational-state.md'), state('Opérateur (accord AIOS reçu)', '18/12/2026'));
  item = (await discover([root])).agents[0].items.find(i => i.sourceId === '43');
  assert.equal(item.acceptance?.id, receipt.id);
  assert.equal((await previewDecision(root, item.decisionKey, item.revision)).existing.id, receipt.id);
  assert.equal((await acceptDecision(root, item.decisionKey, item.revision)).id, receipt.id);
  assert.equal((await readReceipts(root)).length, 1);
  // Une recommandation réécrite demande un nouvel accord.
  await writeFile(path.join(memory, 'operational-state.md'), state('Opérateur', '18/12/2026').replace('Publier vendredi.', 'Publier lundi.'));
  item = (await discover([root])).agents[0].items.find(i => i.sourceId === '43');
  assert.equal(item.acceptance, null);
});
