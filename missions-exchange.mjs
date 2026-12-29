import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { entryKind, isRealDirectory } from './directory-entries.mjs';

const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const kinds = { demande: 'demande', revue: 'revue', reponse: 'réponse', réponse: 'réponse', complement: 'complément', complément: 'complément', cloture: 'clôture', clôture: 'clôture', rectification: 'rectification', releve: 'relevé', decision: 'décision' };

export function handoffSlug(name) {
  return String(name || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function parseHandoffFile(name) {
  const match = /^(\d{4}-\d{2}-\d{2})_(\d{6})_(.+)\.md$/i.exec(name);
  if (!match) return null;
  const numbered = /^([DUC]?\d+)-([^\W\d_]+)-(.+)$/iu.exec(match[3]);
  return {
    stamp: `${match[1]}_${match[2]}`,
    missionId: numbered ? numbered[1].toUpperCase() : '',
    kind: (numbered ? numbered[2] : match[3].split('-')[0]).toLowerCase(),
    slug: numbered ? numbered[3] : match[3]
  };
}

export function formatHandoffStamp(stamp) {
  const match = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(stamp);
  if (!match) return stamp;
  const month = months[Number(match[2]) - 1];
  if (!month) return stamp;
  return `${Number(match[3])} ${month} ${match[1]} à ${Number(match[4])} h ${match[5]}`;
}

function titleFrom(head, slug) {
  const heading = String(head || '').split(/\r?\n/).find(line => /^#\s+\S/.test(line));
  const text = heading
    ? heading.replace(/^#\s+/, '').replace(/^(?:mission\s+)?(?:[DUC]?\d+\s*[·:.-]\s*)/i, '').replace(/^(?:demande|réponse|revue|complément|clôture)\s*[:·-]\s*/i, '').trim()
    : slug.replace(/-/g, ' ');
  return text.replace(/\s+/g, ' ').slice(0, 140);
}

// Une mission est close par une revue « Verdict : accepté », par un complément qui en cite l'abandon, ou
// par un fichier de clôture (gabarit, noyau/en-paire.md, « La mission »), même si personne ne l'a encore
// rangée dans _clos. L'abandon se lit au titre du complément, jamais dans une phrase du corps.
const plain = text => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function closesMission(file) {
  const kind = plain(file.kind);
  if (kind === 'cloture') return true;
  const head = plain(file.head).replace(/[*_`\\]/g, '');
  if (kind === 'revue') return /^\s*verdict\s*:\s*acceptee?\b/m.test(head);
  if (kind === 'complement') return /^#\s.*\bmission\b(?!.*\b(?:pas|non|jamais)\b).*\babandonnee\b/m.test(head);
  return false;
}

// La revue « décision opérateur nécessaire » suspend la mission : ni le pilote ni l'exécutant n'avance sans l'opérateur.
export function asksOperator(file) {
  return plain(file.kind) === 'revue' && /^\s*verdict\s*:\s*decision operateur necessaire\b/m.test(plain(file.head).replace(/[*_`\\]/g, ''));
}

// L'étape d'un plan approuvé par l'opérateur, écrite par le pilote dans la demande (mission-actions.mjs) :
// « Plan : … », « Étape : 2 sur 4 », puis « ## Le plan » et une ligne numérotée par étape.
export function missionPlan(head) {
  const text = String(head || '').replace(/\r/g, ''), clean = v => v.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const title = /^[\s*_-]*Plan[*_]*\s*:\s*(.+)$/im.exec(text), at = /^[\s*_-]*[ÉE]tape[*_]*\s*:[\s*_]*(\d{1,2})\s+sur\s+(\d{1,2})\b/im.exec(text);
  if (!title || !at || +at[1] < 1 || +at[1] > +at[2] || +at[2] > 20) return null;
  const list = /^##\s+Le plan\s*$([\s\S]*?)(?=^#|$(?![\s\S]))/im.exec(text)?.[1] || '';
  const steps = [...list.matchAll(/^\s*(\d{1,2})[.)]\s+(.+)$/gm)].filter((m, i) => +m[1] === i + 1).map(m => clean(m[2]));
  return { title: clean(title[1]), step: +at[1], total: +at[2], steps: steps.length === +at[2] ? steps : [], reviewed: /^[\s*_-]*Relecture[*_]*\s*:/im.test(text) };
}
// La réponse d'un membre qui n'a pas pu écrire sur son hôte (gabarit 0.55.0, et la forme d'avant).
export const WAITS_FOR_HOST = /attend un h[ôo]te qui [ée]crit|attend une session o[ùu] (?:je peux|il peut|on peut) [ée]crire/i;
const endedText = text => /^\[fin de [^\]]+\]$/i.test(text.trimEnd().split(/\r?\n/).at(-1).replace(/[*_`\\]/g, '').trim());

export function missionExchanges({ pilotFiles = [], executorFiles = [] }) {
  const grouped = new Map();
  for (const file of [...pilotFiles.map(item => ({ ...item, side: 'pilot' })), ...executorFiles.map(item => ({ ...item, side: 'executor' }))]) {
    const parsed = parseHandoffFile(file.name);
    if (!parsed) continue;
    const key = parsed.missionId || `fichier:${file.side}:${file.name}`;
    const list = grouped.get(key) || [];
    list.push({ ...file, ...parsed });
    grouped.set(key, list);
  }
  const exchanges = [];
  for (const files of grouped.values()) {
    files.sort((a, b) => b.stamp.localeCompare(a.stamp) || a.name.localeCompare(b.name, 'fr'));
    if (files.some(closesMission)) continue;
    const latest = files[0];
    const tied = files.filter(file => file.stamp === latest.stamp);
    const both = tied.some(file => file.side === 'pilot') && tied.some(file => file.side === 'executor');
    // Qui a ouvert la mission la conduit : une mission D est ouverte par le membre, même si paire.md en fait l'exécutant.
    const opening = [...files].reverse().find(file => file.kind === 'demande');
    exchanges.push({
      id: latest.missionId,
      title: titleFrom(latest.head, latest.slug),
      kindLabel: kinds[latest.kind] || latest.kind,
      authorSide: latest.side,
      atLabel: formatHandoffStamp(latest.stamp),
      stamp: latest.stamp,
      plan: missionPlan(opening?.head),
      openedBy: opening ? opening.side : latest.missionId.startsWith('D') ? 'executor' : 'pilot',
      waitingFor: both ? '' : asksOperator(latest) ? 'operator' : latest.side === 'pilot' ? 'executor' : 'pilot',
      waitingNote: both ? 'Deux dépôts à la même heure. Le sens de l’attente n’est pas tranché.' : '',
      file: latest.name,
      // Un dépôt sans sa ligne de fin n'est pas encore arrivé (noyau/en-paire.md, « Le dossier d'échange », point 5).
      complete: latest.ended !== false,
      hostWait: WAITS_FOR_HOST.test(String(latest.head || ''))
    });
  }
  exchanges.sort((a, b) => b.stamp.localeCompare(a.stamp) || a.title.localeCompare(b.title, 'fr'));
  return exchanges.slice(0, 80);
}

export async function childDir(parent, label) {
  const wanted = handoffSlug(label);
  if (!wanted) return '';
  let entries;
  try { entries = await readdir(parent, { withFileTypes: true }); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return ''; throw e; }
  const found = [];
  for (const entry of entries) if (handoffSlug(entry.name) === wanted && await isRealDirectory(parent, entry)) found.push(entry);
  return found.length === 1 ? path.join(parent, found[0].name) : '';
}

async function listOpen(dir) {
  if (!dir) return [];
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; }
  const files = [];
  for (const entry of entries) {
    if (!entry.name.toLowerCase().endsWith('.md') || await entryKind(dir, entry) !== 'file') continue;
    const full = path.join(dir, entry.name);
    try {
      const info = await lstat(full);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 200000) continue;
      const text = await readFile(full, 'utf8');
      files.push({ name: entry.name, head: text.slice(0, 4000), ended: endedText(text) });
    } catch { /* Un fichier illisible ne masque pas les autres dépôts. */ }
    if (files.length >= 200) break;
  }
  return files;
}

export async function readPairExchanges(pilot, executor, colleagueName) {
  const [pilotFiles, executorFiles] = await Promise.all([
    listOpen(await childDir(path.join(pilot.path, 'handoff'), colleagueName)),
    listOpen(await childDir(path.join(executor.path, 'handoff'), path.basename(pilot.path)))
  ]);
  return missionExchanges({ pilotFiles, executorFiles });
}

// Le texte d'un dépôt encore ouvert de la paire, relu au moment du clic. Le nom doit figurer dans les dossiers listés :
// aucun chemin venu de l'interface n'est ouvert.
export async function readExchangeFile(pilot, executor, colleagueName, side, name) {
  const dir = side === 'pilot'
    ? await childDir(path.join(pilot.path, 'handoff'), colleagueName)
    : await childDir(path.join(executor.path, 'handoff'), path.basename(pilot.path));
  if (!(await listOpen(dir)).some(file => file.name === name)) throw Error('Ce fichier n’est plus dans le dossier d’échange. Actualisez la vue.');
  const file = path.join(dir, name);
  return { path: file, text: await readFile(file, 'utf8') };
}

// Un plan dont toutes les étapes sont acceptées, et où lire le livrable qui les réunit. Le pilote l'écrit dans sa dernière
// revue (« Plan : … », « Livrable : … »), ou dans un complément rangé avec elle. Ses fichiers rangés comptent, pendant 30 jours.
export const PLAN_DAYS = 30;
export const planKey = title => plain(title).replace(/[^a-z0-9]+/g, ' ').trim();
export const field = (head, name) => new RegExp(`^[\\s*_-]*${name}[*_]*\\s*:[\\s*_]*(\\S.*)$`, 'im').exec(String(head || '').replace(/\r/g, ''))?.[1].replace(/[*`]/g, '').trim() || '';
const usable = value => value && !/[<>]/.test(value) && !/[\u0000-\u001f\u007f]/.test(value);
export function planSteps(files) {
  const grouped = new Map(), out = [];
  for (const file of files) {
    const parsed = parseHandoffFile(file.name); if (!parsed?.missionId) continue;
    grouped.set(parsed.missionId, [...(grouped.get(parsed.missionId) || []), { ...file, ...parsed }]);
  }
  for (const [id, list] of grouped) {
    list.sort((a, b) => a.stamp.localeCompare(b.stamp));
    const plan = missionPlan(list.find(f => f.kind === 'demande')?.head), accepted = list.find(f => f.kind === 'revue' && closesMission(f));
    const told = list.filter(f => ['revue', 'complement'].includes(plain(f.kind)) && usable(field(f.head, 'Livrable'))).at(-1), title = plan?.title || (told && field(told.head, 'Plan')) || '';
    if (!title || !accepted) continue;
    out.push({ id, title, step: plan?.step || 0, total: plan?.total || 0, steps: plan?.steps || [], stamp: (told || accepted).stamp, deliverable: told ? field(told.head, 'Livrable').slice(0, 400) : '' });
  }
  return out;
}
// steps : les étapes acceptées chez tous les exécutants du pilote ; open : les titres des plans qui ont encore une mission ouverte.
export function finishedPlans(steps, open = []) {
  const running = new Set(open.map(planKey)), plans = new Map();
  for (const s of steps) { const k = planKey(s.title); if (k && !running.has(k)) plans.set(k, [...(plans.get(k) || []), s]); }
  return [...plans.values()].map(list => {
    list.sort((a, b) => a.stamp.localeCompare(b.stamp));
    const last = list.at(-1), told = list.filter(s => s.deliverable).at(-1), total = Math.max(...list.map(s => s.total)), done = new Set(list.map(s => s.step).filter(Boolean)).size;
    if (!told && (!total || done < total)) return null;
    return { title: last.title, total: total || done, steps: list.find(s => s.steps.length)?.steps || [], id: last.id, executorPath: last.executorPath, stamp: last.stamp, atLabel: formatHandoffStamp(last.stamp), deliverable: told?.deliverable || '' };
  }).filter(Boolean).sort((a, b) => b.stamp.localeCompare(a.stamp));
}
// Un fichier rangé ne change plus (en-paire.md) : relu une seule fois par ouverture d'AIOS.
const filed = new Map();
async function listFiled(dir, now) {
  let entries;
  try { entries = await readdir(path.join(dir, '_clos'), { withFileTypes: true }); } catch { return []; }
  const day = days => new Date(now - days * 86400000).toISOString().slice(0, 10), since = day(PLAN_DAYS), older = day(180), out = [];
  // La demande peut être bien plus ancienne que la clôture : c'est elle qui dit si la mission est l'étape d'un plan.
  const names = entries.map(e => e.name).filter(name => { const f = parseHandoffFile(name); return f?.missionId && f.stamp >= (plain(f.kind) === 'demande' ? older : since) && ['demande', 'revue', 'complement', 'cloture', 'reponse'].includes(plain(f.kind)); }).sort().reverse().slice(0, 150);
  for (const name of names) {
    const full = path.join(dir, '_clos', name);
    if (!filed.has(full)) try {
      const info = await lstat(full); if (!info.isFile() || info.isSymbolicLink() || info.size > 200000) continue;
      const text = await readFile(full, 'utf8'); if (!endedText(text)) { out.push({ name, head: text.slice(0, 4000) }); continue; }
      if (filed.size > 3000) filed.clear(); filed.set(full, text.slice(0, 4000));
    } catch { continue; }
    out.push({ name, head: filed.get(full) });
  }
  return out;
}
// Les missions simples closes : ce que l'exécutant a rendu, et la revue qui l'accepte. Ni les étapes d'un plan, ni les
// missions que l'opérateur a arrêtées, ni l'entretien (U, D, C).
export function finishedMissions(pilotFiles, executorFiles) {
  const all = [...pilotFiles.map(f => ({ ...f, side: 'pilot' })), ...executorFiles.map(f => ({ ...f, side: 'executor' }))].map(f => ({ ...f, ...parseHandoffFile(f.name) })).filter(f => /^\d/.test(f.missionId || '')).sort((a, b) => a.stamp.localeCompare(b.stamp)), out = [];
  for (const id of new Set(all.map(f => f.missionId))) {
    const list = all.filter(f => f.missionId === id), closing = list.filter(closesMission);
    if (!closing.length || closing.some(f => plain(f.kind) === 'complement') || list.some(f => f.side === 'pilot' && usable(field(f.head, 'Plan')))) continue;
    const last = closing.find(f => f.side === 'pilot'); if (!last) continue;
    const result = list.filter(f => f.side === 'executor' && plain(f.kind) === 'reponse').at(-1), opening = list.find(f => f.kind === 'demande') || last;
    out.push({ id, title: titleFrom(opening.head, opening.slug), stamp: last.stamp, atLabel: formatHandoffStamp(last.stamp), file: last.name, result: result?.name || '' });
  }
  return out.sort((a, b) => b.stamp.localeCompare(a.stamp));
}
export async function readFinishedFile(pilot, executor, colleagueName, side, name) {
  const dir = side === 'pilot' ? await childDir(path.join(pilot.path, 'handoff'), colleagueName) : await childDir(path.join(executor.path, 'handoff'), path.basename(pilot.path));
  for (const place of dir ? [dir, path.join(dir, '_clos')] : []) {
    if (!(await readdir(place).catch(() => [])).includes(name)) continue;
    const file = path.join(place, name), info = await lstat(file); if (info.isFile() && !info.isSymbolicLink() && info.size <= 200000) return { path: file, text: await readFile(file, 'utf8') };
  }
  throw Error('Ce fichier n’est plus dans le dossier d’échange. Actualisez la vue.');
}
export async function readFinished(pilot, executor, colleagueName, now = Date.now()) {
  const dir = await childDir(path.join(pilot.path, 'handoff'), colleagueName); if (!dir) return { steps: [], done: [] };
  const theirs = await childDir(path.join(executor.path, 'handoff'), path.basename(pilot.path)), files = [...await listOpen(dir), ...await listFiled(dir, now)], answers = theirs ? [...await listOpen(theirs), ...await listFiled(theirs, now)] : [];
  const since = new Date(now - PLAN_DAYS * 86400000).toISOString().slice(0, 10);
  return { steps: planSteps(files).filter(s => s.stamp >= since).map(s => ({ ...s, executorPath: executor.path })), done: finishedMissions(files, answers).filter(d => d.stamp >= since) };
}

export async function attachMissionExchanges(agents, graph) {
  const byPath = new Map(agents.map(agent => [agent.path, agent]));
  for (const group of graph.groups || []) {
    const pilot = byPath.get(group.coordinatorPath), steps = [];
    for (const member of group.members) {
      const executor = byPath.get(member.targetPath);
      if (!(pilot && executor && pilot.path !== executor.path)) { member.exchanges = []; continue; }
      try { member.exchanges = await readPairExchanges(pilot, executor, member.name); }
      catch { member.exchanges = []; member.exchangeNote = 'Lecture du dossier d’échange impossible.'; }
      try { const finished = await readFinished(pilot, executor, member.name); steps.push(...finished.steps); member.done = finished.done; } catch { /* les missions ouvertes restent lisibles */ }
    }
    group.plans = finishedPlans(steps, group.members.flatMap(m => (m.exchanges || []).map(x => x.plan?.title).filter(Boolean)));
  }
  return graph;
}
