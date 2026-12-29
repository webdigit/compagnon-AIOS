// Les autres noms d'un même dossier. Google Drive nomme le sien avec une espace insécable et peut poser à côté une
// jonction au nom ordinaire. Le modèle écrit toujours l'espace ordinaire : Claude croit alors qu'il sort du dossier
// de travail et refuse la lecture (constaté sous Windows le 28/12/2026). On lui déclare donc ces autres noms.
// Seul un nom qui mène exactement au même dossier est retenu : rien d'autre ne s'ouvre.
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { permissionPath } from './team-meeting.mjs';

const plainSpaces = value => value.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ');
const key = value => process.platform === 'win32' ? value.toLowerCase() : value;
export async function folderNames(directory, resolve = realpath) {
  let real; try { real = await resolve(directory); } catch { return []; }
  // Claude ramène toujours son dossier de travail au vrai nom : c'est le seul à ne pas déclarer.
  const names = [], seen = new Set([key(real)]);
  for (const name of [path.resolve(directory), plainSpaces(path.resolve(directory)), plainSpaces(real)]) {
    if (seen.has(key(name))) continue; seen.add(key(name));
    try { if (key(await resolve(name)) === key(real)) names.push(name); } catch { /* ce nom n'existe pas */ }
  }
  return names;
}
// Une règle d'écriture doit couvrir le chemin demandé et le chemin réel : relative au dossier, puis sous chaque nom.
export const editRules = (files, names = [], base = 'ai-memory/') => files.flatMap(f => [`Edit(${base}${f})`, ...names.map(n => `Edit(${permissionPath(n)}/${base}${f})`)]);
// Pour une session sans réglages propres : seulement les autres noms de son dossier.
export async function folderArguments(provider, directory, args = []) {
  if (provider !== 'claude' || args.includes('--settings')) return args;
  const names = await folderNames(directory);
  return names.length ? [...args, '--settings', JSON.stringify({ permissions: { additionalDirectories: names } })] : args;
}
