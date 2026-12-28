import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assignSchedules, claudeTasksFromDocument, codexTaskFromToml, describeCron, describeRRule, loadScheduleSources, normalizeSchedulePath } from './schedules.mjs';

const vincent = 'C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\Vincent';
const planning = 'C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\GESTION PLANNING';
const amandine = 'C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\Triage Email Siftbox';
const agents = [
  { path: vincent, name: 'Vincent' },
  { path: planning, name: 'GESTION PLANNING' },
  { path: amandine, name: 'Amandine' },
  { path: 'C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\Damien', name: 'Damien' }
];

test('horaires Claude et Codex lus en français', () => {
  assert.equal(describeCron('0 8 * * *'), 'Tous les jours à 8 h');
  assert.equal(describeCron('0 9 * * 1-5'), 'Du lundi au vendredi à 9 h');
  assert.equal(describeCron('0 8,14 * * *'), 'Tous les jours à 8 h et à 14 h');
  assert.equal(describeCron('30 8 * * 1'), 'Chaque lundi à 8 h 30');
  assert.equal(describeCron('0 8 1 * *'), 'Le 1er de chaque mois à 8 h');
  assert.equal(describeCron('0 8 1,15 * *'), 'Le 1er et le 15 de chaque mois à 8 h');
  assert.equal(describeCron('0 9 * * 1,3,5'), 'Chaque lundi, mercredi et vendredi à 9 h');
  assert.equal(describeCron('0 9 * * 7'), 'Chaque dimanche à 9 h');
  assert.equal(describeCron('0 9 * * 0,6'), 'Le week-end à 9 h');
  assert.equal(describeCron('0 8,12,18 * * *'), 'Tous les jours à 8 h, à 12 h et à 18 h');
  assert.equal(describeCron('*/15 * * * *'), 'Toutes les 15 minutes');
  assert.equal(describeCron('0 */2 * * 1-5'), 'Du lundi au vendredi, toutes les 2 heures');
  assert.equal(describeCron('0 8-18 * * 1-5'), 'Du lundi au vendredi, toutes les heures de 8 h à 18 h');
  assert.equal(describeCron('0 * * * *'), 'Toutes les heures');
  // Ce qu'on ne sait pas dire juste reste brut : pas régulier, un seul mois, deux conditions de jour.
  for (const raw of ['*/7 * * * *', '0 8 1 6 *', '0 8 1 * 1', '0 25 * * *', '0 8 * *']) assert.equal(describeCron(raw), `Horaire ${raw}`);
  assert.equal(describeRRule('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=30'), 'Du lundi au vendredi à 9 h 30');
  assert.equal(describeRRule('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;BYHOUR=9'), 'Toutes les 2 semaines, chaque lundi à 9 h');
  assert.equal(describeRRule('FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=8'), 'Le 1er de chaque mois à 8 h');
  assert.equal(describeRRule('FREQ=DAILY;BYHOUR=8,14'), 'Tous les jours à 8 h et à 14 h');
  assert.equal(describeRRule('FREQ=MONTHLY;BYDAY=2TU'), 'Horaire FREQ=MONTHLY;BYDAY=2TU');
  assert.equal(describeRRule('FREQ=MINUTELY;INTERVAL=5'), 'Toutes les 5 minutes');
  assert.equal(describeRRule('FREQ=MINUTELY;INTERVAL=15;COUNT=2'), 'Toutes les 15 minutes, 2 passages');
  assert.equal(describeRRule('FREQ=DAILY'), 'Tous les jours');
});

test('chaque tâche reste sur le compagnon dont le dossier est visé', () => {
  const now = Date.parse('2026-11-02T11:00:00.000Z');
  const claude = claudeTasksFromDocument({
    scheduledTasks: [
      { id: 'planning-quotidien', cronExpression: '0 8 * * *', enabled: false, userSelectedFolders: ['C:\\Users\\Jean\\Claude\\Projects\\GESTION PLANNING'], lastRunAt: '2026-09-23T07:28:02.075Z', migratedToRemote: { triggerId: 'trig_secret', via: 'sweep' }, observedToolUse: { promptSalt: 'secret-salt' } },
      { id: 'triage-emails', cronExpression: '0 8,14 * * *', enabled: false, displayName: 'Triage des e-mails', userSelectedFolders: ['C:\\Users\\Jean\\Claude\\Projects\\Triage Email Siftbox'], migratedToRemoteAt: '2026-09-23T07:37:07.325Z' },
      { id: 'smartsearchwp--session-quotidienne-1hjour', cronExpression: '0 9 * * 1-5', enabled: false, userSelectedFolders: ['C:\\Users\\Jean\\Claude\\Projects\\SMARTSEARCHWP'] },
      { id: 'deja-faite', fireAt: Date.parse('2026-09-03T06:00:00.000Z'), enabled: false, userSelectedFolders: [amandine] },
      { id: 'sans-dossier', cronExpression: '0 8 * * *', enabled: true, userSelectedFolders: [] }
    ]
  }, now);
  const codex = [{ ...codexTaskFromToml('id = "suivi-abc"\nname = "Suivi ABC"\nprompt = "secret de mission"\nstatus = "ACTIVE"\nrrule = "FREQ=MINUTELY;INTERVAL=5"\ntarget_thread_id = "01a13e61-519a-7ce2-b376-c3ee72c32700"\n'), targets: [normalizeSchedulePath(`\\\\?\\${vincent}`)] }, { ...codexTaskFromToml('id = "test-leo"\nname = "Test de Léo"\nstatus = "PAUSED"\nrrule = "FREQ=MINUTELY;INTERVAL=15;COUNT=2"\ntarget_thread_id = "01a106e2-1348-7f71-8f18-c09424446d7c"\n'), targets: ['C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\TEST COMPAGNON CODEX'] }];
  const lists = assignSchedules(agents, [...claude, ...codex]);
  const of = folder => lists.get(folder.toLowerCase());
  assert.deepEqual(of(vincent).map(task => task.name), ['Suivi ABC']);
  assert.equal(of(vincent)[0].state, 'Active');
  assert.equal(of(vincent)[0].schedule, 'Toutes les 5 minutes');
  assert.equal(of(planning)[0].name, 'planning-quotidien');
  assert.equal(of(planning)[0].state, 'Partie dans le cloud');
  assert.equal(of(planning)[0].detail, 'Copie locale arrêtée. La suite active n’est pas lisible depuis ce PC.');
  assert.deepEqual(of(planning)[0].targets, ['C:\\Users\\Jean\\Claude\\Projects\\GESTION PLANNING']);
  assert.deepEqual(of(amandine).map(task => [task.name, task.state]), [['Triage des e-mails', 'Partie dans le cloud'], ['deja-faite', 'Déjà passée']]);
  assert.equal(of('C:\\Users\\Jean\\Mon\u00a0Drive\\Claude\\Damien').length, 0);
  assert.equal(JSON.stringify([...lists.values()]).includes('trig_secret'), false);
  assert.equal(JSON.stringify([...lists.values()]).includes('secret-salt'), false);
  assert.equal(JSON.stringify([...lists.values()]).includes('secret de mission'), false);
  const ambiguous = assignSchedules([{ path: 'C:\\Un\\GESTION PLANNING' }, { path: 'C:\\Deux\\GESTION PLANNING' }], claude.filter(task => task.id === 'planning-quotidien'));
  assert.equal([...ambiguous.values()].every(list => list.length === 0), true);
});

test('les fichiers locaux alimentent la fiche sans recopier le prompt', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-schedules-'));
  const claudeRoot = path.join(root, 'claude-sessions', 'compte', 'session');
  const codexDir = path.join(root, 'automations', 'suivi');
  await mkdir(claudeRoot, { recursive: true });
  await mkdir(codexDir, { recursive: true });
  await writeFile(path.join(claudeRoot, 'scheduled-tasks.json'), JSON.stringify({ scheduledTasks: [{ id: 'revue', cronExpression: '0 8 * * *', enabled: true, userSelectedFolders: [planning] }] }));
  await writeFile(path.join(codexDir, 'automation.toml'), 'id = "suivi-abc"\nname = "Suivi ABC"\nprompt = "ne pas afficher"\nstatus = "ACTIVE"\nrrule = "FREQ=MINUTELY;INTERVAL=5"\ntarget_thread_id = "thread-vincent-0001"\n');
  const loaded = await loadScheduleSources({
    claudeRoots: [path.join(root, 'claude-sessions')],
    claudeFiles: [path.join(root, 'absent.json')],
    codexAutomations: path.join(root, 'automations'),
    codexState: path.join(root, 'absent.sqlite')
  }, { openThreads: async () => new Map([['thread-vincent-0001', `\\\\?\\${vincent}`]]) });
  assert.equal(loaded.error, '');
  const lists = assignSchedules(agents, loaded.tasks);
  assert.equal(lists.get(planning.toLowerCase())[0].state, 'Active');
  assert.equal(lists.get(vincent.toLowerCase())[0].host, 'Codex');
  assert.equal(JSON.stringify(loaded.tasks).includes('ne pas afficher'), false);
});
