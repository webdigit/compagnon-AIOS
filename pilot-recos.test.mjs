import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { isPilotReco, trackRecos, recosDue, attachPilotRecos, recosArguments, preparePilotRecos, RECOS_WAIT_MS, RECOS_EVERY_MS, RECOS_KEEP_MS } from './pilot-recos.mjs';
import { createDoctorCare } from './doctor-care.mjs';
import { createTransmissions } from './transmissions.mjs';
import { createAgreementJournal } from './agreement-journal.mjs';
import { acceptDecision, readReceipts } from './decision-receipts.mjs';
import { discover } from './lib.mjs';

const T = Date.parse('2026-12-28T14:00:00Z');
const reco = (more = {}) => ({ file: 'operational-state.md', sourceId: '25', title: 'Volume', recommendation: 'Archiver', decisionKey: 'k', ...more });
const member = items => ({ items, texts: { 'operational-state.md': '', 'report.md': '' } });

test('recos du pilote : ni erreurs, ni registre, ni accord déjà donné ou inconnu, ni recommandation absente', () => {
  assert.equal(isPilotReco(reco()), true); assert.equal(isPilotReco(reco({ file: 'report.md' })), true);
  for (const no of [{ file: 'mistakes.md' }, { file: 'capabilities.md' }, { acceptance: {} }, { unrecordedAcceptance: true }, { recommendation: null }, { acceptanceReason: 'x' }]) assert.equal(isPilotReco(reco(no)), false);
});

test('recos du pilote : dix minutes d’attente, une fois par point, une fois par jour, et la fin est vue', () => {
  let tracked = trackRecos(undefined, member([reco()]), T).tracked; const key = Object.keys(tracked)[0];
  assert.deepEqual(recosDue({ autoRecos: tracked }, T + RECOS_WAIT_MS - 1), []);
  assert.deepEqual(recosDue({ autoRecos: tracked }, T + RECOS_WAIT_MS), [key]);
  tracked[key].askedAt = new Date(T).toISOString();
  // Reformulée : même point. Un autre point attend le lendemain.
  tracked = trackRecos(tracked, member([reco({ recommendation: 'Autre' }), reco({ sourceId: '26' })]), T + 1000).tracked;
  assert.deepEqual(recosDue({ autoRecos: tracked }, T + RECOS_EVERY_MS - 1), []);
  assert.deepEqual(recosDue({ autoRecos: tracked }, T + RECOS_EVERY_MS), ['operational-state.md|26']);
  const unread = trackRecos(tracked, { items: [], texts: {} }, T + 2000); assert.deepEqual(unread.settled, []); // fichier illisible : rien n'est réglé
  const accepted = trackRecos(tracked, member([reco({ acceptance: {} })]), T + 2000); assert.deepEqual(accepted.settled, []); assert.ok(accepted.tracked[key]);
  const gone = trackRecos(tracked, member([]), T + 2000); assert.deepEqual(gone.settled, ['Volume']);
  assert.deepEqual(trackRecos(gone.tracked, member([]), T + 3000).settled, []);
  assert.ok(trackRecos(gone.tracked, member([reco()]), T + 4000).tracked[key].askedAt);
  assert.deepEqual(trackRecos(gone.tracked, member([]), T + 3000 + RECOS_KEEP_MS).tracked, {});
});

test('recos du pilote : seulement si la case est cochée, l’accord connu et le membre en bonne santé', () => {
  const build = ({ recos = true, recorded = true, sick = false } = {}) => {
    const alice = { ...member([reco()]), path: path.resolve('/t/Alice'), name: 'Alice', pilotMaintenance: { asMember: { status: 'granted', recorded, pilotPath: path.resolve('/t/Vincent') } } };
    const vincent = { ...member([reco()]), path: path.resolve('/t/Vincent'), name: 'Vincent', team: {}, pilotRound: { recos, care: false } };
    const autoRecos = trackRecos(undefined, alice, T).tracked;
    const data = { agents: [alice, vincent], coordination: { groups: [{ coordinatorPath: vincent.path, members: [{ status: 'resolved', targetPath: alice.path }] }] }, doctor: [alice, vincent].map(a => ({ agentPath: a.path, autoRecos })), health: { agents: [{ agentPath: alice.path, findings: sick ? [{ severity: 'confirmed' }] : [] }] } };
    return attachPilotRecos(data, T + RECOS_WAIT_MS).agents;
  };
  assert.equal(build()[0].pilotRecos.pilot, 'Vincent'); assert.equal(build()[1].pilotRecos, null);
  for (const no of [{ recos: false }, { recorded: false }, { sick: true }]) assert.equal(build(no)[0].pilotRecos, null);
});

test('recos du pilote : droits réduits, aucune question possible', () => {
  const [flag, mode, , json] = recosArguments(), { allow, deny } = JSON.parse(json).permissions;
  assert.deepEqual([flag, mode], ['--permission-mode', 'dontAsk']);
  for (const f of ['capabilities.md', 'principles.md', 'noyau/**', 'decisions-operateur-aios/**']) { assert.ok(deny.includes(`Edit(ai-memory/${f})`)); assert.ok(!allow.includes(`Edit(ai-memory/${f})`)); }
  for (const t of ['Bash', 'PowerShell', 'mcp__*', 'WebFetch']) assert.ok(deny.includes(t));
});

test('recos du pilote : copie, reçu distinct, un seul départ, et les boutons de l’opérateur restent', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-recos-')), directory = path.join(root, 'Alice'), memory = path.join(directory, 'ai-memory');
  await mkdir(memory, { recursive: true });
  const state = '# État\n\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 1 | Volume du journal | JC | décision | 28/12/2026 | Archiver les récits |\n| 2 | Déjà accepté | JC | décision | 28/12/2026 | Oui |\n\n[fin de operational-state.md]\n';
  await writeFile(path.join(memory, 'operational-state.md'), state);
  const journal = createAgreementJournal(path.join(root, 'aios', 'accords.json')), doctor = createDoctorCare(path.join(root, 'aios', 'doctor.json'));
  const second = (await discover([root], { journal })).agents[0].items[1]; await acceptDecision(directory, second.decisionKey, second.revision, { journal });
  const read = async () => { const data = await discover([root], { journal }); data.doctor = await doctor.observe(data); return data; };
  const data = await read(), keys = Object.keys(data.doctor[0].autoRecos); assert.deepEqual(keys, ['operational-state.md|1']);
  const starts = []; let fail = true, tool = 'claude';
  const engine = { id: 'terminal', findActive: () => null, session: () => null, start: async (a, kind, message, provider, options) => { if (fail) throw Error('CLI absent'); starts.push({ kind, message, options }); return { id: 's' }; } };
  const t = createTransmissions({ engines: { terminal: engine }, checkTools: async () => [{ id: tool, available: true, supported: true }], getRoots: () => [root], doctor, journal });
  const agent = { ...data.agents[0], pilotRecos: { pilot: 'Vincent', keys } }, go = a => t.deliver({ agent: { ...agent, ...a }, kind: 'recos' });
  await assert.rejects(go({ background: {} }), /au repos/); await assert.rejects(go({ pilotRecos: null }), /Aucune/);
  tool = 'codex'; await assert.rejects(go(), /Seul Claude/); tool = 'claude';
  await assert.rejects(go(), /CLI absent/); assert.deepEqual(recosDue((await read()).doctor[0], Date.now() + RECOS_WAIT_MS), []); // une heure avant de réessayer
  fail = false; const done = await go();
  assert.equal(starts[0].kind, 'recos'); assert.equal(starts[0].options.unattended, true); assert.ok(starts[0].message.length <= 8000);
  assert.match(starts[0].message, /Volume du journal/); assert.doesNotMatch(starts[0].message, /Déjà accepté/); assert.match(starts[0].message, /Ne me pose aucune question/);
  await assert.rejects(go(), /déjà été demandées/); assert.equal(starts.length, 1);
  const receipt = JSON.parse(await readFile(path.join(memory, done.proposal.receiptFile), 'utf8')); assert.equal(receipt.schema, 'compagnon-aios.pilot-recommendations.v1');
  assert.equal((await readReceipts(directory)).length, 1); // celui de l'opérateur seulement
  const archives = path.join(root, 'aios', 'soins-archives'), copies = await readdir(archives); assert.equal(await readFile(path.join(archives, copies[0], 'avant', 'operational-state.md'), 'utf8'), state);
  const after = attachPilotRecos(await read()).agents[0]; assert.equal(after.items[0].acceptance, null); assert.ok(after.items[0].pilotAskedAt); assert.deepEqual(after.issues.filter(i => /reçu/i.test(i)), []);
  await writeFile(path.join(memory, 'operational-state.md'), state.replace(/\| 1 .*\n/, ''));
  assert.match((await read()).doctor[0].events.find(e => e.type === 'pilot-recos-settled').title, /Volume du journal/);
  await assert.rejects(preparePilotRecos([root], directory, keys, 'Vincent', { journal }), /plus en attente/);
  await rm(root, { recursive: true });
});
