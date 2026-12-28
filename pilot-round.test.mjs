import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { normalizeRound, roundDue, pilotRoundPrompt } from './pilot-round.mjs';
import { loadConfig, savePilotRound, applyPilotRounds } from './config.mjs';

test('tournée : réglage par défaut 1 fois par jour, valeurs inconnues ramenées au défaut', () => {
  assert.deepEqual(normalizeRound(), { enabled: true, hours: 24, last: null, care: true, repair: true, recos: false });
  assert.deepEqual(normalizeRound({ enabled: 'oui', hours: 5, last: 'hier' }), { enabled: true, hours: 24, last: null, care: true, repair: true, recos: false });
  assert.equal(normalizeRound({ hours: 48 }).hours, 48);
});

test('tournée : due si jamais faite, ou si l’intervalle est passé, jamais si coupée', () => {
  const now = Date.parse('2026-12-19T15:00:00Z');
  assert.equal(roundDue({}, now), true);
  assert.equal(roundDue({ last: '2026-12-19T00:00:00Z' }, now), false);
  assert.equal(roundDue({ last: '2026-12-18T14:00:00Z' }, now), true);
  assert.equal(roundDue({ enabled: false }, now), false);
  assert.equal(roundDue({ hours: 6, last: '2026-12-19T08:00:00Z' }, now), true);
});

test('tournée : le réglage et la dernière heure vivent dans la configuration d’AIOS', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-round-')), file = path.join(root, 'config.json'), vincent = path.join(root, 'Vincent');
  await mkdir(vincent);
  await savePilotRound(file, vincent, { hours: 48 }, [root]);
  await savePilotRound(file, vincent, { last: '2026-12-19T15:00:00.000Z' }, [root]);
  const config = await loadConfig(file, [root]);
  const snapshot = applyPilotRounds({ agents: [{ path: vincent, team: { members: [] } }, { path: path.join(root, 'Alice') }] }, config.pilotRounds);
  assert.deepEqual(snapshot.agents[0].pilotRound, { enabled: true, hours: 48, last: '2026-12-19T15:00:00.000Z', care: true, repair: true, recos: false });
  assert.equal(snapshot.agents[1].pilotRound, undefined);
});

test('tournée : la demande reste dans les accords et ne lit jamais la mémoire des membres', () => {
  const text = pilotRoundPrompt({ name: 'Vincent' });
  assert.match(text, /passage de coordination/);
  assert.match(text, /jamais sa mémoire/);
  assert.match(text, /Rien au-delà des accords/);
});

test('tournée : la demande commence par l’en-tête que reconnaît le gabarit 0.50, et relance dans les limites', () => {
  const text = pilotRoundPrompt({ name: 'Vincent' }, new Date(2026, 11, 20, 18, 30).getTime());
  assert.ok(text.startsWith('[tournée du pilote · AIOS · 2026-12-20 18:30]'));
  assert.match(text, /« Relance seule » est ouverte/);
  assert.match(text, /coordination\.md, point 5/);
  assert.match(text, /ne contourne pas/);
});
