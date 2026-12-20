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

export function describeCron(expression) {
  const raw = String(expression || '').trim();
  const parts = raw.split(/\s+/);
  if (parts.length !== 5) return `Horaire ${raw}`;
  const [minute, hour, day, month, weekday] = parts;
  if (day !== '*' || month !== '*' || !/^\d{1,2}$/.test(minute) || Number(minute) > 59) return `Horaire ${raw}`;
  const times = hour.split(',').map(value => (/^\d{1,2}$/.test(value) && Number(value) < 24 ? hourLabel(value, minute) : ''));
  if (times.some(value => !value)) return `Horaire ${raw}`;
  const when = times.length === 1 ? `à ${times[0]}` : `à ${times.slice(0, -1).join(', à ')} et à ${times.at(-1)}`;
  if (weekday === '*') return `Tous les jours ${when}`;
  if (weekday === '1-5') return `Du lundi au vendredi ${when}`;
  if (weekday === '0,6' || weekday === '6,0') return `Le week-end ${when}`;
  const names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  if (/^[0-6]$/.test(weekday)) return `Chaque ${names[Number(weekday)]} ${when}`;
  return `Horaire ${raw}`;
}

export function describeRRule(rule) {
  const raw = String(rule || '').trim();
  const fields = Object.fromEntries(raw.split(';').filter(Boolean).map(part => part.split('=')));
  const interval = Number(fields.INTERVAL || 1);
  const units = { MINUTELY: ['minute', 'minutes'], HOURLY: ['heure', 'heures'], DAILY: ['jour', 'jours'], WEEKLY: ['semaine', 'semaines'] };
  const unit = units[fields.FREQ];
  if (!unit || !Number.isInteger(interval) || interval < 1 || interval > 10000) return `Horaire ${raw}`;
  const every = interval === 1
    ? { MINUTELY: 'Toutes les minutes', HOURLY: 'Toutes les heures', DAILY: 'Tous les jours', WEEKLY: 'Toutes les semaines' }[fields.FREQ]
    : `Toutes les ${interval} ${unit[1]}`.replace('Toutes les', fields.FREQ === 'DAILY' ? 'Tous les' : 'Toutes les');
  if (!fields.COUNT) return every;
  const count = Number(fields.COUNT);
  if (!Number.isInteger(count) || count < 1 || count > 10000) return `Horaire ${raw}`;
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
    const targets = [...new Set((Array.isArray(item.userSelectedFolders) ? item.userSelectedFolders : []).slice(0, 20).map(normalizeSchedulePath).filter(Boolean))];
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
    return [{ id, host: 'Claude', name: cleanName(item.displayName, id), schedule, state, detail, lastRunAt, targets }];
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
  return { id, threadId, host: 'Codex', name: cleanName(tomlValue(text, 'name'), id), schedule: rule ? describeRRule(rule) : 'Horaire non lisible', state, detail: '', lastRunAt: '' };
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
