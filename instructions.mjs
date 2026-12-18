// Ce qu'on colle dans les Instructions d'un projet Claude, assemblé depuis le dossier de l'agent.
// Deux formes (gabarit 0.46.0, noyau/recollage.md) :
// - le pointeur : quelques lignes stables qui disent à l'agent de lire sa mémoire dans le dossier ;
// - les Instructions complètes : NOYAU rempli puis noyau-local.md, marqueurs contrôlés.
// AIOS ne colle rien lui-même : il copie, sur un clic explicite, et l'opérateur colle.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const NOYAU = 'NOYAU-instructions-projet.md', LOCAL = 'noyau-local.md';
const marker = file => `[fin de ${file}]`;
const lastLine = text => text.replace(/\s+$/, '').split(/\r?\n/).pop().trim();

// Copie d'entrees/INSTRUCTIONS-PROJET.md du gabarit (0.46.0). Seuls le nom et le chemin se remplissent.
const POINTER = `# <NOM DE L'AGENT>

Ces Instructions ne portent aucune consigne propre : elles désignent ta mémoire, qui vit dans ce
dossier :

\`<CHEMIN COMPLET DU DOSSIER DE L'INSTANCE>\`

**Avant toute action, lis ces fichiers en entier, dans cet ordre**, depuis ce dossier :

1. \`ai-memory/README.md\`
2. \`ai-memory/NOYAU-instructions-projet.md\`
3. \`ai-memory/noyau-local.md\`
4. \`ai-memory/hotes/claude.md\`

Hôte : **Claude**, projet claude.ai. Ta fiche d'hôte est \`ai-memory/hotes/claude.md\`.

Le NOYAU et \`noyau-local.md\` lus dans le dossier tiennent lieu de copie collée : il n'y a rien à
recoller ici. Contrôle leur dernière ligne : \`[fin de NOYAU-instructions-projet.md]\` et
\`[fin de noyau-local.md]\`.

**Si tu ne peux pas lire ces fichiers en entier** (dossier non connecté, chemin introuvable, un
marqueur manquant) : ne travaille pas. Dis-le en une phrase, nomme ce qui manque, et demande à
l'opérateur de connecter le dossier, ou de coller les Instructions complètes à la place de
celles-ci. Pas de réponse de mémoire, pas de proposition.

Le cerveau courant du projet est \`ai-memory/\`, et c'est la seule source normative. \`_archive/\` est
la trace scellée de ce qui a été fait : on la lit, on ne la modifie jamais.
`;

async function readMemory(agentDir, file) {
  try { return await readFile(path.join(agentDir, 'ai-memory', file), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') throw Error(`ai-memory/${file} est introuvable.`); throw e; }
}

// Le nom que porte le NOYAU rempli (« # NOYAU : Mode d'emploi exécutoire de X »), ou null s'il est vide.
export function noyauName(noyau) {
  const match = noyau.match(/^#\s*NOYAU\s*:.*?exécutoire de\s+(.+?)\s*$/m);
  return match && !/^<.*>$/.test(match[1]) ? match[1] : null;
}

export async function fullInstructions(agentDir) {
  const [noyau, local] = await Promise.all([readMemory(agentDir, NOYAU), readMemory(agentDir, LOCAL)]);
  if (!noyauName(noyau)) throw Error('Le NOYAU porte encore <NOM DE L’AGENT> : c’est le gabarit, pas la copie remplie. Rien n’est copié.');
  if (lastLine(noyau) !== marker(NOYAU)) throw Error(`Le NOYAU ne finit pas par ${marker(NOYAU)} : fichier coupé ou modifié. Rien n’est copié.`);
  if (lastLine(local) !== marker(LOCAL)) throw Error(`noyau-local.md ne finit pas par ${marker(LOCAL)} : fichier coupé ou modifié. Rien n’est copié.`);
  return `${noyau.replace(/\s+$/, '')}\n\n${local.replace(/\s+$/, '')}\n`;
}

export async function pointerInstructions(agentDir, fallbackName) {
  let name = null;
  try { name = noyauName(await readMemory(agentDir, NOYAU)); } catch { /* le nom d'AIOS sert alors */ }
  name = name || fallbackName || path.basename(agentDir);
  return POINTER.replace("<NOM DE L'AGENT>", name).replace('<CHEMIN COMPLET DU DOSSIER DE L\'INSTANCE>', path.resolve(agentDir));
}

// kind : 'pointer' ou 'full'. Renvoie le texte à copier, ou lève une erreur lisible.
export async function instructionsText(agentDir, kind, fallbackName) {
  if (kind === 'pointer') return pointerInstructions(agentDir, fallbackName);
  if (kind === 'full') return fullInstructions(agentDir);
  throw Error('Copie non reconnue.');
}
