import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { parseUpdateFile, pendingMemberUpdates, memberUpdatePrompt, teamMembersOf, WAITS_FOR_HOST } from './member-updates.mjs';

async function team() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-maj-'));
  const pilot = { name: 'Vincent', path: path.join(root, 'Vincent'), team: { members: [] } };
  const agent = name => ({ path: path.join(root, name), pilotUpdate: { asMember: { status: 'granted', pilotPath: pilot.path } } });
  const write = async (dir, name, body, done = true) => { await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, name), `${body}\n\n${done ? `[fin de ${name}]\n` : ''}`); };
  return { root, pilot, agent, write };
}
const demand = '2026-12-21_131358_U01-demande-mise-a-jour.md';

test('mise à jour par le pilote : seuls les fichiers U sont lus, accents et casse compris', () => {
  assert.deepEqual(parseUpdateFile('2026-12-21_145318_U01-réponse-mise-a-jour.md'), { name: '2026-12-21_145318_U01-réponse-mise-a-jour.md', stamp: '2026-12-21_145318', id: 'U01', kind: 'reponse' });
  assert.equal(parseUpdateFile('2026-12-21_111202_D02-demande-infomaniak.md'), null);
  assert.ok(WAITS_FOR_HOST.test('la migration attend un hôte qui écrit'));
  assert.ok(WAITS_FOR_HOST.test('Migration non faite, elle attend une session où je peux écrire en direct'));
  assert.ok(!WAITS_FOR_HOST.test('Migré vers 0.55.0.'));
});

test('mise à jour par le pilote : sans réponse, ou en attente d’un hôte qui écrit, AIOS ouvre la session du membre', async () => {
  const { pilot, agent, write } = await team();
  const amandine = agent('Triage'), damien = agent('Damien');
  await write(path.join(pilot.path, 'handoff', 'amandine'), demand, '# U01');
  await write(path.join(pilot.path, 'handoff', 'damien'), demand, '# U01');
  await write(path.join(damien.path, 'handoff', 'Vincent'), '2026-12-21_144402_U01-reponse-mise-a-jour.md', '**Réponse** : la migration attend un hôte qui écrit.');
  const pending = await pendingMemberUpdates(pilot, [{ name: 'Amandine', agent: amandine }, { name: 'Damien', agent: damien }]);
  assert.deepEqual(pending.map(u => [u.name, u.mission, u.reason, u.memberExchange]), [['Amandine', 'U01', 'sans-reponse', 'Vincent'], ['Damien', 'U01', 'attend-hote', 'Vincent']]);
  assert.equal(pending[1].replyStamp, '2026-12-21_144402');
});

test('mise à jour par le pilote : rien pour une mission faite, close, incomplète ou sans reçu accordé', async () => {
  const { pilot, agent, write } = await team();
  const fait = agent('Fait'), clos = agent('Clos'), partiel = agent('Partiel'), retire = agent('Retire'), autre = agent('Autre');
  retire.pilotUpdate.asMember.status = 'withdrawn';
  autre.pilotUpdate.asMember.pilotPath = path.join(path.dirname(pilot.path), 'Autre-pilote');
  for (const n of ['fait', 'clos', 'retire', 'autre']) await write(path.join(pilot.path, 'handoff', n), demand, '# U01');
  await write(path.join(pilot.path, 'handoff', 'partiel'), demand, '# U01, en cours de synchronisation', false);
  await write(path.join(fait.path, 'handoff', 'vincent'), '2026-12-21_150000_U01-reponse-mise-a-jour.md', 'Migré vers 0.55.0. VERSION.md porte 0.55.0.');
  await write(path.join(pilot.path, 'handoff', 'clos'), '2026-12-21_160000_U01-cloture-mise-a-jour.md', 'Clos.');
  const members = [['Fait', fait], ['Clos', clos], ['Partiel', partiel], ['Retire', retire], ['Autre', autre]].map(([name, a]) => ({ name, agent: a }));
  assert.deepEqual(await pendingMemberUpdates(pilot, members), []);
});

test('mise à jour par le pilote : la dernière demande U compte, une réponse plus ancienne ne la règle pas', async () => {
  const { pilot, agent, write } = await team();
  const damien = agent('Damien');
  await write(path.join(pilot.path, 'handoff', 'damien'), '2026-12-20_191606_U01-demande-mise-a-jour.md', '# U01');
  await write(path.join(damien.path, 'handoff', 'Vincent'), '2026-12-20_192621_U01-reponse-mise-a-jour.md', 'Migré.');
  await write(path.join(pilot.path, 'handoff', 'damien'), '2026-12-21_131358_U02-demande-mise-a-jour.md', '# U02');
  const [u] = await pendingMemberUpdates(pilot, [{ name: 'Damien', agent: damien }]);
  assert.equal(u.mission, 'U02');
  assert.equal(u.reason, 'sans-reponse');
});

test('mise à jour par le pilote : la demande renvoie à la mission et au gabarit, sans rien au-delà de la migration', () => {
  const text = memberUpdatePrompt({ name: 'Vincent' }, { mission: 'U01', demand: 'C:\\Vincent\\handoff\\damien\\x.md', memberExchange: 'Vincent' }, new Date(2026, 11, 21, 16, 5).getTime());
  assert.ok(text.startsWith('[mise à jour demandée par Vincent · AIOS · 2026-12-21 16:05]'));
  assert.match(text, /La mise à jour demandée par le coordinateur/);
  assert.match(text, /étiquette publiée seulement/);
  assert.match(text, /archive d'abord/);
  assert.match(text, /Ne fais rien d'autre que cette migration/);
  assert.match(text, /handoff\/Vincent\//);
});

test('mise à jour par le pilote : les membres viennent de la coordination résolue', () => {
  const agents = new Map([['c:\\a\\damien', { path: 'C:\\a\\Damien' }]]);
  const coordination = { groups: [{ coordinatorPath: 'C:\\a\\Vincent', members: [{ name: 'Damien', status: 'resolved', targetPath: 'C:\\a\\Damien' }, { name: 'Absent', status: 'missing' }] }] };
  const members = teamMembersOf({ path: 'C:\\a\\Vincent' }, coordination, p => agents.get(path.resolve(p).toLowerCase()));
  assert.deepEqual(members.map(m => m.name), ['Damien']);
});
