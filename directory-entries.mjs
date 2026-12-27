import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

// Sous Windows, Node classe comme « lien » toute entrée qui porte un point d'analyse
// (reparse point), y compris les dossiers fantômes des disques en nuage
// (Google Drive pour ordinateur, OneDrive) : readdir les voit alors ni dossier ni fichier.
// On revérifie ces entrées avec lstat, qui ne compte comme lien que les vrais
// liens symboliques et jonctions : un dossier en nuage redevient un dossier,
// un vrai lien reste refusé.
export async function entryKind(dir, entry) {
  if (!entry.isSymbolicLink()) return entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other';
  try {
    const info = await lstat(path.join(dir, entry.name));
    if (info.isSymbolicLink()) return 'link';
    return info.isDirectory() ? 'directory' : info.isFile() ? 'file' : 'other';
  } catch { return 'link'; }
}

// Un fichier de la mémoire d'un agent, jamais suivi à travers un lien.
export async function readMemoryFile(agentDir, file) {
  const location = path.join(agentDir, 'ai-memory', file), info = await lstat(location);
  if (info.isSymbolicLink() || !info.isFile()) throw Error(`ai-memory/${file} est un lien ou un fichier non régulier : lecture refusée.`);
  return readFile(location, 'utf8');
}

export async function isRealDirectory(dir, entry) {
  return await entryKind(dir, entry) === 'directory';
}
