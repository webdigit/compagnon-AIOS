import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { backgroundWork, markBackgroundWork, memoryActivity } from './activity.mjs';

const now = Date.parse('2026-12-20T18:00:00Z');
const ago = min => new Date(now - min * 60_000).toISOString();

test('une tâche partie il y a 3 min, sans rapport depuis : au travail', () => {
  const agent = { schedules: [{ name: 'Passage du soir', lastRunAt: ago(3) }], metadata: { 'report.md': { modified: ago(60) } } };
  const w = backgroundWork(agent, now);
  assert.ok(w);
  assert.match(w.detail, /Passage du soir/);
});

test('une tâche dont le rapport est déjà réécrit : plus au travail', () => {
  const agent = { schedules: [{ name: 'Passage', lastRunAt: ago(10) }], metadata: { 'report.md': { modified: ago(2) } } };
  assert.equal(backgroundWork(agent, now), null);
});

test('une tâche partie il y a plus de 20 min : plus au travail', () => {
  assert.equal(backgroundWork({ schedules: [{ name: 'Passage', lastRunAt: ago(25) }] }, now), null);
});

test('une écriture dans la mémoire il y a 2 min : au travail ; il y a 15 min : au repos', () => {
  assert.match(backgroundWork({ activityAt: ago(2) }, now).detail, /A écrit dans sa mémoire/);
  assert.equal(backgroundWork({ activityAt: ago(15) }, now), null);
});

test('sans tâche ni écriture, ou avec des dates illisibles : rien', () => {
  assert.equal(backgroundWork({}, now), null);
  assert.equal(backgroundWork({ schedules: [{ lastRunAt: 'hier' }], activityAt: '' }, now), null);
});

test('markBackgroundWork pose background sur chaque compagnon', () => {
  const data = { agents: [{ activityAt: ago(1) }, {}] };
  markBackgroundWork(data, now);
  assert.ok(data.agents[0].background);
  assert.equal(data.agents[1].background, null);
});

test('memoryActivity retient la plus récente des dates : fichiers, journal, dépôts', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'aios-activity-'));
  await mkdir(path.join(dir, 'ai-memory', 'journal'), { recursive: true });
  await writeFile(path.join(dir, 'ai-memory', 'journal', 'x.md'), 'x');
    const recent = new Date(now - 60_000);
  await utimes(path.join(dir, 'ai-memory', 'journal', 'x.md'), recent, recent);
  await utimes(path.join(dir, 'ai-memory', 'journal'), recent, recent);
  assert.equal(await memoryActivity(dir, [ago(30)]), recent.toISOString());
  assert.equal(await memoryActivity(path.join(dir, 'absent'), []), null);
});

test('un fichier arrivé du cloud compte même si la date du dossier ne bouge pas', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'aios-activity-'));
  const old = new Date(now - 3 * 3600_000), recent = new Date(now - 2 * 60_000);
  const journal = path.join(dir, 'ai-memory', 'journal');
  const handoff = path.join(dir, 'handoff', 'Vincent');
  await mkdir(journal, { recursive: true });
  await mkdir(handoff, { recursive: true });
  await writeFile(path.join(journal, '2026-12-20-2104-run.md'), 'x');
  await utimes(path.join(journal, '2026-12-20-2104-run.md'), old, old);
  await writeFile(path.join(handoff, '2026-12-20_210524_D01-revue-decisions.md'), 'x');
  await utimes(path.join(handoff, '2026-12-20_210524_D01-revue-decisions.md'), recent, recent);
  for (const d of [journal, handoff, path.join(dir, 'handoff')]) await utimes(d, old, old);
  assert.equal(await memoryActivity(dir, []), recent.toISOString());
  await utimes(path.join(handoff, '2026-12-20_210524_D01-revue-decisions.md'), old, old);
  await utimes(path.join(journal, '2026-12-20-2104-run.md'), recent, recent);
  await utimes(journal, old, old);
  assert.equal(await memoryActivity(dir, []), recent.toISOString());
});

test('une session Claude Code active dans le dossier : au travail', async () => {
  const { sessionActivity, claudeProjectDir } = await import('./activity.mjs');
  assert.equal(claudeProjectDir('C:\\Users\\JC\\Mon Drive (a@b.com)\\Claude\\Vincent'), 'C--Users-JC-Mon-Drive--a-b-com--Claude-Vincent');
  const home = await mkdtemp(path.join(tmpdir(), 'aios-sessions-'));
  const agentPath = '/x/Vincent';
  await mkdir(path.join(home, claudeProjectDir(agentPath)), { recursive: true });
  const file = path.join(home, claudeProjectDir(agentPath), 's.jsonl');
  await writeFile(file, '{}\n');
  const when = new Date(now - 120_000);
  await utimes(file, when, when);
  assert.equal(await sessionActivity(home, agentPath), when.toISOString());
  assert.equal(await sessionActivity(home, '/x/Autre'), null);
  assert.match(backgroundWork({ sessionAt: when.toISOString() }, now).detail, /Session Claude en cours/);
  assert.equal(backgroundWork({ sessionAt: ago(15) }, now), null);
});
