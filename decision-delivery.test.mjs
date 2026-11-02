import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from './lib.mjs';
import { acceptDecision } from './decision-receipts.mjs';
import { createDecisionDelivery, decisionMessage } from './decision-delivery.mjs';
const source = "## En attente d'une décision\n| # | Sujet | Recommandation |\n|---|---|---|\n| 1 | Choisir ? | Choisir A pour son délai. |\n";
async function setup(accepted = true) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-delivery-'));
  await mkdir(path.join(directory, 'ai-memory')); await writeFile(path.join(directory, 'ai-memory/report.md'), source);
  const item = parse({ 'report.md': source }).items[0];
  if (accepted) await acceptDecision(directory, item.decisionKey, item.revision);
  const starts = []; let running = null;
  const terminals = { findRunning: () => running, state: () => running || { running: false }, write: () => { throw Error('Aucune écriture dans le terminal existant ne doit être appelée'); }, start: async (...args) => { starts.push(args); running = { id: 'test-session', directory, running: true }; return running; } };
  const delivery = createDecisionDelivery({ terminals, getProvider: async () => 'codex' });
  return { directory, agent: { path: directory, name: 'Test' }, item, starts, terminals, delivery, setRunning: value => { running = value; } };
}
test('accord terminal : aucune transmission sans accord enregistré', async () => {
  const t = await setup(false);
  await assert.rejects(t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision), /Enregistrez/);
  assert.equal(t.starts.length, 0); assert.deepEqual(await readdir(path.join(t.directory, 'ai-memory')), ['report.md']);
});
test('accord terminal : nouvelle session ciblée avec prompt initial et pas de double envoi', async () => {
  const t = await setup();
  const first = await t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision);
  assert.equal(first.status, 'started'); assert.equal(t.starts[0][0].path, t.directory);
  assert.equal(t.starts[0][1], 'decision'); assert.equal(t.starts[0][3], 'codex');
  assert.match(t.starts[0][2], /j’accepte la recommandation suivante : Choisir A pour son délai/);
  assert.match(t.starts[0][2], /ai-memory\/decisions-operateur-aios\//);
  assert.match(t.starts[0][2], /déjà pris en compte/);
  assert.match(t.starts[0][2], /une seule fois/);
  const second = await t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision);
  assert.equal(second.repeated, true); assert.equal(t.starts.length, 1);
  assert.equal(await readFile(path.join(t.directory, 'ai-memory/report.md'), 'utf8'), source);
});
test('accord terminal : session existante, message préparé, jamais injecté même dans un shell', async () => {
  const t = await setup(); t.setRunning({ id: 'shell-or-cli', running: true, directory: t.directory });
  const result = await t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision);
  assert.equal(result.status, 'prepared'); assert.equal(result.session.id, 'shell-or-cli');
  assert.equal(t.starts.length, 0); assert.match(result.message, /pris en compte/);
});
test('accord terminal : changement de source et CLI absent ne perdent pas l’accord', async () => {
  const t = await setup();
  const unavailable = createDecisionDelivery({ terminals: t.terminals, getProvider: async () => { throw Error('CLI indisponible'); } });
  await assert.rejects(unavailable.transmit(t.agent, t.item.decisionKey, t.item.revision), /CLI indisponible/);
  assert.equal((await readdir(path.join(t.directory, 'ai-memory/decisions-operateur-aios'))).length, 1);
  await writeFile(path.join(t.directory, 'ai-memory/report.md'), source.replace('Choisir A', 'Choisir B'));
  await assert.rejects(t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision), /changé|disparu/);
  assert.equal(t.starts.length, 0);
});
test('accord terminal : une session apparue pendant l’ouverture ne reçoit rien', async () => {
  const t = await setup(); t.terminals.start = async () => ({ id: 'existing', running: true, reused: true });
  const result = await t.delivery.transmit(t.agent, t.item.decisionKey, t.item.revision);
  assert.equal(result.status, 'prepared');
  assert.throws(() => decisionMessage({ receiptFile: '../../commande.ps1' }), /invalide/);
});

test('accord terminal : des agents copiés avec le même reçu restent dans leurs propres sessions', async () => {
  const t = await setup(), data = await t.delivery.prepare(t.agent, t.item.decisionKey, t.item.revision);
  const sessions = new Map(); let starts = 0;
  const terminals = { findRunning: directory => [...sessions.values()].find(s => s.directory === directory), state: id => sessions.get(id), start: async agent => { const s = { id: String(++starts), directory: agent.path, running: true }; sessions.set(s.id, s); return s; } };
  const delivery = createDecisionDelivery({ terminals, getProvider: async () => 'claude', preview: async () => ({ ...t.item, existing: data.receipt }) });
  const first = await delivery.transmit({ path: '/agent-A' }, t.item.decisionKey, t.item.revision);
  const second = await delivery.transmit({ path: '/agent-B' }, t.item.decisionKey, t.item.revision);
  assert.notEqual(first.session.id, second.session.id); assert.equal(second.session.directory, '/agent-B'); assert.equal(starts, 2);
});
