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
    exchanges.push({
      id: latest.missionId,
      title: titleFrom(latest.head, latest.slug),
      kindLabel: kinds[latest.kind] || latest.kind,
      authorSide: latest.side,
      atLabel: formatHandoffStamp(latest.stamp),
      stamp: latest.stamp,
      waitingFor: both ? '' : latest.side === 'pilot' ? 'executor' : 'pilot',
      waitingNote: both ? 'Deux dépôts à la même heure. Le sens de l’attente n’est pas tranché.' : '',
      file: latest.name
    });
  }
  exchanges.sort((a, b) => b.stamp.localeCompare(a.stamp) || a.title.localeCompare(b.title, 'fr'));
  return exchanges.slice(0, 80).map(({ stamp, ...exchange }) => exchange);
}

async function childDir(parent, label) {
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
      files.push({ name: entry.name, head: (await readFile(full, 'utf8')).slice(0, 4000) });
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

export async function attachMissionExchanges(agents, graph) {
  const byPath = new Map(agents.map(agent => [agent.path, agent]));
  for (const group of graph.groups || []) {
    const pilot = byPath.get(group.coordinatorPath);
    for (const member of group.members) {
      const executor = byPath.get(member.targetPath);
      if (!(pilot && executor && pilot.path !== executor.path)) { member.exchanges = []; continue; }
      try { member.exchanges = await readPairExchanges(pilot, executor, member.name); }
      catch { member.exchanges = []; member.exchangeNote = 'Lecture du dossier d’échange impossible.'; }
    }
  }
  return graph;
}
