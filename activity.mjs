// Ce qui montre qu'un compagnon travaille hors d'un terminal d'AIOS : sa tâche programmée vient
// de partir (relancée par son pilote ou par l'horaire), ou il vient d'écrire dans sa mémoire
// ou dans son dossier d'échange.
// AIOS ne lit que des dates de fichiers et de tâches : il ne devine rien de plus.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export const RUN_WINDOW_MIN = 20;      // une tâche partie il y a moins de 20 min et sans rapport depuis
export const WRITE_WINDOW_MIN = 10;    // une écriture dans la mémoire il y a moins de 10 min
export const SESSION_WINDOW_MIN = 10;  // un échange dans une session Claude il y a moins de 10 min

// Les dossiers où un passage crée des fichiers. On lit la date du dossier ET celle de ses
// fichiers les plus récents : sur un Drive synchronisé, la date du dossier ne bouge pas toujours
// quand un fichier y arrive depuis le cloud (passage lancé à distance par le pilote).
const WATCHED_DIRS = [['ai-memory', 'journal'], ['ai-memory', '_a-integrer']]; // pas ai-memory lui-même : AIOS y crée le dossier de ses reçus
const NEWEST_FILES = 5; // noms horodatés : les derniers par ordre alphabétique sont les plus récents

async function newestDates(dir) {
  const dates = [];
  try { dates.push((await stat(dir)).mtimeMs); } catch { return dates; }
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return dates; }
  const files = entries.filter(e => e.isFile()).map(e => e.name).sort().slice(-NEWEST_FILES);
  for (const name of files) {
    try { dates.push((await stat(path.join(dir, name))).mtimeMs); } catch {}
  }
  return dates;
}

// Les réponses qu'un membre dépose pour son pilote vont dans <membre>/handoff/<pilote>/.
async function handoffDirs(agentDir) {
  try {
    return (await readdir(path.join(agentDir, 'handoff'), { withFileTypes: true }))
      .filter(e => e.isDirectory()).slice(0, 50).map(e => path.join(agentDir, 'handoff', e.name));
  } catch { return []; }
}

export async function memoryActivity(agentDir, fileDates = []) {
  const dates = fileDates.map(d => Date.parse(d)).filter(Number.isFinite);
  const dirs = [...WATCHED_DIRS.map(parts => path.join(agentDir, ...parts)), ...await handoffDirs(agentDir)];
  for (const dir of dirs) dates.push(...await newestDates(dir));
  return dates.length ? new Date(Math.max(...dates)).toISOString() : null;
}

const hhmm = ms => new Date(ms).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });

// Renvoie { since, detail } si le compagnon paraît au travail, sinon null.
export function backgroundWork(agent, now = Date.now()) {
  const reportAt = Date.parse(agent?.metadata?.['report.md']?.modified || '') || 0;
  const runs = (Array.isArray(agent?.schedules) ? agent.schedules : [])
    .map(task => ({ task, at: Date.parse(task?.lastRunAt || '') }))
    .filter(({ at }) => Number.isFinite(at) && at <= now + 60_000 && now - at < RUN_WINDOW_MIN * 60_000 && reportAt < at)
    .sort((a, b) => b.at - a.at);
  if (runs.length) return { since: runs[0].at, detail: `Tâche « ${runs[0].task.name || 'programmée'} » lancée à ${hhmm(runs[0].at)}, rapport pas encore réécrit` };
  const talked = Date.parse(agent?.sessionAt || '');
  if (Number.isFinite(talked) && talked <= now + 60_000 && now - talked < SESSION_WINDOW_MIN * 60_000) return { since: talked, detail: `Session Claude en cours, dernier échange à ${hhmm(talked)}` };
  const wrote = Date.parse(agent?.activityAt || '');
  if (Number.isFinite(wrote) && wrote <= now + 60_000 && now - wrote < WRITE_WINDOW_MIN * 60_000) return { since: wrote, detail: `A écrit dans sa mémoire ou son dossier d’échange à ${hhmm(wrote)}` };
  return null;
}

// Pose agent.background sur chaque compagnon, à chaque lecture (toutes les 15 s dans l'app).
export function markBackgroundWork(data, now = Date.now()) {
  for (const agent of data?.agents || []) agent.background = backgroundWork(agent, now);
  return data;
}

// Claude Code (terminal, ou onglet Code de Claude desktop) garde chaque session dans
// ~/.claude/projects/<dossier encodé>/<id>.jsonl, et l'allonge à chaque échange.
export function claudeProjectDir(agentPath) {
  return String(agentPath || '').replace(/[^a-zA-Z0-9]/g, '-');
}

export async function sessionActivity(sessionsDir, agentPath) {
  if (!sessionsDir || !agentPath) return null;
  const dir = path.join(sessionsDir, claudeProjectDir(agentPath));
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return null; }
  let latest = 0;
  for (const entry of entries.filter(e => e.isFile() && e.name.endsWith('.jsonl')).slice(0, 400)) {
    try { latest = Math.max(latest, (await stat(path.join(dir, entry.name))).mtimeMs); } catch {}
  }
  return latest ? new Date(latest).toISOString() : null;
}

export async function attachSessionActivity(data, sessionsDir) {
  for (const agent of data?.agents || []) agent.sessionAt = await sessionActivity(sessionsDir, agent.path);
  return data;
}
