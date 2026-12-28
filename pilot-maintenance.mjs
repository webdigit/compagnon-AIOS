// Maintenance par le pilote (gabarit compagnon 0.48.0, noyau/maintenance-pilote.md).
// L'opérateur confie, d'un clic, la maintenance d'un membre à son coordinateur. AIOS ne pose qu'un
// reçu, le même chez le membre et chez le pilote ; c'est l'agent qui ouvre sa capacité en le lisant.
// Rien d'autre n'est écrit, et aucun reçu n'est jamais réécrit ni effacé : le plus récent fait foi.
import { readFile, readdir, lstat, realpath, mkdir, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

export const PILOT_SCHEMA = 'compagnon-aios.pilot-maintenance.v1';
// Deux accords de même forme (gabarit 0.48.0 et 0.49.0) : la maintenance, et la mise à jour du gabarit
// (mission U). L'un n'ouvre jamais l'autre.
export const PILOT_KINDS = {
  maintenance: { prefix: 'maintenance-pilote', schema: PILOT_SCHEMA, module: 'noyau/maintenance-pilote.md' },
  update: { prefix: 'mise-a-jour-pilote', schema: 'compagnon-aios.pilot-update.v1', module: 'noyau/maintenance-pilote.md' },
  // Gabarit 0.53.0 (noyau/reunion.md) : le membre suit les bonnes pratiques communes du pilote.
  practices: { prefix: 'bonnes-pratiques', schema: 'compagnon-aios.team-practices.v1', module: 'noyau/reunion.md' }
};
const folder = 'decisions-operateur-aios';
const pattern = /^(maintenance-pilote|mise-a-jour-pilote|bonnes-pratiques)-\d{4}-\d{2}-\d{2}T\d{6}-[a-f0-9]{8}\.json$/;
const kindOf = name => Object.keys(PILOT_KINDS).find(k => name.startsWith(PILOT_KINDS[k].prefix + '-'));
const locks = new Set();

async function regular(location, directory = false) {
  const info = await lstat(location);
  if (info.isSymbolicLink() || !(directory ? info.isDirectory() : info.isFile())) throw Error('Chemin non régulier : opération refusée.');
  return info;
}
async function memoryPath(agent) {
  await regular(agent, true); const memory = path.join(agent, 'ai-memory'); await regular(memory, true);
  if (path.dirname(await realpath(memory)).toLowerCase() !== (await realpath(agent)).toLowerCase()) throw Error('Mémoire hors du dossier de l’agent.');
  return memory;
}
const valid = (r, kind) => r && r.schema === PILOT_KINDS[kind].schema && ['granted', 'withdrawn'].includes(r.status) && typeof r.pilot === 'string' && r.pilot && typeof r.member === 'string' && r.member && Number.isFinite(Date.parse(r.at)) && r.recordedBy === 'AIOS';

// Reçus de maintenance du dossier d'un agent. Un reçu illisible est signalé, pas deviné.
export async function readPilotReceipts(agent) {
  let dir;
  try { dir = path.join(await memoryPath(agent), folder); await regular(dir, true); }
  catch (e) { if (e.code === 'ENOENT') return { receipts: [], issues: [] }; throw e; }
  const receipts = [], issues = [];
  for (const name of (await readdir(dir)).filter(n => pattern.test(n))) {
    try {
      const file = path.join(dir, name); if ((await regular(file)).size > 100000) throw Error('trop volumineux');
      const data = JSON.parse(await readFile(file, 'utf8'));
      const kind = kindOf(name);
      if (!valid(data, kind)) throw Error('format inconnu');
      receipts.push({ ...data, kind, receiptFile: `${folder}/${name}` });
    } catch (e) { issues.push(`Reçu de maintenance ${name} : ${e.message}`); }
  }
  receipts.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.receiptFile.localeCompare(b.receiptFile));
  return { receipts, issues };
}

// Ce que les reçus d'un accord disent : comme membre, le dernier reçu qui le concerne ; comme pilote, le dernier par membre.
export function pilotState(allReceipts, agentPath, kind = 'maintenance') {
  const receipts = allReceipts.filter(r => (r.kind || 'maintenance') === kind);
  const same = (a, b) => typeof a === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const asMember = receipts.filter(r => same(r.memberPath, agentPath)).at(-1) || null;
  const asPilot = {};
  for (const r of receipts) if (same(r.pilotPath, agentPath) && r.memberPath) asPilot[path.resolve(r.memberPath).toLowerCase()] = r;
  return { asMember, asPilot };
}

export async function publishReceipt(agent, receipt, name) {
  const memory = await memoryPath(agent), dir = path.join(memory, folder);
  await mkdir(dir, { recursive: true }); await regular(dir, true);
  if (path.dirname(await realpath(dir)).toLowerCase() !== (await realpath(memory)).toLowerCase()) throw Error('Dossier des accords hors de la mémoire.');
  const temporary = path.join(dir, `.${receipt.id}.tmp`);
  try {
    const handle = await open(temporary, 'wx');
    try { await handle.writeFile(JSON.stringify(receipt, null, 2) + '\n', 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, path.join(dir, name));
  } catch (e) { await unlink(temporary).catch(() => {}); throw e; }
  return `${folder}/${name}`;
}

// Confie (granted) ou reprend (withdrawn) la maintenance, ou la mise à jour, de chaque membre. Le pilote et les membres
// doivent former une équipe résolue du dernier parcours (equipe.md) ; jamais le pilote lui-même.
export async function setPilotMaintenance(snapshot, pilotPath, memberPaths, status, kind = 'maintenance', { journal } = {}) {
  if (!['granted', 'withdrawn'].includes(status)) throw Error('Choix de maintenance inconnu.');
  if (!PILOT_KINDS[kind]) throw Error('Accord inconnu.');
  if (!Array.isArray(memberPaths) || !memberPaths.length || memberPaths.length > 50) throw Error('Aucun compagnon choisi.');
  const key = p => path.resolve(p).toLowerCase();
  const group = (snapshot?.coordination?.groups || []).find(g => key(g.coordinatorPath) === key(pilotPath));
  if (!group) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez.');
  const pilot = snapshot.agents.find(a => key(a.path) === key(pilotPath));
  if (locks.has(key(pilotPath))) throw Error('Un réglage de maintenance est déjà en cours pour ce pilote.');
  locks.add(key(pilotPath));
  try {
    const done = [], at = new Date();
    for (const memberPath of memberPaths) {
      const member = group.members.find(m => m.status === 'resolved' && m.targetPath && key(m.targetPath) === key(memberPath));
      if (!member) throw Error('Ce compagnon ne fait pas partie de l’équipe du pilote. Actualisez.');
      if (key(member.targetPath) === key(pilotPath)) throw Error('Le pilote ne décide jamais de sa propre maintenance.');
      const id = randomUUID(), stamp = at.toISOString().slice(0, 19).replace(/:/g, '');
      const receipt = { schema: PILOT_KINDS[kind].schema, status, id, pilot: pilot?.name || pilot?.folderName || path.basename(pilotPath), pilotPath: group.coordinatorPath, member: member.name, memberPath: member.targetPath, at: at.toISOString(), operator: os.userInfo().username, recordedBy: 'AIOS', module: PILOT_KINDS[kind].module };
      const name = `${PILOT_KINDS[kind].prefix}-${stamp}-${id.slice(0, 8)}.json`;
      await journal?.recordPilot([{ memberPath: member.targetPath, kind, receipt }]);
      await publishReceipt(member.targetPath, receipt, name);
      await publishReceipt(group.coordinatorPath, receipt, name);
      done.push({ memberPath: member.targetPath, receiptFile: `${folder}/${name}` });
    }
    return { status, kind, done };
  } finally { locks.delete(key(pilotPath)); }
}
