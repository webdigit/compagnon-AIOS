import { execFile } from 'node:child_process';
import { mkdir, cp, rm, readFile, readdir, mkdtemp, copyFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import { normalizeRoots, agentDisplayKey } from './config.mjs';

const run = promisify(execFile);
const entryFiles = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md'];

export function tarExecutable() {
  if (process.platform === 'win32') return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  // macOS : chemin complet, une app lancée depuis le Dock n'a qu'un PATH minimal.
  return process.platform === 'darwin' ? '/usr/bin/tar' : 'tar';
}

export function companionFolderName(value) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 80) throw Error('Le nom du dossier doit tenir sur une ligne de 80 caractères maximum.');
  if (/[. ]$/.test(name) || /[<>:"/\\|?*\u0000-\u001f]/u.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) throw Error('Ce nom de dossier n’est pas utilisable sur ce poste.');
  if (['.git', 'ai-memory', 'template', '_archive', 'node_modules'].includes(name.toLowerCase())) throw Error('Ce nom de dossier est réservé.');
  return name;
}

export function selectedCreationRoot(roots) {
  const normalized = normalizeRoots(roots);
  return normalized.length === 1 ? normalized[0] : '';
}

export function creationDestination(roots, selectedRoot, folderName) {
  const normalized = normalizeRoots(roots);
  if (!normalized.length) throw Error('Ajoutez d’abord un emplacement suivi.');
  if (typeof selectedRoot !== 'string' || !selectedRoot.trim()) throw Error('Choisissez l’emplacement du compagnon.');
  const root = normalized.find(candidate => agentDisplayKey(candidate) === agentDisplayKey(selectedRoot));
  if (!root) throw Error('Cet emplacement ne fait pas partie des dossiers suivis.');
  const name = companionFolderName(folderName);
  const destination = path.resolve(root, name);
  if (agentDisplayKey(path.dirname(destination)) !== agentDisplayKey(root)) throw Error('Le compagnon doit être créé directement dans l’emplacement choisi.');
  return { root, name, destination };
}

// La fiche remplie sur la Carte : ce que l'opérateur dit du nouvel agent. Elle part dans la première demande au CLI.
const PROFILE = { name: ['Nom de l’agent', 80], role: ['Première compétence', 160], mission: ['Mission', 1500], limits: ['Ne fait jamais', 1000], habits: ['Façon de travailler', 1000] };
export function companionProfile(value) {
  if (!value || typeof value !== 'object') return null;
  const out = {};
  for (const [key, [label, max]] of Object.entries(PROFILE)) {
    const text = String(value[key] ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/gu, '').trim();
    if (text.length > max) throw Error(`« ${label} » doit tenir en ${max} caractères.`);
    out[key] = max > 160 ? text : text.replace(/\s+/g, ' ');
  }
  if (!out.name || !out.role) throw Error('Il faut au moins un nom et un rôle.');
  return out;
}

// creation : la version copiée seule, ou { version, profile } quand la fiche a été remplie.
export function creationPrompt(creation) {
  const { version, profile = null } = creation && typeof creation === 'object' ? creation : { version: creation };
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw Error('Version du gabarit invalide.');
  const start = `Cette instance vient d’être créée depuis le gabarit Compagnon ${version}. Lis les instructions de cet agent avant de travailler. template/ a été copié dans ai-memory/, et CLAUDE.md, AGENTS.md et GEMINI.md sont à la racine. equipe.md et paire.md n’ont pas été installés.`;
  const sheet = companionProfile(profile);
  if (!sheet) return `${start} L’identité, la mission et les règles locales ne sont pas encore définies. Aide-moi à les définir, et inscris ${version} comme version courante de cette copie. Propose les changements, puis attends mon accord explicite avant toute écriture. Ne modifie pas les noyaux ni le mécanisme de démarrage. N’invente pas de faits absents de nos échanges.`;
  const lines = Object.entries(PROFILE).filter(([key]) => sheet[key]).map(([key, [label]]) => `- ${label} : ${sheet[key].replace(/\n+/g, '\n  ')}`);
  return `${start}

J’ai rempli cette fiche dans AIOS :

${lines.join('\n')}

En cliquant sur Créer, j’ai donné mon accord pour inscrire cette fiche dans ai-memory/, et ${version} comme version courante. Fais-le maintenant, sans me redemander : remplis les trous d’identité et de mission partout où le gabarit les prévoit, la première compétence au grade de départ (stagiaire, niveau 1), chaque « Ne fait jamais » comme un interdit de plus dans principles.md, et la façon de travailler à sa place. Garde mes mots. Dans les noyaux, remplis seulement les trous entre chevrons, sans toucher au reste ni au mécanisme de démarrage. La fiche n’ouvre aucun droit de plus.

Montre-moi ensuite, en quelques lignes, ce que tu as écrit, et demande en un seul message ce qui te manque pour commencer. N’invente rien : un trou sans réponse reste un trou. Pour tout ce qui n’est pas dans la fiche, propose, puis attends mon accord explicite avant d’écrire.`;
}

function stableVersion(version) {
  const match = String(version || '').match(/^\d+\.\d+\.\d+/);
  if (!match) throw Error('La version publiée du gabarit n’est pas confirmée.');
  return match[0];
}

export async function installCompanion(source, destination) {
  const template = path.join(source, 'template');
  const entries = path.join(source, 'entrees');
  try { if (!(await readFile(path.join(template, 'VERSION.md'), 'utf8')).includes('[fin de VERSION.md]')) throw Error('marqueur absent'); }
  catch { throw Error('Le gabarit publié est incomplet : template/VERSION.md est absent ou non terminé.'); }
  try { await readFile(path.join(template, 'NOYAU-instructions-projet.md')); }
  catch { throw Error('Le gabarit publié est incomplet : le noyau est absent.'); }
  for (const file of entryFiles) {
    try { await readFile(path.join(entries, file)); }
    catch { throw Error(`Le gabarit publié est incomplet : entrees/${file} est absent.`); }
  }
  try { await mkdir(destination); }
  catch (e) { if (e.code === 'EEXIST') throw Error('Un dossier porte déjà ce nom à cet emplacement.'); throw e; }
  try {
    await cp(template, path.join(destination, 'ai-memory'), {
      recursive: true,
      filter: src => {
        const relative = path.relative(template, src);
        if (!relative || relative.startsWith(`..${path.sep}`)) return true;
        if (relative.split(path.sep).includes('.git')) return false;
        return relative !== 'equipe.md' && relative !== 'paire.md';
      }
    });
    for (const file of entryFiles) await copyFile(path.join(entries, file), path.join(destination, file));
    await readFile(path.join(destination, 'ai-memory', 'VERSION.md'));
  } catch (e) {
    await rm(destination, { recursive: true, force: true });
    throw e;
  }
}

export async function installPublishedCompanion(destination, version, { fetcher = fetch, tar = tarExecutable(), temporaryDirectory = os.tmpdir() } = {}) {
  const tag = stableVersion(version);
  let response;
  try {
    response = await fetcher(`https://codeload.github.com/webdigit/compagnon/tar.gz/refs/tags/v${tag}`, { headers: { 'User-Agent': 'Compagnon-AIOS' }, signal: AbortSignal.timeout(60000) });
  } catch (e) { throw Error(e.name === 'TimeoutError' ? 'Le gabarit ne répond pas dans le délai prévu.' : e.message); }
  if (!response.ok) throw Error(response.status === 404 ? `La version ${tag} du gabarit n’est pas publiée.` : `Gabarit inaccessible : HTTP ${response.status}`);
  const work = await mkdtemp(path.join(temporaryDirectory, 'aios-gabarit-'));
  try {
    const archive = path.join(work, 'gabarit.tar.gz');
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
    await run(tar, ['-xzf', archive, '-C', work]);
    const folders = (await readdir(work, { withFileTypes: true })).filter(entry => entry.isDirectory());
    if (folders.length !== 1) throw Error('Archive du gabarit inattendue.');
    await installCompanion(path.join(work, folders[0].name), destination);
    return tag;
  } finally { await rm(work, { recursive: true, force: true }); }
}
