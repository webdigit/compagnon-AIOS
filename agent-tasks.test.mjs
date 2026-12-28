import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAgentTasks, normalizeTask, normalizeWhen, previousDue, nextDue, whenFromRule, taskPrompt, endMark, readSourceText, RETRY_MS, CLOSE_MS, QUIET_MS } from './agent-tasks.mjs';

const at = (d, h = 0, m = 0, month = 11) => new Date(2026, month, d, h, m).getTime(), MIN = 60000; // le 28/12/2026 est un lundi
const daily = { every: 'day', times: ['08:00', '14:00'] };
async function bench({ start = at(28, 7), schedules = [] } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aios-taches-')), file = path.join(dir, 'taches.json'), alice = { path: path.join(dir, 'Alice'), name: 'Alice', schedules }, clock = { now: start }, sessions = new Map(), sent = []; let refuse = '';
  const terminals = {
    state: id => { if (!sessions.has(id)) throw Error('absente'); return sessions.get(id); }, stop: id => { sessions.get(id).running = false; },
    findRunning: d => [...sessions.values()].find(s => s.directory === d && s.running) || null
  };
  const launch = async (agent, prompt) => { if (refuse) throw Error(refuse); const s = { id: `s${sessions.size}`, directory: agent.path, running: true, typed: false, output: prompt, changedAt: clock.now }; sessions.set(s.id, s); sent.push(prompt); return s; };
  const make = () => createAgentTasks({ file, terminals, launch, now: () => clock.now }), tasks = make();
  const view = async (t = tasks) => { await t.attach({ agents: [alice] }); return alice.tasks; };
  const finish = () => { const s = [...sessions.values()].at(-1), code = /FINI et (\d+)/.exec(s.output)[1]; s.output += `\r\n\x1b[1m${endMark(code)}\x1b[0m`; };
  return { file, alice, clock, sessions, sent, tasks, make, view, finish, refuse: text => { refuse = text; }, tick: (t = tasks) => t.tick([alice]) };
}

test('horaires : passage précédent et suivant, jours de semaine et fin de mois', () => {
  assert.equal(previousDue(daily, at(28, 8)), at(28, 8)); assert.equal(previousDue(daily, at(28, 7, 59)), at(27, 14)); assert.equal(nextDue(daily, at(28, 8)), at(28, 14));
  const week = { every: 'week', days: [1, 7], times: ['09:30'] }; assert.equal(previousDue(week, at(28, 9)), at(27, 9, 30)); assert.equal(nextDue(week, at(28, 10)), new Date(2027, 0, 3, 9, 30).getTime());
  assert.equal(nextDue({ every: 'month', day: 31, times: ['09:00'] }, at(1, 0, 0, 10)), at(30, 9, 0, 10)); assert.equal(nextDue({ every: 'month', day: 31, times: ['09:00'] }, new Date(2027, 1, 1).getTime()), new Date(2027, 1, 28, 9).getTime());
  assert.equal(previousDue({ every: 'month', day: 1, times: ['09:00'] }, at(1, 8)), at(1, 9, 0, 10));
  for (const bad of [{}, { every: 'day', times: [] }, { every: 'day', times: ['25:00'] }, { every: 'week', days: [], times: ['08:00'] }, { every: 'month', day: 32, times: ['08:00'] }]) assert.throws(() => normalizeWhen(bad));
});
test('horaire d’une tâche reprise : exact, ou laissé à choisir', () => {
  assert.deepEqual(whenFromRule('0 8,14 * * 1-5'), { every: 'week', days: [1, 2, 3, 4, 5], times: ['08:00', '14:00'] }); assert.deepEqual(whenFromRule('30 9 1 * *'), { every: 'month', day: 1, times: ['09:30'] });
  assert.deepEqual(whenFromRule('0 9 * * 0'), { every: 'week', days: [7], times: ['09:00'] }); assert.equal(whenFromRule('0 */2 * * *').times.length, 12); assert.deepEqual(whenFromRule('FREQ=WEEKLY;BYDAY=MO,TH;BYHOUR=9;BYMINUTE=30'), { every: 'week', days: [1, 4], times: ['09:30'] });
  for (const rule of ['', '*/5 * * * *', '0 9 1,15 * *', '0 9 1 1 *', '0 9 1 * 1', 'FREQ=MINUTELY;INTERVAL=5', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;BYHOUR=9', 'FREQ=MONTHLY;BYDAY=2MO;BYHOUR=9']) assert.equal(whenFromRule(rule), null, rule);
});
test('consigne : le nom vient de la phrase, la demande ne contient pas le mot de fin', () => {
  const t = normalizeTask({ text: ' Trie les e-mails. N’envoie rien. ', when: daily }); assert.equal(t.name, 'Trie les e-mails'); assert.throws(() => normalizeTask({ text: ' ', when: daily })); assert.throws(() => normalizeTask({ text: 'a\u001b[0m', when: daily }));
  const prompt = taskPrompt(t, { now: at(28, 10), due: at(28, 8), late: true, code: '4821' }); assert.ok(!prompt.includes(endMark('4821'))); assert.match(prompt, /aucun droit de plus/); assert.match(prompt, /prévue le 2026-12-28 08:00/);
});
test('une tâche part à l’heure, une seule fois, et se referme une fois finie', async () => {
  const b = await bench(); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); assert.equal(await b.tick(), null);
  b.clock.now = at(28, 8, 1); assert.equal((await b.tick()).task.name, 'Trie'); assert.equal(await b.tick(), null); assert.equal((await b.view())[0].state, 'running'); assert.doesNotMatch(b.sent[0], /prévue le/);
  b.finish(); b.clock.now += MIN; await b.tick(); let [t] = await b.view(); assert.equal(t.last.state, 'done'); assert.ok(b.sessions.get('s0').running); b.clock.now += CLOSE_MS; await b.tick(); assert.ok(!b.sessions.get('s0').running);
  b.clock.now = at(28, 14); assert.ok(await b.tick()); assert.equal(b.sent.length, 2); b.sessions.get('s1').running = false; await b.tick(); [t] = await b.view(); assert.equal(t.last.state, 'stopped');
});
test('AIOS fermé trois jours : un seul rattrapage, annoncé', async () => {
  const b = await bench({ start: at(20, 7) }); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); b.clock.now = at(23, 9); const t = b.make();
  assert.equal((await b.tick(t)).task.late, true); assert.match(b.sent[0], /prévue le 2026-12-23 08:00/); b.sessions.get('s0').running = false; await b.tick(t); assert.equal(await b.tick(t), null); assert.equal(b.sent.length, 1);
});
test('créer, changer d’horaire ou réactiver ne rattrape rien', async () => {
  const b = await bench({ start: at(28, 10) }), { id } = await b.tasks.save(b.alice, { text: 'Trie', when: daily }); assert.equal(await b.tick(), null);
  await b.tasks.save(b.alice, { id, text: 'Trie', when: { every: 'day', times: ['09:00'] } }); assert.equal(await b.tick(), null);
  await b.tasks.setEnabled(b.alice, id, false); b.clock.now = at(29, 10); assert.equal(await b.tick(), null); await b.tasks.setEnabled(b.alice, id, true); assert.equal(await b.tick(), null); b.clock.now = at(30, 9); assert.ok(await b.tick());
});
test('agent occupé : la tâche attend, sans toucher à la session ouverte', async () => {
  const b = await bench(); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); b.clock.now = at(28, 8);
  b.sessions.set('moi', { id: 'moi', directory: b.alice.path, running: true, typed: true, output: '' }); assert.equal(await b.tick(), null); b.sessions.delete('moi'); b.alice.background = { since: 1 }; assert.equal(await b.tick(), null); b.alice.background = null; assert.ok(await b.tick());
});
test('une tâche sans fin annoncée laisse la place au passage suivant, sauf si quelqu’un y a tapé', async () => {
  const b = await bench(); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); b.clock.now = at(28, 8); await b.tick(); const s = b.sessions.get('s0'); s.typed = true; b.clock.now = at(28, 14); assert.equal(await b.tick(), null);
  s.typed = false; s.changedAt = b.clock.now - QUIET_MS + MIN; assert.equal(await b.tick(), null); s.changedAt -= MIN; assert.ok(await b.tick()); assert.ok(!s.running);
});
test('deux AIOS ouverts sur le même fichier : un seul départ', async () => {
  const b = await bench(), other = b.make(); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); b.clock.now = at(28, 8);
  await b.tick(); b.sessions.get('s0').directory = 'ailleurs'; assert.equal(await b.tick(other), null); assert.equal(b.sent.length, 1);
});
test('terminal impossible à ouvrir : trois essais, puis l’échec est affiché', async () => {
  const b = await bench(); await b.tasks.save(b.alice, { text: 'Trie', when: daily }); b.clock.now = at(28, 8); b.refuse('CLI absent');
  for (let i = 0; i < 3; i++) { await assert.rejects(b.tick(), /CLI absent/); if (i < 2) assert.equal(await b.tick(), null); b.clock.now += RETRY_MS; }
  assert.equal(await b.tick(), null); const [t] = await b.view(); assert.equal(t.last.state, 'failed'); assert.equal(t.error, 'CLI absent'); b.refuse(''); b.clock.now = at(28, 14); assert.ok(await b.tick()); assert.equal((await b.view())[0].error, '');
});
test('reprise : jamais tant que l’ancienne est activée, puis au passage suivant', async () => {
  const old = { host: 'Claude', id: 'veille', name: 'Veille', state: 'Active' }, b = await bench({ schedules: [old] }), source = { host: 'Claude', id: 'veille' }, { id } = await b.tasks.save(b.alice, { text: 'Veille', when: daily, source });
  await assert.rejects(b.tasks.save(b.alice, { text: 'Veille', when: daily, source }), /déjà reprise/); assert.equal((await b.view())[0].state, 'waiting'); await assert.rejects(b.tasks.confirmSource(b.alice, id), /encore activée/);
  b.clock.now = at(28, 9); assert.equal(await b.tick(), null); old.state = 'Désactivée'; assert.equal(await b.tick(), null, 'le passage de 8 h a été fait par l’ancienne'); assert.equal((await b.view())[0].state, 'active');
  b.alice.schedules = []; b.clock.now = at(28, 14); assert.ok(await b.tick(), 'l’ancienne supprimée ensuite ne bloque plus');
  b.sessions.get('s0').running = false; b.alice.schedules = [{ ...old, state: 'Active' }]; b.clock.now = at(29, 8); assert.equal(await b.tick(), null, 'ancienne réactivée');
});
test('reprise d’une tâche partie dans le cloud : attend que la personne dise qu’elle est arrêtée', async () => {
  const b = await bench({ schedules: [{ host: 'Claude', id: 'v', name: 'V', state: 'Partie dans le cloud' }] }), { id } = await b.tasks.save(b.alice, { text: 'V', when: daily, source: { host: 'Claude', id: 'v' } });
  b.clock.now = at(28, 8); assert.equal(await b.tick(), null); assert.equal((await b.view())[0].takeover.status, 'cloud'); await b.tasks.confirmSource(b.alice, id); assert.equal(await b.tick(), null); b.clock.now = at(28, 14); assert.ok(await b.tick());
});
test('fichier abîmé : signalé, jamais écrasé ; suppression', async () => {
  const b = await bench(), { id } = await b.tasks.save(b.alice, { text: 'Trie', when: daily }); await b.tasks.remove(b.alice, id); assert.deepEqual(await b.view(), []);
  await writeFile(b.file, '{abîmé'); await b.view(); assert.match(b.alice.tasksError, /illisibles/); await assert.rejects(b.tasks.save(b.alice, { text: 'x', when: daily })); assert.equal(await readFile(b.file, 'utf8'), '{abîmé');
});
test('consigne d’une tâche de Claude ou de Codex, sans son en-tête', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aios-source-')); await mkdir(path.join(dir, 'veille')); await writeFile(path.join(dir, 'veille', 'SKILL.md'), '---\nname: veille\ndescription: x\n---\n\nLis la presse.\n'); await writeFile(path.join(dir, 'veille', 'automation.toml'), 'id = "veille"\nprompt = "Lis \\"tout\\"."\n');
  assert.equal(await readSourceText({ host: 'Claude', id: 'veille' }, { claudeTasks: [dir] }), 'Lis la presse.'); assert.equal(await readSourceText({ host: 'Codex', id: 'veille' }, { codexAutomations: dir }), 'Lis "tout".'); assert.equal(await readSourceText({ host: 'Claude', id: '../veille' }, { claudeTasks: [dir] }), '');
});
