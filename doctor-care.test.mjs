import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createDoctorCare } from './doctor-care.mjs';

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-care-'));
  const directory = path.join(root, 'companion'); await mkdir(path.join(directory, 'ai-memory'), { recursive: true });
  await writeFile(path.join(directory, 'ai-memory', 'noyau-local.md'), 'Personnalisation initiale');
  await writeFile(path.join(directory, 'CLAUDE.md'), 'Instructions initiales');
  const file = path.join(root, 'aios', 'doctor.json'), care = createDoctorCare(file);
  const agent = { path: directory, version: '0.41.0' };
  const finding = { id: 'missing-readme', severity: 'confirmed', file: 'README.md', title: 'Fichier absent' };
  const data = (version = '0.41.0', findings = [finding]) => ({ agents: [{ ...agent, version }], health: { agents: [{ agentPath: directory, profile: 'Test', checks: 11, findings }] } });
  return { directory, file, care, agent, finding, data };
}

test('soins : historique durable, contrôles dédupliqués et aucune écriture dans le compagnon', async () => {
  const t = await setup(), before = await readdir(t.directory);
  assert.equal((await t.care.observe(t.data()))[0].events.length, 1);
  assert.equal((await t.care.observe(t.data()))[0].events.length, 1);
  const restored = createDoctorCare(t.file);
  assert.equal((await restored.observe(t.data()))[0].events.length, 1);
  assert.deepEqual(await readdir(t.directory), before);
  assert.equal(await readFile(path.join(t.directory, 'ai-memory', 'noyau-local.md'), 'utf8'), 'Personnalisation initiale');
});

test('soins : contrôle après cible atteinte, comparaison personnelle et résultat observé une seule fois', async () => {
  const t = await setup(); await t.care.observe(t.data());
  await t.care.beginUpdate(t.agent, '0.42.0');
  assert.equal(await t.care.beginUpdate(t.agent, '0.42.0'), false);
  assert.ok((await t.care.observe(t.data()))[0].pendingUpdate);
  await writeFile(path.join(t.directory, 'ai-memory', 'noyau-local.md'), 'Personnalisation modifiée par le test');
  const care = (await t.care.observe(t.data('0.42.1', [])))[0];
  const post = care.events.find(e => e.type === 'post-update');
  assert.equal(care.pendingUpdate, null); assert.equal(post.version, '0.42.1');
  assert.equal(post.noLongerObserved.length, 1); assert.equal(post.newFindings.length, 0);
  assert.equal(post.personal.find(p => p.file === 'ai-memory/noyau-local.md').status, 'modifié — à relire');
  assert.equal(post.personal.find(p => p.file === 'CLAUDE.md').status, 'inchangé');
  assert.equal((await t.care.observe(t.data('0.42.1', [])))[0].events.filter(e => e.type === 'post-update').length, 1);
});

test('soins : demandes et validation humaine sérialisées, sans inventer une exécution', async () => {
  const t = await setup();
  await Promise.all([t.care.repairRequested(t.directory, { finding: t.finding, message: 'Préparer seulement', revision: 'test' }, true), t.care.noteAgreement(t.directory, 'J’ai validé la restauration du README, sans toucher au noyau local.')]);
  const care = (await t.care.observe(t.data()))[0];
  assert.equal(care.events.filter(e => e.type === 'repair-requested').length, 1);
  assert.match(care.events.find(e => e.type === 'repair-requested').title, /non envoyée/);
  assert.match(care.events.find(e => e.type === 'operator-validation').title, /application non attestée/);
  await assert.rejects(t.care.noteAgreement(t.directory, ''), /Décrivez/);
});

test('soins : journal corrompu conservé, lancement échoué sans faux bilan après mise à jour', async () => {
  const t = await setup(); await t.care.beginUpdate(t.agent, '0.42.0'); await t.care.launchFailed(t.directory);
  const care = (await t.care.observe(t.data('0.42.0')))[0];
  assert.equal(care.pendingUpdate, null); assert.equal(care.events.some(e => e.type === 'post-update'), false);
  await writeFile(t.file, '{ journal cassé');
  await assert.rejects(t.care.observe(t.data()));
  assert.equal(await readFile(t.file, 'utf8'), '{ journal cassé');
});
