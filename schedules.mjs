import { markBackgroundWork, attachSessionActivity } from './activity.mjs';
import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const stateRank = { Active: 0, 'En pause': 1, 'Partie dans le cloud': 2, Désactivée: 3, 'Déjà passée': 4, 'État non reconnu': 5 };
const cloudDetail = 'Copie locale arrêtée. La suite active n’est pas lisible depuis ce PC.';

// Dossier de données de l'app Claude pour ordinateur : %APPDATA% sous Windows,
// ~/Library/Application Support sous macOS, ~/.config sous Linux.
export function scheduleLocations(env = process.env, home = os.homedir(), platform = process.platform) {
  const appData = platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : platform === 'win32' ? env.APPDATA || path.join(home, 'AppData', 'Roaming')
    : env.XDG_CONFIG_HOME || path.join(home, '.config');
  return {
    claudeRoots: [path.join(appData, 'Claude', 'local-agent-mode-sessions'), path.join(appData, 'Claude', 'claude-code-sessions')],
    claudeFiles: [path.join(home, '.claude', 'scheduled_tasks.json')],
    claudeProjects: path.join(home, '.claude', 'projects'),
    claudeTasks: [...(env.CLAUDE_CONFIG_DIR ? [path.join(env.CLAUDE_CONFIG_DIR, 'scheduled-tasks')] : []), path.join(home, '.claude', 'scheduled-tasks')],
    codexAutomations: path.join(home, '.codex', 'automations'),
    codexState: path.join(home, '.codex', 'state_5.sqlite')
  };
}

export function normalizeSchedulePath(value) {
  if (typeof value !== 'string') return '';
  let text = value.trim();
  if (text.startsWith('file:')) {
    try { text = fileURLToPath(text); } catch { return ''; }
  }
  if (text.startsWith('\\\\?\\UNC\\')) text = `\\\\${text.slice(8)}`;
  else if (text.startsWith('\\\\?\\')) text = text.slice(4);
  if (!text || text.includes('\0') || !path.isAbsolute(text)) return '';
  return path.resolve(text);
}

export function schedulePathKey(value) {
  const resolved = normalizeSchedulePath(value);
  if (!resolved) return '';
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function hourLabel(hour, minute) {
  return Number(minute) === 0 ? `${Number(hour)} h` : `${Number(hour)} h ${String(minute).padStart(2, '0')}`;
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const listed = (items, link = ' et ') => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')}${link}${items.at(-1)}`;
// « 1,3-5 » ou « 8-18 » : la liste des valeurs, ou null si l'écriture sort de ce qu'on sait dire.
function numbers(field, min, max) {
  const out = new Set();
  for (const part of String(field).split(',')) {
    const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part), from = Number(m?.[1]), to = Number(m?.[2] ?? m?.[1]);
    if (!m || from < min || to > max || from > to) return null;
    for (let n = from; n <= to; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}
function weekdaysLabel(days) {
  const set = [...new Set(days.map(d => d % 7))].sort((a, b) => (a || 7) - (b || 7)), id = set.join();
  if (set.length === 7) return 'Tous les jours';
  if (id === '1,2,3,4,5') return 'Du lundi au vendredi';
  if (id === '6,0') return 'Le week-end';
  return `Chaque ${listed(set.map(d => DAYS[d]))}`;
}
const monthDaysLabel = days => `${listed(days.map(d => `le ${d === 1 ? '1er' : d}`)).replace(/^l/, 'L')} de chaque mois`;
function timesLabel(hours, minutes) {
  const times = hours.flatMap(h => minutes.map(m => `à ${hourLabel(h, m)}`));
  return times.length <= 6 ? listed(times) : '';
}

export function describeCron(expression) {
  const raw = String(expression || '').trim(), unread = `Horaire ${raw}`, parts = raw.split(/\s+/);
  if (parts.length !== 5) return unread;
  const [minute, hour, day, month, weekday] = parts;
  if (month !== '*' || (day !== '*' && weekday !== '*')) return unread;
  const days = day !== '*' ? numbers(day, 1, 31) : weekday === '*' ? [0, 1, 2, 3, 4, 5, 6] : numbers(weekday, 0, 7);
  if (!days) return unread;
  const when = day !== '*' ? monthDaysLabel(days) : weekdaysLabel(days), daily = when === 'Tous les jours';
  const every = (n, many) => n === 1 ? `Toutes les ${many}` : `Toutes les ${n} ${many}`;
  // Un pas ne dit un intervalle régulier que s'il divise l'heure ou la journée : */7 repart à chaque heure.
  const step = (field, total) => { const n = field === '*' ? 1 : Number(/^\*\/(\d{1,2})$/.exec(field)?.[1]); return n && total % n === 0 ? n : 0; };
  let rhythm = '';
  if (hour === '*' && step(minute, 60)) rhythm = every(step(minute, 60), 'minutes');
  else if (/^\d{1,2}$/.test(minute) && Number(minute) < 60 && step(hour, 24)) rhythm = every(step(hour, 24), 'heures');
  if (rhythm) return daily ? rhythm : `${when}, ${rhythm.replace('T', 't')}`;
  const minutes = numbers(minute, 0, 59), hours = numbers(hour, 0, 23);
  if (!minutes || !hours) return unread;
  // Une plage d'heures (8-18) se dit d'un trait, pas en onze horaires.
  const range = /^(\d{1,2})-(\d{1,2})$/.exec(hour);
  if (range && minutes.length === 1 && hours.length > 2) return `${when}, toutes les heures de ${hourLabel(range[1], minutes[0])} à ${hourLabel(range[2], minutes[0])}`;
  const times = timesLabel(hours, minutes);
  return times ? `${when} ${times}` : unread;
}

export function describeRRule(rule) {
  const raw = String(rule || '').trim().replace(/^RRULE:/, ''), unread = `Horaire ${raw}`;
  const fields = Object.fromEntries(raw.split(';').filter(Boolean).map(part => part.split('=')));
  const interval = Number(fields.INTERVAL || 1);
  const units = { MINUTELY: 'minutes', HOURLY: 'heures', DAILY: 'jours', WEEKLY: 'semaines', MONTHLY: 'mois' };
  const unit = units[fields.FREQ];
  if (!unit || !Number.isInteger(interval) || interval < 1 || interval > 10000) return unread;
  // Une précision qu'on ne sait pas dire (2e mardi, un seul mois…) : la règle brute plutôt qu'un horaire faux.
  if (Object.keys(fields).some(k => !['FREQ', 'INTERVAL', 'COUNT', 'BYDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND', 'BYMONTHDAY', 'WKST'].includes(k))) return unread;
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], days = fields.BYDAY?.split(',').map(d => codes.indexOf(d));
  const monthDays = fields.BYMONTHDAY && numbers(fields.BYMONTHDAY, 1, 31), hours = fields.BYHOUR && numbers(fields.BYHOUR, 0, 23), minutes = fields.BYMINUTE ? numbers(fields.BYMINUTE, 0, 59) : [0];
  if (days?.includes(-1) || monthDays === null || hours === null || !minutes || (days && (monthDays || fields.FREQ === 'MONTHLY')) || (monthDays && fields.FREQ !== 'MONTHLY') || (hours && ['MINUTELY', 'HOURLY'].includes(fields.FREQ))) return unread;
  const masculine = ['DAILY', 'MONTHLY'].includes(fields.FREQ);
  let every = `${masculine ? 'Tous' : 'Toutes'} les ${interval === 1 ? '' : `${interval} `}${unit}`;
  if (interval === 1 && days) every = ['DAILY', 'WEEKLY'].includes(fields.FREQ) ? weekdaysLabel(days) : `${weekdaysLabel(days)}, ${every.replace('T', 't')}`;
  else if (interval === 1 && monthDays) every = monthDaysLabel(monthDays);
  else if (days) every += `, ${weekdaysLabel(days).replace(/^./, c => c.toLowerCase())}`;
  else if (monthDays) every += `, ${listed(monthDays.map(d => `le ${d === 1 ? '1er' : d}`))}`;
  if (hours) { const times = timesLabel(hours, minutes); if (!times) return unread; every += ` ${times}`; }
  if (!fields.COUNT) return every;
  const count = Number(fields.COUNT);
  if (!Number.isInteger(count) || count < 1 || count > 10000) return unread;
  return `${every}, ${count} passage${count > 1 ? 's' : ''}`;
}

export function formatWhen(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function cleanName(value, fallback) {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (name && name.length <= 120 && !/[\u0000-\u001f\u007f]/.test(name)) return name;
  return fallback;
}

function taskId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(value) ? value : '';
}

function present(task) {
  return {
    id: task.id || '',
    rule: task.rule || '',
    host: task.host,
    name: task.name,
    schedule: task.schedule,
    state: task.state,
    detail: task.detail || '',
    lastRun: task.lastRunAt ? formatWhen(task.lastRunAt) : '',
    lastRunAt: task.lastRunAt || '',
    targets: task.targets
  };
}

export function claudeTasksFromDocument(doc, now = Date.now()) {
  if (!doc || !Array.isArray(doc.scheduledTasks)) return [];
  return doc.scheduledTasks.slice(0, 200).flatMap(item => {
    const id = taskId(item?.id);
    if (!id || !item || typeof item !== 'object') return [];
    const targets = [...new Set((Array.isArray(item.userSelectedFolders) && item.userSelectedFolders.length ? item.userSelectedFolders : [item.cwd]).slice(0, 20).map(normalizeSchedulePath).filter(Boolean))];
    if (!targets.length) return [];
    const schedule = typeof item.cronExpression === 'string' && item.cronExpression.trim() && item.cronExpression.length < 80
      ? describeCron(item.cronExpression)
      : Number.isFinite(item.fireAt) ? `Une fois, le ${formatWhen(item.fireAt)}` : 'Horaire non lisible';
    const cloud = Boolean(item.migratedToRemote || item.migratedToRemoteAt);
    let state = 'Désactivée', detail = '';
    if (item.enabled === true) state = 'Active';
    else if (cloud) { state = 'Partie dans le cloud'; detail = cloudDetail; }
    else if (Number.isFinite(item.fireAt) && item.fireAt <= now) state = 'Déjà passée';
    const lastRunAt = typeof item.lastRunAt === 'string' && formatWhen(item.lastRunAt) ? item.lastRunAt : '';
    return [{ id, rule: typeof item.cronExpression === 'string' && item.cronExpression.length < 80 ? item.cronExpression : '', host: 'Claude', name: cleanName(item.displayName, id), schedule, state, detail, lastRunAt, targets }];
  });
}

function tomlValue(text, key) {
  const match = text.match(new RegExp(`^${key} = "((?:\\\\.|[^"\\\\])*)"`, 'm'));
  if (!match) return '';
  try { return JSON.parse(`"${match[1]}"`); } catch { return ''; }
}

export function codexTaskFromToml(text) {
  const id = taskId(tomlValue(text, 'id'));
  const threadId = tomlValue(text, 'target_thread_id');
  if (!id || !/^[0-9A-Za-z-]{8,80}$/.test(threadId)) return null;
  const status = tomlValue(text, 'status');
  const state = status === 'ACTIVE' ? 'Active' : status === 'PAUSED' ? 'En pause' : 'État non reconnu';
  const rule = tomlValue(text, 'rrule');
  return { id, threadId, rule, host: 'Codex', name: cleanName(tomlValue(text, 'name'), id), schedule: rule ? describeRRule(rule) : 'Horaire non lisible', state, detail: '', lastRunAt: '' };
}

function preferTask(current, next) {
  const currentTime = Date.parse(current.lastRunAt || '') || 0;
  const nextTime = Date.parse(next.lastRunAt || '') || 0;
  if (nextTime !== currentTime) return nextTime > currentTime ? next : current;
  if ((next.state === 'Partie dans le cloud') !== (current.state === 'Partie dans le cloud')) return next.state === 'Partie dans le cloud' ? next : current;
  return next;
}

export function assignSchedules(agents, tasks) {
  const byPath = new Map();
  const byFolder = new Map();
  for (const agent of agents) {
    const key = schedulePathKey(agent.path);
    if (!key) continue;
    byPath.set(key, agent);
    const folder = path.basename(key).toLowerCase();
    const list = byFolder.get(folder) || [];
    list.push(agent);
    byFolder.set(folder, list);
  }
  const assigned = new Map([...byPath.keys()].map(key => [key, []]));
  for (const task of tasks) {
    const targets = [...new Set((task.targets || []).map(normalizeSchedulePath).filter(Boolean))];
    const matched = new Set();
    for (const target of targets) {
      const exact = byPath.get(schedulePathKey(target));
      if (exact) { matched.add(exact); continue; }
      const named = byFolder.get(path.basename(target).toLowerCase()) || [];
      if (named.length === 1) matched.add(named[0]);
    }
    const view = present({ ...task, targets });
    for (const agent of matched) assigned.get(schedulePathKey(agent.path)).push(view);
  }
  for (const list of assigned.values()) {
    list.sort((a, b) => (stateRank[a.state] ?? 9) - (stateRank[b.state] ?? 9) || a.name.localeCompare(b.name, 'fr') || a.host.localeCompare(b.host, 'fr'));
    list.splice(50);
  }
  return assigned;
}

export function applySchedules(data, tasks, note = '') {
  const assigned = assignSchedules(data.agents, tasks);
  for (const agent of data.agents) {
    agent.schedules = assigned.get(schedulePathKey(agent.path)) || [];
    agent.schedulesNote = note;
  }
  return data;
}

async function findClaudeFiles(root) {
  const found = [];
  async function walk(dir, depth) {
    if (depth > 3 || found.length >= 20) return;
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isFile() && /^scheduled[-_]tasks\.json$/i.test(entry.name)) found.push(full);
      else if (entry.isDirectory()) await walk(full, depth + 1);
    }
  }
  await walk(root, 0);
  return found;
}

async function readJsonTasks(file, now) {
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 2_000_000) return [];
  return claudeTasksFromDocument(JSON.parse(await readFile(file, 'utf8')), now);
}

export async function readClaudeTasks(locations, now = Date.now()) {
  const files = [...(locations.claudeFiles || [])];
  for (const root of locations.claudeRoots || []) files.push(...await findClaudeFiles(root));
  const tasks = new Map();
  for (const file of files) {
    let parsed;
    try { parsed = await readJsonTasks(file, now); }
    catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    for (const task of parsed) tasks.set(task.id, tasks.has(task.id) ? preferTask(tasks.get(task.id), task) : task);
  }
  return [...tasks.values()];
}

export async function threadCwds(stateFile, ids) {
  const wanted = [...new Set(ids)].filter(id => /^[0-9A-Za-z-]{8,80}$/.test(id));
  if (!wanted.length) return new Map();
  const { DatabaseSync } = await import('node:sqlite');
  let info;
  try { info = await lstat(stateFile); }
  catch (e) { if (e.code === 'ENOENT') return new Map(); throw e; }
  if (!info.isFile() || info.isSymbolicLink()) return new Map();
  const db = new DatabaseSync(stateFile, { readOnly: true, timeout: 1500 });
  try {
    const stmt = db.prepare('SELECT cwd FROM threads WHERE id = ?');
    const found = new Map();
    for (const id of wanted) {
      const row = stmt.get(id);
      if (typeof row?.cwd === 'string') found.set(id, row.cwd);
    }
    return found;
  } finally { db.close(); }
}

export async function readCodexTasks(automationsDir, stateFile, openThreads = threadCwds) {
  let entries;
  try { entries = await readdir(automationsDir, { withFileTypes: true }); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const parsed = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const file = path.join(automationsDir, entry.name, 'automation.toml');
    let text;
    try {
      const info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 2_000_000) continue;
      text = await readFile(file, 'utf8');
    } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    const task = codexTaskFromToml(text);
    if (task) parsed.push(task);
  }
  if (!parsed.length) return [];
  const cwds = await openThreads(stateFile, parsed.map(task => task.threadId));
  return parsed.flatMap(task => {
    const target = normalizeSchedulePath(cwds.get(task.threadId));
    return target ? [{ ...task, targets: [target] }] : [];
  });
}

export async function loadScheduleSources(locations = scheduleLocations(), deps = {}) {
  const tasks = [];
  const problems = [];
  try { tasks.push(...await readClaudeTasks(locations)); }
  catch { problems.push('Claude'); }
  try { tasks.push(...await readCodexTasks(locations.codexAutomations, locations.codexState, deps.openThreads || threadCwds)); }
  catch { problems.push('Codex'); }
  return { tasks, error: problems.length ? `Lecture incomplète : ${problems.join(' et ')}.` : '', sessionsDir: locations.claudeProjects || '' };
}

export async function withSchedules(data, load = loadScheduleSources) {
  try {
    const { tasks, error, sessionsDir } = await load();
    applySchedules(data, Array.isArray(tasks) ? tasks : [], typeof error === 'string' ? error : '');
    await attachSessionActivity(data, sessionsDir);
  } catch { applySchedules(data, [], 'Lecture des tâches impossible.'); }
  markBackgroundWork(data);
  return data;
}
