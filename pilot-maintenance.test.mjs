import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readPilotReceipts, pilotState, setPilotMaintenance, PILOT_SCHEMA } from './pilot-maintenance.mjs';

async function team() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-pilote-'));
  const pilot = path.join(root, 'vincent'), a = path.join(root, 'formation'), b = path.join(root, 'compta'), out = path.join(root, 'autre');
  for (const dir of [pilot, a, b, out]) await mkdir(path.join(dir, 'ai-memory'), { recursive: true });
  const snapshot = {
    agents: [{ path: pilot, name: 'Vincent', folderName: 'vincent' }, { path: a, name: 'Formation' }, { path: b, name: 'Compta' }, { path: out, name: 'Autre' }],
    coordination: { groups: [{ coordinatorPath: pilot, members: [
      { name: 'Formation', targetPath: a, status: 'resolved' },
      { name: 'Compta', targetPath: b, status: 'resolved' },
      { name: 'Fantôme', targetPath: null, status: 'unresolved' }
    ] }] }
  };
  return { root, pilot, a, b, out, snapshot };
}

test('maintenance par le pilote : un reçu identique chez le membre et chez le pilote', async () => {
  const { pilot, a, snapshot } = await team();
  const result = await setPilotMaintenance(snapshot, pilot, [a], 'granted');
  assert.equal(result.done.length, 1);
  const member = await readPilotReceipts(a), coordinator = await readPilotReceipts(pilot);
  assert.equal(member.receipts.length, 1); assert.deepEqual(member.issues, []);
  assert.deepEqual(member.receipts[0], coordinator.receipts[0]);
  const r = member.receipts[0];
  assert.equal(r.schema, PILOT_SCHEMA); assert.equal(r.status, 'granted'); assert.equal(r.pilot, 'Vincent'); assert.equal(r.member, 'Formation');
  assert.match(r.receiptFile, /^decisions-operateur-aios\/maintenance-pilote-\d{4}-\d{2}-\d{2}T\d{6}-[a-f0-9]{8}\.json$/);
  const files = await readdir(path.join(a, 'ai-memory', 'decisions-operateur-aios'));
  assert.equal(files.filter(f => f.endsWith('.tmp')).length, 0);
});

test('maintenance par le pilote : le reçu le plus récent fait foi, rien n’est effacé', async () => {
  const { pilot, a, b, snapshot } = await team();
  await setPilotMaintenance(snapshot, pilot, [a, b], 'granted');
  await new Promise(r => setTimeout(r, 5));
  await setPilotMaintenance(snapshot, pilot, [a], 'withdrawn');
  const { receipts } = await readPilotReceipts(pilot);
  assert.equal(receipts.length, 3);
  const state = pilotState(receipts, pilot);
  assert.equal(state.asMember, null);
  assert.equal(state.asPilot[path.resolve(a).toLowerCase()].status, 'withdrawn');
  assert.equal(state.asPilot[path.resolve(b).toLowerCase()].status, 'granted');
  const member = await readPilotReceipts(a);
  assert.equal(member.receipts.length, 2);
  assert.equal(pilotState(member.receipts, a).asMember.status, 'withdrawn');
});

test('maintenance par le pilote : refus hors équipe, pour le pilote lui-même, et choix inconnu', async () => {
  const { pilot, a, out, snapshot } = await team();
  await assert.rejects(setPilotMaintenance(snapshot, pilot, [out], 'granted'), /ne fait pas partie/);
  await assert.rejects(setPilotMaintenance(snapshot, pilot, [pilot], 'granted'), /ne fait pas partie|propre maintenance/);
  await assert.rejects(setPilotMaintenance(snapshot, a, [pilot], 'granted'), /ne coordonne aucune équipe/);
  await assert.rejects(setPilotMaintenance(snapshot, pilot, [a], 'oui'), /inconnu/);
  await assert.rejects(setPilotMaintenance(snapshot, pilot, [], 'granted'), /Aucun compagnon/);
  assert.deepEqual((await readPilotReceipts(out)).receipts, []);
});

test('maintenance par le pilote : un reçu illisible est signalé, pas deviné', async () => {
  const { a } = await team();
  const dir = path.join(a, 'ai-memory', 'decisions-operateur-aios');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'maintenance-pilote-2026-12-19T100000-abcdef12.json'), '{"schema":"autre"}');
  await writeFile(path.join(dir, '0f1e2d3c.json'), '{}');
  const { receipts, issues } = await readPilotReceipts(a);
  assert.equal(receipts.length, 0);
  assert.equal(issues.length, 1); assert.match(issues[0], /format inconnu/);
});

test('santé : profils 0.48 et 0.49 exigent le module de maintenance par le pilote', async () => {
  assert.ok((await import('./health.mjs')).healthProfile('0.49.0').required.includes('noyau/maintenance-pilote.md'));
  const { healthProfile } = await import('./health.mjs');
  assert.ok(healthProfile('0.48.0').required.includes('noyau/maintenance-pilote.md'));
  assert.equal(healthProfile('0.48.0').delegations.length, 6);
  assert.equal(healthProfile('0.47.0').required.includes('noyau/maintenance-pilote.md'), false);
});

test('mise à jour par le pilote : un reçu à part, qui n’ouvre pas la maintenance', async () => {
  const { pilot, a, snapshot } = await team();
  const result = await setPilotMaintenance(snapshot, pilot, [a], 'granted', 'update');
  assert.equal(result.kind, 'update');
  const { receipts, issues } = await readPilotReceipts(a);
  assert.deepEqual(issues, []);
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].schema, 'compagnon-aios.pilot-update.v1');
  assert.match(receipts[0].receiptFile, /^decisions-operateur-aios\/mise-a-jour-pilote-\d{4}-\d{2}-\d{2}T\d{6}-[a-f0-9]{8}\.json$/);
  assert.equal(pilotState(receipts, a, 'update').asMember.status, 'granted');
  assert.equal(pilotState(receipts, a, 'maintenance').asMember, null);
  assert.equal(pilotState(receipts, a).asMember, null);
  await assert.rejects(setPilotMaintenance(snapshot, pilot, [a], 'granted', 'tout'), /Accord inconnu/);
});

test('bonnes pratiques de l’équipe : un reçu à part, qui renvoie au module de la réunion', async () => {
  const { pilot, a, snapshot } = await team();
  await setPilotMaintenance(snapshot, pilot, [a], 'granted', 'practices');
  const { receipts, issues } = await readPilotReceipts(a);
  assert.deepEqual(issues, []);
  assert.equal(receipts[0].schema, 'compagnon-aios.team-practices.v1');
  assert.equal(receipts[0].module, 'noyau/reunion.md');
  assert.match(receipts[0].receiptFile, /^decisions-operateur-aios\/bonnes-pratiques-\d{4}-\d{2}-\d{2}T\d{6}-[a-f0-9]{8}\.json$/);
  assert.equal(pilotState(receipts, a, 'practices').asMember.status, 'granted');
  assert.equal(pilotState(receipts, a, 'maintenance').asMember, null);
});
