import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, writeFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { missionAge, missionTarget, answerText, attachMissionLeads, pasteMission, prepareMission, readDeliverable, readMission } from './mission-actions.mjs';
import { attachMissionExchanges, closesMission, missionPlan, readPairExchanges } from './missions-exchange.mjs';

const now = new Date(2026, 11, 29, 16, 0).getTime();
async function team() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-missions-'));
  const vincent = { name: 'Vincent', path: path.join(root, 'Vincent') }, damien = { name: 'Damien', path: path.join(root, 'Damien') };
  const put = async (from, to, name, text) => { const dir = path.join(from.path, 'handoff', to); await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, name), text); };
  await put(vincent, 'damien', '2026-12-16_101500_16-demande-regard.md', '# 16 · Demande : regard\n');
  await put(damien, 'Vincent', '2026-12-16_152855_16-reponse-regard.md', '# 16 · Réponse : regard rendu\n');
  await put(vincent, 'damien', '2026-12-28_090000_17-demande-page.md', '# 17 · Demande : page\n');
  await put(vincent, 'damien', '2026-12-28_100000_18-demande-prix.md', '# 18 · Demande : prix\n');
  await put(vincent, 'damien', '2026-12-28_110000_18-revue-prix.md', '# Revue\n**Verdict** : décision opérateur nécessaire\n\nQuel prix ?\n');
  await put(damien, 'Vincent', '2026-12-28_120000_D02-demande-decisions.md', '# D02 · Demande : décisions\n');
  await put(damien, 'Vincent', '2026-12-28_130000_note-libre.md', '# Note\n');
  const agents = [vincent, damien], graph = { groups: [{ coordinatorPath: vincent.path, members: [{ name: 'Damien', targetPath: damien.path }] }] };
  return { vincent, damien, graph, at: p => agents.find(a => a.path === p) };
}
const ask = (t, action, file, more = {}) => prepareMission({ missions: t.graph }, t.at, { action, pilot: t.vincent.path, executor: t.damien.path, file, ...more }, now);

test('missions : l’attente, l’ouvreur et l’âge de chaque mission', async () => {
  const t = await team(), list = await readPairExchanges(t.vincent, t.damien, 'Damien'), of = id => list.find(e => e.id === id);
  assert.deepEqual(['16', '17', '18', 'D02'].map(id => [of(id).waitingFor, of(id).openedBy]), [['pilot', 'pilot'], ['executor', 'pilot'], ['operator', 'pilot'], ['pilot', 'executor']]);
  assert.equal(missionAge(of('16').stamp, now), 13); assert.equal(missionAge('illisible', now), 0);
  assert.equal(missionTarget('stop', of('D02')), 'executor');
});

test('missions : relancer s’adresse à celui qui doit avancer', async () => {
  const t = await team();
  const late = await ask(t, 'push', '2026-12-16_152855_16-reponse-regard.md');
  assert.equal(late.agent, t.vincent); assert.match(late.prompt, /la mission 16 avec Damien/); assert.match(late.prompt, /La main est à toi/);
  assert.equal((await ask(t, 'push', '2026-12-28_090000_17-demande-page.md')).agent, t.damien);
});

test('missions : arrêter passe par celui qui conduit, et le titre demandé clôt vraiment', async () => {
  const t = await team();
  const stop = await ask(t, 'stop', '2026-12-28_090000_17-demande-page.md');
  assert.equal(stop.agent, t.vincent); assert.match(stop.prompt, /« J'arrête la mission 17\. »/);
  const title = stop.prompt.match(/exactement « (# .*?) »/)[1];
  assert.equal(closesMission({ kind: 'complement', head: `${title}\n` }), true);
  assert.equal((await ask(t, 'stop', '2026-12-28_120000_D02-demande-decisions.md')).agent, t.damien);
  const free = await ask(t, 'stop', '2026-12-28_130000_note-libre.md');
  assert.equal(free.agent, t.damien); assert.match(free.prompt, /_clos\//); assert.doesNotMatch(free.prompt, /complement/);
});

test('missions : la réponse de l’opérateur part mot pour mot, et seulement si elle est attendue', async () => {
  const t = await team(), file = '2026-12-28_110000_18-revue-prix.md';
  const sent = await ask(t, 'answer', file, { text: ' 120 euros,\r\npas plus. ' });
  assert.equal(sent.agent, t.vincent); assert.ok(sent.prompt.includes('« 120 euros,\npas plus. »'));
  await assert.rejects(ask(t, 'answer', file, { text: '  ' }), /Écrivez votre réponse/);
  await assert.rejects(ask(t, 'push', file), /a changé/);
  await assert.rejects(ask(t, 'answer', '2026-12-28_090000_17-demande-page.md', { text: 'ok' }), /a changé/);
  assert.throws(() => answerText('a\u001b[31m'), /2 000/); assert.throws(() => answerText('x'.repeat(2001)), /2 000/);
});

test('missions : le tri ne porte que sur ce qui n’avance plus, et n’arrête rien sans accord', async () => {
  const t = await team(), sort = await prepareMission({ missions: t.graph }, t.at, { action: 'sort', pilot: t.vincent.path }, now);
  assert.equal(sort.agent, t.vincent); assert.match(sort.prompt, /Damien · mission 16 · .* · 13 jours/); assert.doesNotMatch(sort.prompt, /mission 17/); assert.match(sort.prompt, /attends mon accord/);
  await assert.rejects(prepareMission({ missions: t.graph }, t.at, { action: 'sort', pilot: t.vincent.path }, new Date(2026, 11, 17).getTime()), /Aucune mission/);
});

test('missions : une vue périmée ou un chemin étranger est refusé, et rien n’est écrit', async () => {
  const t = await team(), dir = path.join(t.vincent.path, 'handoff', 'damien'), before = await readdir(dir);
  await assert.rejects(ask(t, 'push', 'absent.md'), /a changé/); await assert.rejects(ask(t, 'effacer', 'absent.md'), /non reconnue/);
  await assert.rejects(prepareMission({ missions: t.graph }, t.at, { action: 'push', pilot: t.damien.path, executor: t.vincent.path, file: 'x' }), /a changé/);
  await assert.rejects(prepareMission({ missions: t.graph }, t.at, null), /non reconnue/);
  const read = side => file => readMission(t.graph, t.at, { pilot: t.vincent.path, executor: t.damien.path, side, file });
  assert.match((await read('pilot')('2026-12-28_110000_18-revue-prix.md')).text, /Quel prix/);
  await assert.rejects(read('pilot')('../../../secret.md'), /n’est plus/);
  assert.deepEqual(await readdir(dir), before);
});

test('missions : une nouvelle mission est toujours suivie par le responsable du département', async () => {
  const at = list => p => list.find(a => a.path === p), group = (lead, ...members) => ({ coordinatorPath: lead.path, members });
  const mk = (name, department = '/x') => ({ name, path: `/x/${name}`, department });
  const vincent = mk('Vincent'), damien = mk('Damien'), alice = mk('Alice'), hugo = mk('Hugo'), leo = mk('Léo', '/y'), agents = [vincent, damien, alice, hugo, leo];
  const link = (a, name = a.name, more = {}) => ({ name, targetPath: a.path, ...more });
  const coordination = { groups: [group(vincent, link(damien), link(alice))] };
  const missions = { groups: [group(vincent, link(damien, 'Damien', { evidence: [{ ownerPath: vincent.path }, { ownerPath: damien.path }] })), group(hugo, link(alice, 'Alice', { evidence: [{ ownerPath: hugo.path }] }))] };
  attachMissionLeads({ agents, coordination, missions });
  assert.deepEqual(agents.map(a => a.missionLead), [null, vincent.path, vincent.path, vincent.path, null]); assert.equal(vincent.leadsMissions, true);
  const go = (agent, action = 'open', more = {}) => prepareMission({ missions, coordination }, at(agents), { action, pilot: vincent.path, executor: agent.path, text: 'Refaire la page', ...more }, now);
  const sent = await go(damien);
  assert.equal(sent.agent, vincent); assert.match(sent.prompt, /confier ceci à Damien[\s\S]*« Refaire la page »[\s\S]*preuve exigée[\s\S]*J'approuve ce plan une seule fois/); assert.doesNotMatch(sent.prompt, /Mes paires/);
  await assert.rejects(go(damien, 'pair'), /a changé/);
  // Alice a un autre pilote : la mission reste chez Vincent, et la paire manquante est dictée des deux côtés.
  const paired = await go(alice), other = await go(alice, 'pair');
  assert.equal(paired.agent, vincent); assert.match(paired.prompt, /\| Alice \| Alice, \/x\/Alice \| \/x\/Alice\/handoff\/Vincent\/ \| pilote \| aucun \| aucun \| 29\/12\/2026 \|/);
  assert.equal(other.agent, alice); assert.match(other.prompt, /\| Vincent \| Vincent, \/x\/Vincent \| \/x\/Vincent\/handoff\/Alice\/ \| exécutant \|/);
  await assert.rejects(go(leo), /Aucun responsable/); await assert.rejects(go(vincent), /Aucun responsable/);
  await assert.rejects(go(damien, 'open', { pilot: hugo.path }), /a changé/); await assert.rejects(go(damien, 'open', { text: ' ' }), /Écrivez votre demande/);
  missions.groups.push(group(damien, link(vincent))); await assert.rejects(go(damien), /Corrigez la paire/);
});

test('missions : l’étape d’un plan se lit dans la demande', () => {
  const head = '# 20 · Demande : maquette\nMission : 20\n\n**Plan** : Refonte du site\nÉtape : 2 sur 3\n## Le plan\n1. Damien : textes validés\n2. Alice : maquette\n3. Damien : mise en ligne\n\n## But\n1. autre\n';
  assert.deepEqual(missionPlan(head), { title: 'Refonte du site', step: 2, total: 3, steps: ['Damien : textes validés', 'Alice : maquette', 'Damien : mise en ligne'], reviewed: false });
  assert.equal(missionPlan(`${head}Relecture : Responsable qualité\n`).reviewed, true);
  assert.deepEqual(missionPlan('Plan : Court\nÉtape : 1 sur 2\n').steps, []);
  for (const bad of ['', 'Plan : Sans étape\n', 'Plan : X\nÉtape : 4 sur 3\n', 'Plan : <titre court>\nÉtape : <numéro> sur <total>\n']) assert.equal(missionPlan(bad), null);
});

test('missions : dans un terminal déjà ouvert, la demande est collée sans être envoyée', () => {
  const written = [], terminals = { write: (id, data) => written.push([id, data]) };
  assert.deepEqual(pasteMission(terminals, { id: 's1' }, 'Ligne 1\nLigne 2\x1b[201~\r'), { ok: true, session: { id: 's1' }, pasted: true });
  assert.deepEqual(written, [['s1', '\x1b[200~Ligne 1\nLigne 2[201~\x1b[201~']]);
  assert.throws(() => pasteMission(terminals, { id: 's2', unattended: true }, 'x'), /travail seul/); assert.equal(written.length, 1);
});

test('missions : à la fin d’un plan, un seul livrable, lu seulement chez le pilote', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-plan-')), pilot = { name: 'Vincent', path: path.join(root, 'Vincent') }, damien = { name: 'Damien', path: path.join(root, 'Damien') }, alice = { name: 'Alice', path: path.join(root, 'Alice') };
  const agents = [pilot, damien, alice], at = p => agents.find(a => a.path === p), d = new Date(Date.now() - 86400000).toISOString().slice(0, 10), put = async (who, name, body, clos = '_clos') => { const dir = path.join(pilot.path, 'handoff', who, clos); await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, name), `${body}\n[fin de ${name}]\n`); };
  const plan = n => `Plan : Offre sécurité\nÉtape : ${n} sur 2\n## Le plan\n1. Alice : étude\n2. Damien : prix\n`;
  await mkdir(damien.path); await mkdir(alice.path);
  await put('Alice', `${d}_090000_21-demande-etude.md`, `# 21 · Demande : étude\n${plan(1)}`); await put('Alice', `${d}_100000_21-revue-etude.md`, '# 21 · Revue\nVerdict : accepté\n');
  await put('Damien', `${d}_110000_22-demande-prix.md`, `# 22 · Demande : prix\n${plan(2)}`, '');
  const graph = { groups: [{ coordinatorPath: pilot.path, members: [damien, alice].map(a => ({ name: a.name, targetPath: a.path })) }] }, read = async () => { await attachMissionExchanges(agents, graph); return graph.groups[0].plans; };
  assert.deepEqual(await read(), []); // la seconde étape est encore ouverte
  const ask = (action, more) => prepareMission({ missions: graph }, at, { action, pilot: pilot.path, ...more });
  const pushed = await ask('push', { executor: damien.path, file: `${d}_110000_22-demande-prix.md` }); assert.equal(pushed.agent, damien); assert.doesNotMatch(pushed.prompt, /Livrable/); // rien pour l'exécutant
  const inbox = path.join(damien.path, 'handoff', 'Vincent'); await mkdir(inbox, { recursive: true }); await writeFile(path.join(inbox, `${d}_120000_22-reponse-prix.md`), '# 22 · Réponse\n');
  await read(); const review = await ask('push', { executor: damien.path, file: `${d}_120000_22-reponse-prix.md` }); assert.equal(review.agent, pilot); assert.match(review.prompt, /étape 2 sur 2[\s\S]*seul livrable[\s\S]*livrables\/relecture\/[\s\S]*\nMoment : /); assert.match((await ask('brief', { executor: damien.path, file: `${d}_120000_22-reponse-prix.md` })).prompt, /Offre sécurité[\s\S]*Responsable qualité/);
  // Un plan mené sans la règle : terminé, sans livrable, il se réclame.
  await put('Damien', `${d}_130000_22-revue-prix.md`, '# 22 · Revue\nVerdict : accepté\n', '');
  let [done] = await read(); assert.equal(done.deliverable, ''); assert.equal(done.total, 2); assert.equal(done.id, '22'); assert.deepEqual(done.steps, ['Alice : étude', 'Damien : prix']);
  const gather = await ask('gather', { plan: done.title }); assert.equal(gather.agent, pilot); assert.match(gather.prompt, /Étape : 2 sur 2\nMoment : livrable/);
  await put('Damien', `${d}_140000_22-complement-livrable.md`, '# 22 · Complément : livrable\nPlan : Offre sécurité\n**Livrable** : `livrables/offre.md`\n');
  [done] = await read(); assert.equal(done.deliverable, 'livrables/offre.md'); assert.equal(graph.groups[0].members[0].exchanges.length, 0); await assert.rejects(ask('gather', { plan: done.title }), /a changé/);
  const show = () => readMission(graph, at, { pilot: pilot.path, plan: done.title }); await assert.rejects(show(), /pas à l’endroit/);
  await mkdir(path.join(pilot.path, 'livrables')); await writeFile(path.join(pilot.path, 'livrables', 'offre.md'), '# Offre'); assert.equal((await show()).text, '# Offre');
  await writeFile(path.join(damien.path, 'secret.md'), 'x'); await symlink(path.join(damien.path, 'secret.md'), path.join(pilot.path, 'livrables', 'lien.md')).catch(() => {});
  for (const bad of ['../Damien/secret.md', path.join(damien.path, 'secret.md'), 'livrables/lien.md']) await assert.rejects(readDeliverable(pilot, bad), /hors du dossier/);
  for (const bad of ['livrables/offre.docx', 'https://exemple.be/offre.md']) await assert.rejects(readDeliverable(pilot, bad), /en texte/);
});
