import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { attachMissionExchanges } from './missions-exchange.mjs';
import { prepareMission, readMission } from './mission-actions.mjs';
import { createMissionNews } from './mission-news.mjs';
import { createPlanReview, ELSEWHERE_MS, fileStamp, RETRY_MS, verdictFile } from './plan-review.mjs';

const MIN = 60000;
async function scene() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-relecture-')), clock = { t: Date.now() }, qualityDir = path.join(root, 'rq'), sessions = [], launched = [];
  const agents = ['Vincent', 'Damien', 'Alice'].map(name => ({ name, path: path.join(root, name) })), [vincent, damien, alice] = agents; for (const a of agents) await mkdir(path.join(a.path, 'handoff'), { recursive: true });
  const put = async (file, text) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, `${text}\n[fin de ${path.basename(file)}]\n`); };
  const drop = async (from, to, minutes, name, text, clos = '') => { const f = `${fileStamp(clock.t + minutes * MIN)}_${name}.md`; await put(path.join(from.path, 'handoff', to.name, clos, f), text); return f; };
  const terminals = {
    findRunning: d => sessions.find(s => s.directory === d && s.running) || null, state: id => sessions.find(s => s.id === id), stop: id => { sessions.find(s => s.id === id).running = false; },
    write: (id, data) => { sessions.find(s => s.id === id).written = data; }
  };
  const open = (directory, mode, more = {}) => { const s = { id: String(sessions.length + 1), directory, mode, running: true, output: '', typed: false, changedAt: clock.t, ...more }; sessions.push(s); return s; };
  const make = () => createPlanReview({ file: path.join(root, 'relectures.json'), qualityDir, terminals, now: () => clock.t, launch: async (agent, mode, prompt, more) => { launched.push({ agent, mode, prompt, ...more }); return open(agent.path, mode); } });
  const news = createMissionNews({ file: path.join(root, 'vues.json'), now: () => clock.t }), ref = { reviews: make() };
  let data; const read = async () => {
    data = { agents, missions: { groups: [{ coordinatorPath: vincent.path, members: [damien, alice].map(a => ({ name: a.name, targetPath: a.path, status: 'confirmed' })) }] } };
    await attachMissionExchanges(agents, data.missions); await ref.reviews.attach(data); await news.attach(data); return data.missions.groups[0];
  };
  return { root, clock, qualityDir, vincent, damien, alice, sessions, launched, put, drop, open, make, ref, news, read, tick: async () => { await read(); return ref.reviews.tick(); }, data: () => data };
}
const plan = (step, total = 2) => `Plan : Offre sécurité\nÉtape : ${step} sur ${total}\n## Le plan\n1. Alice : étude\n2. Damien : prix\n`;
const ask = (s, moment, step, minutes = 0) => { const name = `${fileStamp(s.clock.t + minutes * MIN)}_offre.md`; return s.put(path.join(s.vincent.path, 'livrables', 'relecture', name), `# Relecture\nPlan : Offre sécurité\nÉtape : ${step} sur 2\nMoment : ${moment}\nÀ relire : livrables/offre.md\n## Demande de départ\nUne offre.\n`).then(() => name); };
const last = s => s.launched.at(-1);

test('relecture : le livrable passe par le Responsable qualité, puis le pilote est réveillé une fois', async () => {
  const s = await scene(); await s.put(path.join(s.vincent.path, 'livrables', 'offre.md'), '# Offre');
  await s.drop(s.vincent, s.damien, -60, '22-demande-prix', plan(2)); const answer = await s.drop(s.damien, s.vincent, -30, '22-reponse-prix', '# 22 · Réponse');
  s.open(s.vincent.path, 'mission'); assert.equal(await s.tick(), null); // aucune demande de relecture
  const name = await ask(s, 'livrable', 2);
  assert.ok(await s.tick()); assert.equal(last(s).mode, 'quality'); assert.ok(last(s).prompt.includes(path.join(s.vincent.path, 'livrables', 'offre.md'))); assert.match(last(s).prompt, /livrable final/);
  const settings = JSON.parse(await readFile(path.join(s.qualityDir, '.claude', 'settings.local.json'), 'utf8')); assert.ok(settings.permissions.deny.some(r => r.includes('Damien')));
  assert.match(await readFile(path.join(s.qualityDir, 'CLAUDE.md'), 'utf8'), /## La relecture d'un plan/);
  assert.equal((await s.read()).members[0].exchanges[0].review.state, 'review'); assert.equal(s.data().planReview.title, 'Offre sécurité'); assert.equal(s.data().planReview.pilotPath, s.vincent.path);
  await assert.rejects(prepareMission(s.data(), p => s.data().agents.find(a => a.path === p), { action: 'push', pilot: s.vincent.path, executor: s.damien.path, file: answer }), /relit ce travail/);
  assert.equal(await s.tick(), null); assert.equal(s.launched.length, 1);
  await s.put(verdictFile(s.qualityDir, s.vincent, name), '# Relecture\nVerdict : à corriger\nAvis : Le prix diffère entre deux étapes. Le reste tient.\n## Points\n1. x');
  await s.read(); assert.equal(s.data().planReview, null); assert.equal(s.sessions[1].running, true); // avis rendu : Vincent rentre à son bureau
  // Le terminal de Vincent, ouvert par AIOS et muet, laisse la place ; il reçoit l'avis.
  s.clock.t += 3 * MIN; assert.ok(await s.tick()); assert.equal(s.sessions[0].running, false); assert.equal(last(s).agent.path, s.vincent.path); assert.equal(last(s).mode, 'pair'); assert.match(last(s).prompt, /Corrige une seule fois[\s\S]*mission 22, avec Damien[\s\S]*Livrable : livrables\//); assert.equal(last(s).works[0].outbox, 'Damien'); assert.equal(last(s).works.length, 2);
  s.clock.t += MIN / 2; assert.equal(await s.tick(), null); assert.equal(s.sessions[1].running, true); s.clock.t += 2 * MIN; await s.tick(); assert.equal(s.sessions[1].running, false); // la session du Responsable qualité se referme
  await s.drop(s.vincent, s.alice, -90, '21-demande-etude', plan(1), '_clos'); await s.drop(s.vincent, s.alice, -80, '21-revue-etude', 'Verdict : accepté', '_clos');
  await s.drop(s.vincent, s.damien, 1, '22-revue-prix', '# 22 · Revue\nPlan : Offre sécurité\nLivrable : livrables/offre.md\nVerdict : accepté');
  const g = await s.read(); assert.equal(g.plans[0].deliverable, 'livrables/offre.md'); assert.match(g.plans[0].opinion, /prix diffère/); assert.equal(await s.tick(), null); assert.equal(s.launched.length, 2);
});

test('relecture : avant un choix, l’avis revient avec la question', async () => {
  const s = await scene(); await s.drop(s.vincent, s.damien, -60, '22-demande-prix', plan(1)); await s.drop(s.damien, s.vincent, -30, '22-reponse-prix', '# 22'); s.open(s.vincent.path, 'pair', { running: true });
  const name = await ask(s, 'décision', 1); await s.tick(); assert.match(last(s).prompt, /avant un choix/); s.sessions[0].running = false;
  await s.put(verdictFile(s.qualityDir, s.vincent, name), 'Verdict : rien à corriger\nAvis : Les options sont honnêtes.'); await s.tick(); assert.match(last(s).prompt, /décision opérateur nécessaire/);
  await s.drop(s.vincent, s.damien, 5, '22-revue-prix', '# 22\nVerdict : décision opérateur nécessaire'); const x = (await s.read()).members[0].exchanges[0]; assert.equal(x.waitingFor, 'operator'); assert.equal(x.opinion, 'Les options sont honnêtes.'); assert.equal(x.review, undefined); assert.equal(x.unread, true);
});

test('relecture : sans avis après deux essais, le pilote continue ; puis AIOS s’arrête', async () => {
  const s = await scene(); await s.drop(s.vincent, s.damien, -60, '22-demande-prix', plan(2)); await s.drop(s.damien, s.vincent, -30, '22-reponse-prix', '# 22'); await ask(s, 'livrable', 2);
  assert.equal(await s.tick(), null); s.clock.t += ELSEWHERE_MS + MIN; // née ailleurs : on laisse sa chance à l'autre ordinateur
  for (const mode of ['quality', 'quality', 'pair', 'pair']) { assert.ok(await s.tick(), mode); assert.equal(last(s).mode, mode); assert.equal(await s.tick(), null); s.sessions.at(-1).running = false; s.ref.reviews = s.make(); assert.equal(await s.tick(), null); s.clock.t += RETRY_MS + MIN; }
  assert.match(last(s).prompt, /n'a pas pu rendre d'avis/); assert.equal(await s.tick(), null); assert.equal((await s.read()).members[0].exchanges[0].review.state, 'stopped');
});

test('relecture : le terminal de l’opérateur reçoit l’avis sans la touche Entrée', async () => {
  const s = await scene(); await s.drop(s.vincent, s.damien, -60, '22-demande-prix', plan(2)); await s.drop(s.damien, s.vincent, -30, '22-reponse-prix', '# 22'); const mine = s.open(s.vincent.path, 'session', { typed: true }), name = await ask(s, 'livrable', 2);
  await s.put(verdictFile(s.qualityDir, s.vincent, name), 'Verdict : rien à corriger\nAvis : Bon.'); assert.equal(await s.tick(), null); s.clock.t += 3 * MIN; await s.tick(); assert.equal(mine.running, true); assert.ok(mine.written.endsWith('\x1b[201~')); assert.equal(s.launched.length, 0); assert.equal((await s.read()).members[0].exchanges[0].review.pasted, true);
});

test('pastille : le terminé d’avant ne compte pas, une étape de plan non plus, et ouvrir fait baisser', async () => {
  const s = await scene(), done = async (id, m, clos = '_clos') => { await s.drop(s.vincent, s.damien, m - 20, `${id}-demande-x`, `# ${id} · Demande : x`, clos); await s.drop(s.damien, s.vincent, m - 10, `${id}-reponse-x`, `# ${id} · fait`, clos); await s.drop(s.vincent, s.damien, m, `${id}-revue-x`, 'Verdict : accepté', clos); };
  await done('05', -5); const count = async () => { const g = await s.read(); return [...g.plans, ...g.members.flatMap(m => [...m.done, ...m.exchanges])].filter(x => x.unread).length; };
  assert.equal(await count(), 0); assert.equal((await s.read()).members[0].done.length, 1);
  await done('06', 5); await s.drop(s.vincent, s.alice, 1, '21-demande-etude', plan(1)); await s.drop(s.vincent, s.alice, 6, '21-revue-etude', 'Verdict : accepté'); await done('U07', 7); assert.equal(await count(), 1);
  const d = (await s.read()).members[0].done.find(d => d.id === '06'), at = p => s.data().agents.find(a => a.path === p), req = { pilot: s.vincent.path, executor: s.damien.path, done: '06', stamp: d.stamp };
  assert.match((await readMission(s.data().missions, at, { ...req, side: 'executor' })).text, /fait/); assert.match((await readMission(s.data().missions, at, { ...req, side: 'pilot' })).text, /accepté/);
  await s.news.open(d.newsKey); assert.equal(await count(), 0); await assert.rejects(s.news.open('inconnue'), /a changé/);
});
