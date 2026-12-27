import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeMeeting, meetingDue, meetingStage, readMeeting, parsePractices, pilotSlug, meetingLaunch, permissionPath, qualitySettings, qualityArguments, meetingVersionOk } from './team-meeting.mjs';

test('réglage de réunion : défauts sûrs et valeurs bornées', () => {
  assert.deepEqual(normalizeMeeting(), { enabled: true, days: 7, last: null, date: null });
  assert.deepEqual(normalizeMeeting({ enabled: false, days: 3, last: 'x', date: '2026-12-21' }), { enabled: false, days: 7, last: null, date: '2026-12-21' });
  const now = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(meetingDue({}, now), true);
  assert.equal(meetingDue({ last: '2026-12-18T10:00:00Z' }, now), false);
  assert.equal(meetingDue({ last: '2026-12-14T10:00:00Z' }, now), true);
  assert.equal(meetingDue({ enabled: false }, now), false);
  assert.equal(meetingVersionOk('0.53.0'), true); assert.equal(meetingVersionOk('0.52.1'), false);
});

test('étapes lues sur les fichiers', () => {
  assert.equal(meetingStage(null), 'idle');
  assert.equal(meetingStage({ proposals: 'partial', verdict: 'missing', summary: 'missing' }), 'proposals');
  assert.equal(meetingStage({ proposals: 'ready', verdict: 'partial', summary: 'missing' }), 'review');
  assert.equal(meetingStage({ proposals: 'ready', verdict: 'ready', summary: 'partial' }), 'apply');
  assert.equal(meetingStage({ proposals: 'ready', verdict: 'ready', summary: 'ready' }), 'done');
});

test('pratiques : seules les lignes réelles en essai ou généralisées', () => {
  const text = `| # | Pratique | Cible | Cas | Statut | Chez | Depuis |
|---|---|---|---|---|---|---|
| \`BP01\` | \`<geste observable>\` | membres | x | en essai | a | d |
| BP02 | Citer deux sources lues avant d'écrire absent | membres | Vincent · 12/12 | généralisée | tous | 21/12/2026 |
| BP03 | Vieille pratique | membres | x | retirée | tous | 01/12/2026 |
| BP04 | Relire la file avant de conclure | pilote | Vincent | en essai | Vincent | 21/12/2026 |`;
  assert.deepEqual(parsePractices(text).map(p => [p.id, p.status]), [['BP02', 'généralisée'], ['BP04', 'en essai']]);
  assert.equal(pilotSlug({ folderName: 'Vincent Équipe' }), 'vincent-equipe');
});

test('la réunion avance en trois temps, sans rien écrire chez le pilote', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-meeting-'));
  const pilotPath = path.join(root, 'Vincent'), memberPath = path.join(root, 'Plume'), qualityDir = path.join(root, 'aios', 'responsable-qualite');
  await mkdir(path.join(pilotPath, 'ai-memory'), { recursive: true }); await mkdir(path.join(memberPath, 'ai-memory'), { recursive: true });
  const pilot = { path: pilotPath, name: 'Vincent', folderName: 'Vincent', version: '0.53.0', team: { members: [] } };
  const member = { path: memberPath, name: 'Plume' };
  const now = new Date(2026, 11, 21, 10, 0).getTime();
  await assert.rejects(meetingLaunch({ step: 'open', pilot: { ...pilot, version: '0.52.0' }, qualityDir, now }), /0\.53\.0/);
  await assert.rejects(meetingLaunch({ step: 'open', pilot, qualityDir, running: () => ({ id: 's1', mode: 'session' }), now }), /terminal/);
  const open = await meetingLaunch({ step: 'open', pilot, qualityDir, members: [member], now });
  assert.equal(open.mode, 'meeting'); assert.equal(open.patch.date, '2026-12-21');
  assert.match(open.prompt, /^\[réunion d'équipe · AIOS · 2026-12-21 10:00\]/);
  assert.match(open.prompt, /reunion\/2026-12-21\/propositions\.md/);
  const settings = { ...open.patch };
  assert.equal((await readMeeting(pilot, qualityDir, settings)).stage, 'proposals');
  // Terminal fermé en cours de route : la reprise garde la date et demande d'aller au bout.
  const later = now + 3 * 3600000;
  const resume = await meetingLaunch({ step: 'open', pilot, settings, qualityDir, now: later });
  assert.equal(resume.patch, null); assert.match(resume.prompt, /Reprise : la réunion a été interrompue/);
  assert.match(resume.prompt, /reunion\/2026-12-21\/propositions\.md/);
  // Une session de réunion encore ouverte reçoit la suite au lieu d'un second terminal.
  const into = await meetingLaunch({ step: 'open', pilot, settings, qualityDir, running: () => ({ id: 's2', mode: 'meeting' }), now: later });
  assert.equal(into.send.id, 's2');
  // Au-delà de deux jours, la réunion interrompue n'est plus reprise : une nouvelle s'ouvre.
  const fresh = await meetingLaunch({ step: 'open', pilot, settings, qualityDir, now: now + 4 * 86400000 });
  assert.equal(fresh.patch.date, '2026-12-25'); assert.doesNotMatch(fresh.prompt, /Reprise/);
  assert.deepEqual(await meetingLaunch({ step: 'abandon', pilot, settings, qualityDir, now }), { abandon: true, patch: { date: null } });
  await assert.rejects(meetingLaunch({ step: 'quality', pilot, settings, qualityDir, now }), /pas encore prêtes/);
  const dir = path.join(pilotPath, 'ai-memory', 'reunion', '2026-12-21');
  await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, 'propositions.md'), 'L1 …\n\n[fin de propositions.md]\n');
  assert.equal((await readMeeting(pilot, qualityDir, settings)).stage, 'review');
  const quality = await meetingLaunch({ step: 'quality', pilot, settings, qualityDir, members: [member], now });
  assert.equal(quality.target.path, qualityDir); assert.equal(quality.mode, 'quality');
  assert.match(quality.prompt, /verdicts[\\/]vincent-2026-12-21\.md/);
  assert.match(quality.prompt, /Plume : .*report\.md/);
  assert.match(await readFile(path.join(qualityDir, 'CLAUDE.md'), 'utf8'), /Responsable qualité/);
  const local = JSON.parse(await readFile(path.join(qualityDir, '.claude', 'settings.local.json'), 'utf8'));
  assert.ok(local.permissions.additionalDirectories.includes(path.resolve(pilotPath)));
  assert.ok(local.permissions.deny.some(d => d.startsWith('Write(') && d.includes('Vincent')));
  await writeFile(path.join(qualityDir, 'verdicts', 'vincent-2026-12-21.md'), 'verdict\n[fin de vincent-2026-12-21.md]\n');
  assert.equal((await readMeeting(pilot, qualityDir, settings)).stage, 'apply');
  const apply = await meetingLaunch({ step: 'apply', pilot, settings, qualityDir, now });
  assert.match(apply.prompt, /Second temps/);
  // Le second temps part aussi dans une session ouverte à la main chez le pilote.
  assert.equal((await meetingLaunch({ step: 'apply', pilot, settings, qualityDir, running: () => ({ id: 's3', mode: 'session' }), now })).send.id, 's3');
  await writeFile(path.join(dir, 'resume.md'), '**Entrent** : BP05.\n[fin de resume.md]\n');
  const done = await readMeeting(pilot, qualityDir, settings);
  assert.equal(done.stage, 'done'); assert.equal(done.summary, 'Entrent : BP05.');
});

test('chemins de permission de Claude Code', () => {
  if (process.platform === 'win32') assert.equal(permissionPath('C:\\Users\\JC\\Drive'), '//c/Users/JC/Drive');
  else assert.equal(permissionPath('/home/jc/Drive'), '//home/jc/Drive');
  // « Mon Drive (adresse) » : la parenthèse fermerait la règle Read(…) trop tôt.
  if (process.platform === 'win32') assert.equal(permissionPath('C:\\Users\\JC\\Mon Drive (a@b.c)\\Claude'), '//c/Users/JC/Mon Drive ?a@b.c?/Claude');
  else assert.equal(permissionPath('/home/jc/Mon Drive (a@b.c)/Claude'), '//home/jc/Mon Drive ?a@b.c?/Claude');
  assert.ok(!qualitySettings(['/x/Mon Drive (a)/V']).permissions.allow[0].slice(5, -1).includes(')'));
  for (const tool of ['Bash', 'PowerShell', 'Monitor', 'mcp__*']) assert.ok(qualitySettings(['/a']).permissions.deny.includes(tool));
  assert.deepEqual(qualityArguments('quality', 'codex').slice(0, 2), ['--sandbox', 'workspace-write']);
  assert.deepEqual([...qualityArguments('session', 'codex'), ...qualityArguments('quality', 'claude')], []);
});
