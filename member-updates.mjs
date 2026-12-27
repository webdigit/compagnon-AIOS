// La mise à jour demandée par le pilote, menée sur le poste (gabarit compagnon 0.55.0, accord de JC du
// 21/12/2026). À sa tournée, le pilote ouvre une mission U à un membre en retard de version. Le membre
// tourne souvent dans le cloud, par sa tâche programmée, où son hôte ne peut pas réécrire ses fichiers :
// il répond alors « attend un hôte qui écrit ». AIOS lit ces fichiers d'échange, rien d'autre, et ouvre
// la session de mise à jour du membre dans son terminal, sur le poste, où il écrit en direct.
// AIOS ne raisonne pas et n'écrit rien chez les agents : c'est le membre qui migre, dans sa session.
import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { entryKind } from './directory-entries.mjs';
import { handoffSlug } from './missions-exchange.mjs';

const U_FILE = /^(\d{4}-\d{2}-\d{2})_(\d{6})_(U\d+)-(\p{L}+)-.*\.md$/iu;
// La réponse d'un membre qui n'a pas pu écrire : la forme du gabarit 0.55.0, et celle d'avant.
export const WAITS_FOR_HOST = /attend un h[ôo]te qui [ée]crit|attend une session o[ùu] (?:je peux|il peut|on peut) [ée]crire/i;
const READ_LIMIT = 200000;

export function parseUpdateFile(name) {
  const m = U_FILE.exec(name);
  if (!m) return null;
  const kind = m[4].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return { name, stamp: `${m[1]}_${m[2]}`, id: m[3].toUpperCase(), kind };
}

async function entries(dir) {
  try {
    if (!(await lstat(dir)).isDirectory()) return [];
    const list = await readdir(dir, { withFileTypes: true });
    return Promise.all(list.map(async e => ({ name: e.name, kind: await entryKind(dir, e) })));
  } catch { return []; }
}
async function text(file) {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > READ_LIMIT) return null;
    return await readFile(file, 'utf8');
  } catch { return null; }
}
// Le sous-dossier d'échange qui porte ce nom, quelle que soit sa casse ou ses accents.
async function exchangeDir(base, names) {
  const wanted = new Set(names.filter(Boolean).map(handoffSlug).filter(Boolean));
  const found = (await entries(base)).find(e => e.kind === 'directory' && wanted.has(handoffSlug(e.name)));
  return found ? path.join(base, found.name) : null;
}
const complete = (content, name) => typeof content === 'string' && (content.trimEnd().split(/\r?\n/).at(-1) || '').trim() === `[fin de ${name}]`;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// Les membres d'un pilote dont la mission U attend une session sur le poste. Pour chacun : la dernière
// demande U, complète (son marqueur de fin), sans clôture, que le membre n'a pas encore traitée ou à
// laquelle il a répondu qu'elle attend un hôte qui écrit. Et seulement si son dernier reçu
// « mise-a-jour-pilote » est accordé à ce pilote, et connu du journal des accords d'AIOS.
export async function pendingMemberUpdates(pilot, members = []) {
  const out = [];
  for (const member of members) {
    if (!member?.agent?.path || !member.name) continue;
    const receipt = member.agent.pilotUpdate?.asMember;
    if (!receipt || receipt.status !== 'granted' || receipt.recorded === false || !same(receipt.pilotPath, pilot.path)) continue;
    const pilotDir = await exchangeDir(path.join(pilot.path, 'handoff'), [member.name, path.basename(member.agent.path)]);
    if (!pilotDir) continue;
    const memberDir = await exchangeDir(path.join(member.agent.path, 'handoff'), [pilot.name, pilot.folderName, path.basename(pilot.path)]);
    const pilotFiles = (await entries(pilotDir)).filter(e => e.kind === 'file').map(e => parseUpdateFile(e.name)).filter(Boolean);
    const memberFiles = memberDir ? (await entries(memberDir)).filter(e => e.kind === 'file').map(e => parseUpdateFile(e.name)).filter(Boolean) : [];
    const demands = pilotFiles.filter(f => f.kind === 'demande').sort((a, b) => b.stamp.localeCompare(a.stamp));
    const demand = demands[0];
    if (!demand) continue;
    const all = [...pilotFiles, ...memberFiles].filter(f => f.id === demand.id);
    if (all.some(f => f.kind === 'cloture')) continue;
    const demandText = await text(path.join(pilotDir, demand.name));
    if (!complete(demandText, demand.name)) continue;
    const reply = memberFiles.filter(f => f.id === demand.id && f.kind === 'reponse' && f.stamp >= demand.stamp).sort((a, b) => b.stamp.localeCompare(a.stamp))[0];
    let reason = 'sans-reponse';
    if (reply) {
      const replyText = await text(path.join(memberDir, reply.name));
      if (!replyText || !WAITS_FOR_HOST.test(replyText)) continue;
      reason = 'attend-hote';
    }
    out.push({
      member: member.agent.path, name: member.name, mission: demand.id, reason,
      demand: path.join(pilotDir, demand.name), replyStamp: reply?.stamp || null,
      memberExchange: memberDir ? path.basename(memberDir) : pilot.name
    });
  }
  return out;
}

const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

export function memberUpdatePrompt(pilot, pending, now = Date.now()) {
  return `[mise à jour demandée par ${pilot.name} · AIOS · ${stamp(now)}] ${pilot.name}, ton pilote, t'a ouvert la mission ${pending.mission} : ${pending.demand}. AIOS ouvre cette session sur le poste, où tu écris en direct, pour que tu la traites maintenant (noyau/en-paire.md, « La mise à jour demandée par le coordinateur »). Lis la mission, vérifie que « Mise à jour à la demande du coordinateur » est ouverte à ton registre et que ton dernier reçu mise-a-jour-pilote est accordé à ${pilot.name}. Si l'un manque, ne migre pas et réponds-lui ce qui manque. Sinon, migre vers la version que demande la mission, étiquette publiée seulement, selon noyau/migration.md §6bis, points 1bis à 1quater compris, archive d'abord. Ne fais rien d'autre que cette migration. Réponds-lui dans handoff/${pending.memberExchange}/ avec la preuve qu'il exige, puis dis-moi en quelques lignes ce que tu as changé et ce que je dois faire moi-même, le recollage en tête.`;
}

// Les membres d'un pilote, tels que la coordination les résout : nom dans equipe.md et agent parcouru.
export function teamMembersOf(pilot, coordination, agentByPath) {
  const group = (coordination?.groups || []).find(g => same(g.coordinatorPath, pilot.path));
  return (group?.members || []).filter(m => m.status === 'resolved' && m.targetPath)
    .map(m => ({ name: m.name, agent: agentByPath(m.targetPath) })).filter(m => m.agent);
}
