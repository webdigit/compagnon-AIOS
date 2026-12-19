import { lstat, readdir } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { IGNORED_DIRS } from './lib.mjs';

// Suppression d'un compagnon, demandée par l'opérateur depuis sa fiche. Le dossier entier part dans la
// corbeille du système (récupérable), jamais effacé. Deux temps : prepare() donne un code à 4 chiffres
// valable 3 minutes et une seule fois ; confirm() exige ce code et le nom du dossier recopiés.
// AIOS ne touche à aucun autre agent : il signale seulement ceux qui le citent dans equipe.md ou paire.md.
const TTL = 3 * 60 * 1000;
const key = value => path.resolve(value).replace(/[\\/]+$/, '').toLowerCase();
const inside = (root, target) => { const r = path.relative(path.resolve(root), path.resolve(target)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

async function findNested(dir, depth) {
  if (depth >= 5) return null;
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || entry.name === 'ai-memory' || IGNORED_DIRS.has(entry.name)) continue;
    const child = path.join(dir, entry.name);
    const memory = await lstat(path.join(child, 'ai-memory')).catch(() => null);
    if (memory?.isDirectory() && !memory.isSymbolicLink()) return child;
    const deeper = await findNested(child, depth + 1);
    if (deeper) return deeper;
  }
  return null;
}

export async function checkDeletable(agent, roots) {
  if (!agent?.path || !path.isAbsolute(agent.path)) throw Error('Compagnon hors du périmètre parcouru. Actualisez.');
  if (roots.some(root => key(root) === key(agent.path))) throw Error('Ce dossier est un dossier parcouru par AIOS : il ne peut pas être supprimé d’ici.');
  if (!roots.some(root => inside(root, agent.path))) throw Error('Ce compagnon n’est pas dans un dossier parcouru par AIOS.');
  const info = await lstat(agent.path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Le dossier du compagnon est un lien ou n’est pas un dossier : suppression refusée.');
  const memory = await lstat(path.join(agent.path, 'ai-memory')).catch(() => null);
  if (!memory?.isDirectory() || memory.isSymbolicLink()) throw Error('Le dossier ne contient pas de mémoire ai-memory : ce n’est pas un compagnon, suppression refusée.');
  // Un compagnon qui en contient un autre emporterait aussi celui-là : refusé. On cherche comme AIOS
  // découvre les compagnons, donc sans entrer dans _archive (sauvegardes de migration), _ecran, etc.
  const nested = await findNested(agent.path, 0);
  if (nested) throw Error(`Le dossier contient un autre compagnon (${path.relative(agent.path, nested)}) : déplacez-le d’abord.`);
}

// Les autres compagnons qui citent ce dossier dans leur équipe ou leur paire : à corriger par eux.
export function teamReferences(agent, agents) {
  const folder = path.basename(agent.path).toLowerCase(), refs = [];
  for (const other of agents) {
    if (key(other.path) === key(agent.path)) continue;
    for (const file of ['equipe.md', 'paire.md']) {
      const text = other.texts?.[file] || '';
      if (text.toLowerCase().includes(folder)) refs.push({ name: other.name, path: other.path, file });
    }
  }
  return refs;
}

export function createAgentDeletion({ trash, findRunning, now = () => Date.now() }) {
  const pending = new Map();
  return {
    async prepare(agent, roots, agents) {
      await checkDeletable(agent, roots);
      if (findRunning(agent.path)) throw Error('Un terminal est ouvert pour ce compagnon. Arrêtez-le avant de le supprimer.');
      for (const [token, entry] of pending) if (entry.expires < now() || key(entry.path) === key(agent.path)) pending.delete(token);
      const token = randomUUID(), code = String(randomInt(0, 10000)).padStart(4, '0');
      pending.set(token, { path: agent.path, code, expires: now() + TTL });
      return { token, code, folder: path.basename(agent.path), path: agent.path, references: teamReferences(agent, agents) };
    },
    async confirm(agent, roots, token, typedFolder, typedCode) {
      const entry = pending.get(token);
      pending.delete(token);
      if (!entry || entry.expires < now()) throw Error('Le code a expiré. Recommencez la suppression.');
      if (key(entry.path) !== key(agent.path)) throw Error('Ce code ne correspond pas à ce compagnon. Recommencez la suppression.');
      if (String(typedFolder || '').trim() !== path.basename(agent.path)) throw Error('Le nom du dossier recopié ne correspond pas. Rien n’a été supprimé.');
      if (String(typedCode || '').trim() !== entry.code) throw Error('Le code recopié ne correspond pas. Rien n’a été supprimé.');
      await checkDeletable(agent, roots);
      if (findRunning(agent.path)) throw Error('Un terminal est ouvert pour ce compagnon. Arrêtez-le avant de le supprimer.');
      await trash(agent.path);
      if (await lstat(agent.path).catch(() => null)) throw Error('Le dossier est toujours là : la corbeille a refusé. Rien d’autre n’a été modifié.');
      return { folder: path.basename(agent.path), path: agent.path };
    }
  };
}
