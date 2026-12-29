import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { settleFalseAlarms, falseAlarmMark, stillMissing, simpleRepairs, careArguments, trackCare, careDue, careKey, carePilot, attachPilotCare, isCareable, CARE_WAIT_MS, CARE_QUIET_MS } from './pilot-care.mjs';
import { createDoctorCare } from './doctor-care.mjs';
import { createTransmissions } from './transmissions.mjs';
import { preparePilotCare } from './health-repair.mjs';
import { discover } from './lib.mjs';

const finding = (more = {}) => ({ id: 'x', severity: 'confirmed', rule: 'END_MARKER', file: 'report.md', line: 12, title: 'Marqueur final absent', detail: 'Dernière ligne attendue', evidence: '', ...more });
const T = Date.parse('2026-12-28T14:00:00Z');

test('soin : un constat doit durer 10 minutes, et une ligne qui bouge ne fait pas un nouveau problème', () => {
  const first = trackCare(undefined, [finding()], T);
  assert.deepEqual(careDue(first, T + CARE_WAIT_MS - 1), []);
  const later = trackCare(first, [finding({ line: 40 })], T + CARE_WAIT_MS);
  assert.deepEqual(careDue(later, T + CARE_WAIT_MS), [careKey(finding())]);
  assert.deepEqual(trackCare(first, [], T + 1000), {}); // une alerte passagère s'oublie
  assert.equal(careKey(finding({ rule: 'DUPLICATE_ID', detail: 'Le point 3 apparaît déjà à la ligne 7.' })), careKey(finding({ rule: 'DUPLICATE_ID', detail: 'Le point 3 apparaît déjà à la ligne 9.' })));
});

test('soin : demandé une seule fois, même si le problème reste ou revient dans la semaine', () => {
  const key = careKey(finding()), asked = { [key]: { seenAt: new Date(T).toISOString(), askedAt: new Date(T).toISOString() } };
  assert.deepEqual(careDue(trackCare(asked, [finding()], T + 30 * 86400000), T + 30 * 86400000), []);
  const gone = trackCare(asked, [], T + 1000), back = trackCare(gone, [finding()], T + 86400000);
  assert.deepEqual(careDue(back, T + 2 * 86400000), []);
  const muchLater = T + CARE_QUIET_MS + 1000, fresh = trackCare(gone, [finding()], muchLater);
  assert.deepEqual(careDue(fresh, muchLater + CARE_WAIT_MS), [key]);
});

test('soin : ni les points « à regarder », ni un conflit de paire', () => {
  assert.equal(isCareable(finding()), true);
  assert.equal(isCareable(finding({ severity: 'review' })), false);
  assert.equal(isCareable(finding({ rule: 'PAIR_CONFLICT' })), false);
});

function team({ recorded = true, status = 'granted', care = true } = {}) {
  const alice = { path: path.resolve('/t/Alice'), name: 'Alice', pilotMaintenance: { asMember: { status, recorded, pilotPath: path.resolve('/t/Vincent') } } };
  const vincent = { path: path.resolve('/t/Vincent'), name: 'Vincent', team: { members: [] }, pilotRound: { care } };
  return { agents: [alice, vincent], coordination: { groups: [{ coordinatorPath: vincent.path, members: [{ status: 'resolved', targetPath: alice.path }] }] } };
}
test('soin : seulement avec l’accord de maintenance donné sur cet ordinateur et le réglage actif', () => {
  const ok = team(); assert.equal(carePilot(ok.agents[0], ok).name, 'Vincent');
  for (const no of [team({ recorded: false }), team({ status: 'withdrawn' }), team({ care: false })]) assert.equal(carePilot(no.agents[0], no), null);
  assert.equal(carePilot(ok.agents[1], ok), null); // jamais le pilote lui-même
  const key = careKey(finding()); ok.doctor = [{ agentPath: ok.agents[0].path, autoCare: { [key]: { seenAt: new Date(T).toISOString() } } }];
  attachPilotCare(ok, T + CARE_WAIT_MS);
  assert.deepEqual(ok.agents[0].pilotCare, { pilot: 'Vincent', pilotPath: ok.agents[1].path, keys: [key], repair: true });
  assert.equal(ok.agents[1].pilotCare, null);
});

async function sick() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-pilot-care-')), directory = path.join(root, 'Alice'), memory = path.join(directory, 'ai-memory');
  await mkdir(memory, { recursive: true });
  await writeFile(path.join(memory, 'VERSION.md'), '# Version\n\nVersion courante : 0.48.0\n\n[fin de VERSION.md]\n');
  await writeFile(path.join(memory, 'report.md'), '# Rapport coupé\n');
  const doctor = createDoctorCare(path.join(root, 'aios', 'doctor.json')), data = await discover([root]);
  const care = (await doctor.observe(data))[0], keys = Object.keys(care.autoCare);
  assert.ok(keys.length > 1);
  return { root, directory, memory, doctor, keys, agent: { ...data.agents[0], pilotCare: { pilot: 'Vincent', keys } } };
}
const tools = async () => [{ id: 'claude', available: true, supported: true }];
const engine = (fail = false) => { const starts = []; let open = null; return { id: 'terminal', starts, findActive: () => open, set open(v) { open = v; }, session: () => null, start: async (agent, kind, message, provider, options) => { if (fail) throw Error('CLI absent'); starts.push({ kind, message, options }); return { id: 's' }; } }; };

test('soin : la demande tient dans un message, garde l’accord de l’opérateur et ne touche pas au compagnon', async () => {
  const t = await sick(), before = await readdir(t.memory);
  const proposal = await preparePilotCare([t.root], t.directory, t.keys, 'Vincent');
  assert.ok(proposal.message.length <= 8000); assert.ok(proposal.findings.length >= 1);
  assert.match(proposal.message, /^\[soin demandé par le pilote · AIOS\]/);
  assert.match(proposal.message, /Attends mon accord explicite/); assert.match(proposal.message, /Ton pilote ne peut pas donner cet accord/);
  assert.match(proposal.message, /fausse alerte/);
  await assert.rejects(preparePilotCare([t.root], t.directory, ['END_MARKER|disparu.md|'], 'Vincent'), /ne confirme plus/);
  assert.deepEqual(await readdir(t.memory), before);
});

test('soin : lancé une fois, jamais par-dessus un travail en cours', async () => {
  const t = await sick(), e = engine(), transmissions = createTransmissions({ engines: { terminal: e }, checkTools: tools, getRoots: () => [t.root], doctor: t.doctor });
  await assert.rejects(transmissions.deliver({ agent: { ...t.agent, background: { detail: 'écrit' } }, kind: 'care' }), /au repos/);
  await assert.rejects(transmissions.deliver({ agent: { ...t.agent, pilotCare: null }, kind: 'care' }), /Aucun soin/);
  e.open = { id: 'z' }; await assert.rejects(transmissions.deliver({ agent: t.agent, kind: 'care' }), /déjà ouvert/); e.open = null;
  assert.equal(e.starts.length, 0);
  const done = await transmissions.deliver({ agent: t.agent, kind: 'care' });
  assert.equal(done.status, 'started'); assert.equal(e.starts[0].kind, 'health');
  await assert.rejects(transmissions.deliver({ agent: { ...t.agent, pilotCare: { pilot: 'Vincent', keys: done.proposal.keys } }, kind: 'care' }), /déjà été demandé/);
  assert.equal(e.starts.length, 1);
  const care = (await t.doctor.observe(await discover([t.root])))[0];
  assert.equal(care.events.filter(x => x.type === 'pilot-care').length, 1);
});

test('soin : un terminal qui ne s’ouvre pas est retenté une heure plus tard, trois fois au plus', async () => {
  const t = await sick(), transmissions = createTransmissions({ engines: { terminal: engine(true) }, checkTools: tools, getRoots: () => [t.root], doctor: t.doctor });
  const one = { ...t.agent, pilotCare: { pilot: 'Vincent', keys: t.keys.slice(0, 1) } };
  const state = async () => (await t.doctor.observe(await discover([t.root])))[0].autoCare[t.keys[0]];
  await assert.rejects(transmissions.deliver({ agent: one, kind: 'care' }), /CLI absent/);
  const s = await state(), now = Date.now();
  assert.equal(s.askedAt, null);
  assert.deepEqual(careDue({ k: s }, now + 30 * 60000), []); assert.deepEqual(careDue({ k: s }, now + 61 * 60000), ['k']);
  for (let i = 0; i < 2; i++) await assert.rejects(transmissions.deliver({ agent: one, kind: 'care' }), /CLI absent/);
  assert.ok((await state()).askedAt);
});

test('soin : les réparations simples remettent une forme, jamais un fichier de mémoire perdu', () => {
  const list = [finding(), finding({ rule: 'FILE_MISSING', file: 'noyau/salon.md' }), finding({ rule: 'FILE_MISSING', file: 'learned-rules.md' }), finding({ rule: 'FIELD_FORM', file: 'mistakes.md' }), finding({ rule: 'DUPLICATE_ID', file: 'operational-state.md' }), finding({ file: 'operational-state.md' }), finding({ file: '../x.md' }), finding({ file: 'a(b).md' })];
  assert.deepEqual(simpleRepairs(list).map(f => f.file), ['report.md', 'noyau/salon.md', 'mistakes.md']);
  assert.deepEqual(careArguments('codex', ['report.md']), []); assert.deepEqual(careArguments('claude', []), []);
  assert.deepEqual(JSON.parse(careArguments('claude', ['report.md'], '/r')[1]), { permissions: { allow: ['Edit(ai-memory/report.md)'], additionalDirectories: ['/r'] } });
  assert.throws(() => careArguments('claude', ['x),Bash(*']), /inattendu/);
});

test('soin : réparation simple, copie d’abord, droits limités aux fichiers et module fourni à la bonne version', async () => {
  const t = await sick(), asked = [];
  const doctor = createDoctorCare(path.join(t.root, 'aios', 'doctor.json'), async url => { asked.push(url); return url.endsWith('delegations.md') ? { ok: true, text: async () => '# Module\n\n[fin de delegations.md]\n' } : { ok: false }; });
  const e = engine(), transmissions = createTransmissions({ engines: { terminal: e }, checkTools: tools, getRoots: () => [t.root], doctor });
  const keys = ['END_MARKER|report.md|', 'FILE_MISSING|noyau/delegations.md|', 'FILE_MISSING|noyau/recollage.md|'];
  assert.ok(keys.every(k => t.keys.includes(k)), t.keys.join());
  const before = await readFile(path.join(t.memory, 'report.md'), 'utf8');
  const only = await transmissions.deliver({ agent: { ...t.agent, pilotCare: { pilot: 'Vincent', keys: keys.slice(0, 2), repair: true } }, kind: 'care' });
  assert.deepEqual([...only.proposal.files].sort(), ['noyau/delegations.md', 'report.md']);
  assert.equal(e.starts[0].options.unattended, true); assert.equal(e.starts[0].options.care, true);
  assert.deepEqual(JSON.parse(e.starts[0].options.args[1]).permissions.allow.sort(), ['Edit(ai-memory/noyau/delegations.md)', 'Edit(ai-memory/report.md)']);
  assert.equal(await readFile(path.join(only.proposal.backup, 'avant', 'report.md'), 'utf8'), before);
  assert.match(asked[0], /refs\/tags\/v0\.48\.0\/template\/noyau\/delegations\.md$/);
  assert.match(e.starts[0].message, /À RÉPARER MAINTENANT/); assert.doesNotMatch(e.starts[0].message, /EN ATTENTE DE MON ACCORD/);
  // Un module introuvable en ligne attend l'accord : la session n'est pas laissée seule.
  const other = await transmissions.deliver({ agent: { ...t.agent, pilotCare: { pilot: 'Vincent', keys: keys.slice(2), repair: true } }, kind: 'care' });
  assert.deepEqual(other.proposal.files, []); assert.equal(e.starts[1].options.unattended, false); assert.equal(e.starts[1].options.care, true); assert.deepEqual(e.starts[1].options.args, []);
  assert.match(e.starts[1].message, /Attends mon accord explicite/);
  assert.equal(await readFile(path.join(t.memory, 'report.md'), 'utf8'), before);
  await rm(t.root, { recursive: true });
});

test('soin : « Soigner maintenant » part sans accord de maintenance, même déjà demandé, et le pilote ne redemande pas', async () => {
  const t = await sick(), e = engine(), transmissions = createTransmissions({ engines: { terminal: e }, checkTools: tools, getRoots: () => [t.root], doctor: t.doctor });
  const agent = { ...t.agent, pilotCare: null }, now = { agent, kind: 'care', ref: { operator: true } };
  await assert.rejects(transmissions.deliver({ ...now, agent: { ...agent, background: { detail: 'écrit' } } }), /au repos/);
  e.open = { id: 'z' }; await assert.rejects(transmissions.deliver(now), /déjà ouvert/); e.open = null;
  const done = await transmissions.deliver(now);
  assert.equal(done.careWarning, undefined); assert.equal(e.starts[0].options.care, true);
  assert.match(e.starts[0].message, /^\[soin demandé par l’opérateur · AIOS\]/); assert.doesNotMatch(e.starts[0].message, /ton pilote/i);
  assert.match(e.starts[0].message, /À RÉPARER MAINTENANT/); assert.ok(done.proposal.backup);
  const [care] = await t.doctor.observe(await discover([t.root]));
  assert.ok(done.proposal.keys.every(k => care.autoCare[k].askedAt)); assert.equal(care.events.filter(x => x.type === 'operator-care').length, 1);
  await transmissions.deliver(now); assert.equal(e.starts.length, 2);
  // Un terminal qui ne s'ouvre pas ne laisse aucune trace de demande.
  const u = await sick(), failing = createTransmissions({ engines: { terminal: engine(true) }, checkTools: tools, getRoots: () => [u.root], doctor: u.doctor });
  await assert.rejects(failing.deliver({ ...now, agent: { ...u.agent, pilotCare: null } }), /CLI absent/);
  assert.ok(Object.values((await u.doctor.observe(await discover([u.root])))[0].autoCare).every(k => !k.askedAt));
});

test('soin : juste avant l’ouverture, un fichier dit absent est cherché sur le disque', async () => {
  const t = await sick(), missing = f => stillMissing(t.directory, finding({ rule: 'FILE_MISSING', file: f }));
  assert.equal(await missing('noyau/delegations.md'), true); assert.equal(await missing('report.md'), false);
  assert.equal(await stillMissing(t.directory, finding()), true);
});

test('soin : l’agent conclut à une fausse alerte, le constat passe « à regarder » et l’agent est libéré, jusqu’au prochain changement', async () => {
  const t = await sick(), e = engine(), transmissions = createTransmissions({ engines: { terminal: e }, checkTools: tools, getRoots: () => [t.root], doctor: t.doctor });
  await transmissions.deliver({ agent: { ...t.agent, pilotCare: null }, kind: 'care', ref: { operator: true } });
  const { message, options } = e.starts[0], session = { directory: t.directory, output: message, falseAlarm: options.falseAlarm }, terminals = { sessions: new Map([['s', session]]) };
  const look = async () => { await settleFalseAlarms(terminals, t.doctor); const data = await discover([t.root]); data.doctor = await t.doctor.observe(data); attachPilotCare(data); return { data, confirmed: data.health.agents[0].findings.filter(f => f.severity === 'confirmed').map(careKey) }; };
  // L'écho de la demande ne suffit pas.
  const asked = Object.keys(options.falseAlarm.prints); assert.ok((await look()).confirmed.includes(asked[0]));
  session.output += `\x1b[1mfausse alerte\x1b[0m\r\n${falseAlarmMark(options.falseAlarm.code)}\r\n`;
  const after = await look(); assert.ok(asked.every(k => !after.confirmed.includes(k)));
  assert.equal(after.data.doctor[0].events.filter(x => x.type === 'care-false-alarm').length, 1); await look();
  assert.equal((await look()).data.doctor[0].events.filter(x => x.type === 'care-false-alarm').length, 1);
  // Le même fichier, autrement abîmé : le Docteur le signale de nouveau.
  await writeFile(path.join(t.memory, 'report.md'), '# Rapport\ncoupé ailleurs\n');
  assert.deepEqual((await look()).confirmed, ['END_MARKER|report.md|']);
});
