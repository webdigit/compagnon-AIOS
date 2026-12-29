// Les tâches planifiées d'AIOS (demande de JC du 28/12/2026) : une phrase et un horaire, lancés par AIOS dans le
// terminal de l'agent, avec l'IA et le modèle de cet agent. AIOS ne raisonne pas et n'écrit rien chez l'agent : les
// tâches vivent à côté de sa configuration, donc sur un seul ordinateur, celui où elles ont été créées. C'est aussi
// une protection : un fichier arrivé dans le dossier d'un agent ne peut pas programmer un lancement.
// Une tâche part si l'ordinateur est allumé et AIOS ouvert. Des passages manqués n'en font qu'un, au retour.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeConfiguration } from './config.mjs';

export const LATE_MS = 30 * 60000;         // au-delà, le passage est annoncé comme rattrapé
export const CLOSE_MS = 60000;             // la session d'une tâche finie se referme après une minute
export const QUIET_MS = 30 * 60000;        // une session de tâche muette depuis 30 min laisse la place au passage suivant
export const RETRY_MS = 10 * 60000;        // un terminal qui ne s'ouvre pas : nouvel essai dix minutes plus tard
export const TRIES = 3;
export const PARALLEL = 3;                 // huit terminaux au plus dans AIOS : les tâches n'en prennent que trois
const TASKS_MAX = 200, OFF = ['Désactivée', 'En pause', 'Déjà passée'];

const place = directory => path.resolve(directory).toLowerCase();
const same = (a, b) => place(a) === place(b);
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

// ---------- L'horaire : chaque jour, certains jours de la semaine, ou un jour du mois, à une ou plusieurs heures.
export function normalizeWhen(value) {
  const v = value && typeof value === 'object' ? value : {}, times = [...new Set(Array.isArray(v.times) ? v.times : [])].sort();
  if (!times.length || times.length > 24 || times.some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw Error('Choisis au moins une heure.');
  if (v.every === 'day') return { every: 'day', times };
  if (v.every === 'week') {
    const days = [...new Set(Array.isArray(v.days) ? v.days : [])].sort();
    if (!days.length || days.some(d => !whole(d, 1, 7))) throw Error('Choisis au moins un jour.');
    return { every: 'week', days, times };
  }
  if (v.every === 'month' && whole(v.day, 1, 31)) return { every: 'month', day: v.day, times };
  throw Error('Horaire non reconnu.');
}
const fits = (when, date) => when.every === 'day' ? true
  : when.every === 'week' ? when.days.includes(date.getDay() || 7)
  // Le 31 d'un mois de trente jours : le dernier jour, plutôt que rien.
  : date.getDate() === Math.min(when.day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate());
// Le passage le plus proche, avant (sens -1, « maintenant » compris) ou après (sens 1), à l'heure de l'ordinateur.
function nearest(when, now, way) {
  const base = new Date(now), times = way < 0 ? [...when.times].reverse() : when.times;
  for (let n = 0; n <= 62; n++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n * way);
    if (!fits(when, day)) continue;
    for (const t of times) { const [h, m] = t.split(':').map(Number), at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime(); if (way < 0 ? at <= now : at > now) return at; }
  }
  return null;
}
export const previousDue = (when, now = Date.now()) => nearest(when, now, -1);
export const nextDue = (when, now = Date.now()) => nearest(when, now, 1);

// L'horaire d'une tâche de Claude (cron) ou de Codex (RRULE), quand il tient dans les choix d'AIOS. Sinon null : la
// personne le choisit, plutôt qu'un horaire approché.
function list(field, min, max) {
  const out = new Set();
  for (const part of String(field).split(',')) {
    const step = /^\*\/(\d{1,2})$/.exec(part), m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    const from = step || part === '*' ? min : Number(m?.[1]), to = step || part === '*' ? max : Number(m?.[2] ?? m?.[1]), by = Number(step?.[1] || 1);
    if (!(step || m || part === '*') || !by || from < min || to > max || from > to) return null;
    for (let n = from; n <= to; n += by) out.add(n);
  }
  return [...out];
}
export function whenFromRule(rule) {
  const raw = String(rule || '').trim().replace(/^RRULE:/, '');
  let minutes, hours, days = null, day = null;
  if (raw.includes('FREQ=')) {
    const f = Object.fromEntries(raw.split(';').filter(Boolean).map(p => p.split('=')));
    if (Object.keys(f).some(k => !['FREQ', 'INTERVAL', 'BYDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND', 'BYMONTHDAY', 'WKST'].includes(k)) || (f.INTERVAL && f.INTERVAL !== '1') || !f.BYHOUR) return null;
    minutes = list(f.BYMINUTE || '0', 0, 59); hours = list(f.BYHOUR, 0, 23);
    if (f.BYDAY) { days = f.BYDAY.split(',').map(d => ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].indexOf(d) + 1); if (days.includes(0) || f.BYMONTHDAY) return null; }
    if (f.FREQ === 'MONTHLY') { day = list(f.BYMONTHDAY || 'x', 1, 31); if (!day || days) return null; }
    else if (!['DAILY', 'WEEKLY'].includes(f.FREQ) || f.BYMONTHDAY || (f.FREQ === 'WEEKLY' && !days)) return null;
  } else {
    const parts = raw.split(/\s+/); if (parts.length !== 5 || parts[3] !== '*' || (parts[2] !== '*' && parts[4] !== '*')) return null;
    minutes = list(parts[0], 0, 59); hours = list(parts[1], 0, 23);
    if (parts[2] !== '*') { day = list(parts[2], 1, 31); if (!day) return null; }
    if (parts[4] !== '*') { days = list(parts[4], 0, 7)?.map(d => d || 7); if (!days) return null; }
  }
  if (!minutes || !hours || (day && day.length !== 1)) return null;
  const times = hours.flatMap(h => minutes.map(m => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`));
  try { return normalizeWhen(day ? { every: 'month', day: day[0], times } : days && new Set(days).size < 7 ? { every: 'week', days, times } : { every: 'day', times }); } catch { return null; }
}

// ---------- Ce que dit la tâche. Une phrase suffit : le nom se tire d'elle s'il manque.
export function normalizeTask(input) {
  const text = typeof input?.text === 'string' ? input.text.replace(/\r\n?/g, '\n').trim() : '';
  if (!text) throw Error('Écris ce que l’agent doit faire.');
  if (text.length > 6000 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(text.replace(/\t/g, ' '))) throw Error('Consigne trop longue ou illisible (6 000 caractères au plus).');
  const given = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '', first = text.split(/\n|(?<=[.!?…])\s/)[0].replace(/[.\s]+$/, '');
  if (given.length > 80 || /[\u0000-\u001f\u007f-\u009f]/u.test(given)) throw Error('Le nom doit tenir sur une ligne de 80 caractères maximum.');
  return { name: given || (first.length > 60 ? `${first.slice(0, 57).replace(/\s+\S*$/, '')}…` : first), text: text.replace(/\t/g, ' '), when: normalizeWhen(input.when) };
}
const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
// La fin se reconnaît à un mot que la demande décrit sans l'écrire : l'écho de la demande à l'écran ne compte pas.
export const endMark = code => `AIOS-FINI-${code}`;
export function taskPrompt(task, { now = Date.now(), due = null, late = false, code }) {
  return `[tâche planifiée · AIOS · ${stamp(now)}] ${task.name}

${task.text}

J’ai planifié cette tâche dans AIOS, qui vient de la lancer.${late ? ` Elle était prévue le ${stamp(due)} : AIOS était fermé ou l’agent occupé, ce passage la rattrape une seule fois.` : ''} Suis tes règles, tes interdits et tes grades comme dans toute session : la tâche ne t’ouvre aucun droit de plus. Je ne suis peut-être pas devant l’écran. Fais ce qui t’est permis, note le résultat là où tu notes ton travail d’habitude, et dis en quelques lignes ce que tu as fait.

Quand tout est fini et que tu n’attends rien de moi, termine par une ligne faite des mots AIOS, FINI et ${code}, dans cet ordre, reliés par des tirets, sans espace : AIOS refermera la session. Si tu attends mon accord ou une réponse, n’écris pas cette ligne : la session reste ouverte pour moi.`;
}
// Le texte du terminal sans ses codes d'affichage.
export const plainOutput = output => String(output || '').slice(-60000).replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\r\n]/g, '');
export const announced = (output, code) => !!code && plainOutput(output).includes(endMark(code));
export const newEndCode = () => String(100000 + parseInt(randomUUID().slice(0, 6), 16) % 900000);

// ---------- La reprise d'une tâche de Claude ou de Codex. AIOS ne peut pas la couper : la nouvelle attend de lire que
// l'ancienne est arrêtée. Quand AIOS ne peut pas le lire (cloud, tâche supprimée), c'est la personne qui le dit.
export function sourceStatus(task, agent) {
  if (!task.takeover) return 'none';
  const source = (agent?.schedules || []).find(s => s.host === task.takeover.host && s.id === task.takeover.id);
  if (!source) return agent?.schedulesNote ? 'unread' : 'missing';
  return source.state === 'Active' ? 'active' : source.state === 'Partie dans le cloud' ? 'cloud' : OFF.includes(source.state) ? 'off' : 'unread';
}
const released = (task, status) => status === 'none' || status === 'off' || (status !== 'active' && task.takeover.confirmed);

function readTask(t) {
  try {
    if (!/^[\w-]{8,64}$/.test(t.id) || typeof t.agent !== 'string' || !path.isAbsolute(t.agent)) return null;
    const time = v => Number.isFinite(v) ? v : 0, last = t.last && Number.isFinite(t.last.at) ? { due: time(t.last.due), at: t.last.at, state: String(t.last.state || ''), late: t.last.late === true, error: String(t.last.error || '') } : null;
    const takeover = t.takeover && typeof t.takeover.id === 'string' && typeof t.takeover.host === 'string' ? { host: t.takeover.host, id: t.takeover.id, name: String(t.takeover.name || ''), confirmed: t.takeover.confirmed === true } : null;
    return { id: t.id, agent: t.agent, ...normalizeTask(t), enabled: t.enabled === true, since: time(t.since), takeover, last, retryAt: time(t.retryAt), tries: time(t.tries), error: String(t.error || '') };
  } catch { return null; }
}

// launch(agent, prompt) ouvre la session (mode « task ») ; opening() dit qu'une autre ouverture est en cours.
export function createAgentTasks({ file, terminals, launch, opening = () => false, now = () => Date.now() }) {
  const runs = new Map(); // session -> { task, at, code, doneAt }
  let writing = Promise.resolve(), ticking = false;
  // Relu à chaque fois : l'application de bureau et l'app Claude partagent ce fichier.
  async function load() {
    let data;
    try { data = JSON.parse(await readFile(file, 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return []; throw Error(`Tâches d’AIOS illisibles : ${e.message}`); }
    return (Array.isArray(data?.tasks) ? data.tasks : []).map(readTask).filter(Boolean);
  }
  function change(work) {
    const next = writing.then(async () => { const tasks = await load(), result = work(tasks); await writeConfiguration(file, { version: 1, tasks }); return result; });
    writing = next.catch(() => {});
    return next;
  }
  const own = (tasks, agent, id) => { const t = tasks.find(t => t.id === id && same(t.agent, agent.path)); if (!t) throw Error('Cette tâche n’existe plus. Actualisez la vue.'); return t; };
  const live = id => [...runs.values()].some(r => r.task === id);

  function view(task, agent) {
    const status = sourceStatus(task, agent), open = released(task, status);
    return {
      id: task.id, name: task.name, text: task.text, when: task.when, enabled: task.enabled, error: task.error,
      state: !task.enabled ? 'paused' : !open ? 'waiting' : live(task.id) && task.last?.state === 'running' ? 'running' : 'active',
      next: task.enabled && open ? nextDue(task.when, now()) : null,
      last: task.last && { ...task.last, state: task.last.state === 'running' && !live(task.id) ? 'interrupted' : task.last.state },
      takeover: task.takeover && { ...task.takeover, status, open }
    };
  }
  async function attach(data) {
    let tasks = [], error = '';
    try { tasks = await load(); } catch (e) { error = e.message; }
    for (const agent of data.agents) { agent.tasks = tasks.filter(t => same(t.agent, agent.path)).map(t => view(t, agent)); agent.tasksError = error; }
    return data;
  }

  // Créer (sans id) ou changer une tâche. Un nouvel horaire compte à partir de maintenant : rien à rattraper.
  const save = async (agent, input) => {
    const clean = normalizeTask(input);
    return change(tasks => {
      if (input.id) {
        const t = own(tasks, agent, input.id); if (JSON.stringify(t.when) !== JSON.stringify(clean.when)) t.since = now();
        Object.assign(t, clean); return { id: t.id };
      }
      if (tasks.length >= TASKS_MAX) throw Error(`AIOS garde au plus ${TASKS_MAX} tâches.`);
      let takeover = null;
      if (input.source) {
        const source = (agent.schedules || []).find(s => s.host === input.source.host && s.id === input.source.id);
        if (!source) throw Error('La tâche à reprendre n’est plus lisible. Actualisez la vue.');
        if (tasks.some(t => same(t.agent, agent.path) && t.takeover?.host === source.host && t.takeover.id === source.id)) throw Error('Cette tâche est déjà reprise dans AIOS.');
        takeover = { host: source.host, id: source.id, name: source.name, confirmed: false };
      }
      const t = { id: randomUUID(), agent: agent.path, ...clean, enabled: true, since: now(), takeover, last: null, retryAt: 0, tries: 0, error: '' };
      tasks.push(t); return { id: t.id };
    });
  };
  const setEnabled = (agent, id, enabled) => change(tasks => { const t = own(tasks, agent, id); t.enabled = enabled === true; if (t.enabled) Object.assign(t, { since: now(), retryAt: 0, tries: 0, error: '' }); return {}; });
  const confirmSource = (agent, id) => change(tasks => {
    const t = own(tasks, agent, id); if (!t.takeover) return {};
    if (sourceStatus(t, agent) === 'active') throw Error('L’ancienne tâche est encore activée. Désactive-la d’abord : sinon elle partirait deux fois.');
    t.takeover.confirmed = true; t.since = now(); return {};
  });
  const remove = (agent, id) => change(tasks => { tasks.splice(tasks.indexOf(own(tasks, agent, id)), 1); return {}; });
  const removeAgent = directory => change(tasks => { for (let i = tasks.length - 1; i >= 0; i--) if (same(tasks[i].agent, directory)) tasks.splice(i, 1); });

  async function start(task, agent, due) {
    const at = now(), late = due !== null && at - due > LATE_MS, code = newEndCode();
    // Noté avant l'ouverture, sur le fichier relu : deux AIOS ouverts ne lancent pas deux fois le même passage.
    const before = await change(tasks => {
      const t = own(tasks, agent, task.id), before = t.last; if ((t.last?.at || 0) !== (task.last?.at || 0)) throw Error('Ce passage vient déjà de partir.');
      t.last = { due: due ?? Math.max(before?.due || 0, previousDue(t.when, at) || 0), at, state: 'running', late, error: '' }; t.error = ''; return before;
    });
    try {
      const session = await launch(agent, taskPrompt(task, { now: at, due, late, code }));
      if (session.reused) throw Error('Un terminal vient de s’ouvrir pour ce compagnon : la tâche attendra.');
      runs.set(session.id, { task: task.id, at, code, doneAt: 0 });
      await change(tasks => { const t = tasks.find(t => t.id === task.id); if (t) t.tries = t.retryAt = 0; });
      return { session, task: { id: task.id, name: task.name, agent: agent.path, late } };
    } catch (e) {
      await change(tasks => {
        const t = tasks.find(t => t.id === task.id); if (!t) return;
        if (due !== null && t.tries + 1 >= TRIES) { t.last = { ...t.last, state: 'failed', error: e.message }; t.tries = t.retryAt = 0; }
        else { t.last = before; if (due !== null) { t.tries++; t.retryAt = now() + RETRY_MS; } }
        t.error = e.message;
      });
      throw e;
    }
  }
  // Les sessions de tâches : finie (refermée une minute après, sauf si quelqu'un y a tapé), ou fermée avant la fin.
  async function settle() {
    for (const [id, run] of runs) {
      let s = null; try { s = terminals.state(id); } catch { /* session oubliée */ }
      const end = state => change(tasks => { const t = tasks.find(t => t.id === run.task); if (t?.last?.at === run.at) t.last.state = state; });
      if (!run.doneAt && s && (s.finished || announced(s.output, run.code))) { run.doneAt = now(); await end('done'); }
      if (!s?.running) { if (!run.doneAt) await end('stopped'); runs.delete(id); }
      else if (run.doneAt && s.typed) runs.delete(id);
      else if (run.doneAt && now() - Math.max(run.doneAt, s.touchedAt || 0) >= CLOSE_MS) { terminals.stop(id); runs.delete(id); }
    }
  }
  // À chaque lecture : un seul départ à la fois, le plus ancien d'abord. Un agent occupé fait attendre sa tâche.
  async function tick(agents) {
    if (ticking) return null; ticking = true;
    try {
      await settle();
      const tasks = await load(), known = new Map([...agents].map(a => [place(a.path), a])), at = now(), due = [], skipped = [], seenOff = [];
      for (const t of tasks) {
        const agent = known.get(place(t.agent)); if (!agent || !t.enabled) continue;
        const status = sourceStatus(t, agent), when = previousDue(t.when, at), pending = when && when > Math.max(t.since, t.last?.due || 0);
        // L'ancienne vue arrêtée une fois : la supprimer ensuite ne remet pas la nouvelle en attente.
        if (status === 'off' && !t.takeover.confirmed) seenOff.push(t.id);
        if (!released(t, status)) { if (pending) skipped.push(t.id); }
        else if (pending && at >= t.retryAt) due.push({ task: t, agent, when });
      }
      // Ce que l'ancienne tâche a fait elle-même n'est pas à rattraper.
      if (skipped.length || seenOff.length) await change(list => { for (const t of list) { if (skipped.includes(t.id)) t.since = at; if (seenOff.includes(t.id)) t.takeover.confirmed = true; } });
      if (opening() || runs.size >= PARALLEL) return null;
      for (const { task, agent, when } of due.sort((a, b) => a.when - b.when)) {
        const session = terminals.findRunning(agent.path);
        if (session) {
          const run = runs.get(session.id), s = run && terminals.state(session.id);
          if (!run || s.typed || at - (s.changedAt || at) < QUIET_MS) continue;
          terminals.stop(session.id); await settle();
        } else if (agent.background) continue;
        return await start(task, agent, when);
      }
      return null;
    } finally { ticking = false; }
  }
  async function runNow(agent, id) {
    if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon. Arrêtez-le pour lancer la tâche.');
    return start(own(await load(), agent, id), agent, null);
  }
  return { attach, save, setEnabled, confirmSource, remove, removeAgent, tick, runNow };
}

// La consigne d'une tâche de l'app Claude ou de Codex, lue seulement quand la personne demande à la reprendre.
// Claude : ~/.claude/scheduled-tasks/<tâche>/SKILL.md (code.claude.com/docs/en/desktop-scheduled-tasks).
export async function readSourceText({ host, id }, { claudeTasks = [], codexAutomations = '' }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(id || '')) return '';
  const read = async (...parts) => { try { const text = await readFile(path.join(...parts), 'utf8'); return text.length > 50000 ? '' : text.replace(/^\uFEFF/, ''); } catch { return ''; } };
  if (host === 'Claude') { for (const dir of claudeTasks) { const text = (await read(dir, id, 'SKILL.md')).replace(/^---\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, '').trim(); if (text) return text; } return ''; }
  const value = /^prompt = ("(?:\\.|[^"\\])*")/m.exec(codexAutomations ? await read(codexAutomations, id, 'automation.toml') : '');
  try { return value ? JSON.parse(value[1]).trim() : ''; } catch { return ''; }
}
