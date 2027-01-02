// Délégations d'un compagnon (gabarit 0.46.0 et suivants, capabilities.md, section « Délégations »).
// AIOS les lit et prépare une demande pour l'agent. Il n'écrit jamais dans capabilities.md.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { tables } from './lib.mjs';

const clean = value => String(value || '').replace(/[*`]/g, '').trim();

export function parseDelegations(text = '') {
  return tables(text)
    .filter(row => /^Délégations\b/i.test(row.section) && row.values['Délégation'] && !/<.*>/.test(row.values['Délégation']))
    .map(row => {
      const name = clean(row.values['Délégation']);
      const threshold = clean(row.values.Seuil);
      const raw = clean(row.values['État'] ?? row.values['Accordée le']).toLowerCase();
      const state = raw.startsWith('active') ? 'active' : raw.startsWith('retirée') || raw.startsWith('retiree') ? 'retirée' : raw ? 'inconnu' : 'vide';
      const number = threshold.match(/(\+?)(\d+)\s*(%|dépôts?)?/i);
      return {
        name, threshold, does: clean(row.values["Ce que l'agent fait seul"]), state, line: row.line, noted: clean(row.values['Où en est']),
        value: number ? Number(number[2]) : null,
        unit: number ? (number[3] === '%' ? '%' : /dépôt/i.test(number[3] || '') ? 'dépôts' : '') : ''
      };
    });
}

const LIMITS = { '%': [0, 1000], 'dépôts': [1, 100], '': [1, 1000] };

export function delegationPrompt(delegations, change) {
  if (!change || typeof change !== 'object') throw Error('Demande de délégation invalide.');
  const found = delegations.filter(d => d.name === change.name);
  if (found.length !== 1) throw Error('Délégation introuvable ou en double dans capabilities.md. Actualisez la vue.');
  const d = found[0];
  const where = `la ligne « ${d.name} » de la section « Délégations » de ai-memory/capabilities.md`;
  const common = 'Cette demande vient de moi, ton opérateur, envoyée par AIOS dans ton terminal (noyau/delegations.md, « La retirer »). Ne touche à rien d\'autre que cette cellule. Relis la ligne, montre-la avant et après, et inscris ma demande dans « Décisions de l\'opérateur » du journal de la session. Si la section, la ligne ou la valeur actuelle ne correspond pas à ce que je décris, n\'écris rien et dis-moi ce que tu vois.';
  if (change.action === 'retire' || change.action === 'activate') {
    const target = change.action === 'retire' ? 'retirée' : 'active';
    if (d.state === target) throw Error(`Cette délégation est déjà ${target}.`);
    return `Je change ${where} : passe sa colonne « État » de « ${d.state} » à « ${target} ». ${common}`;
  }
  if (change.action === 'threshold') {
    if (d.value === null) throw Error('Le seuil de cette délégation ne porte aucun nombre lisible.');
    const value = Number(change.value);
    const [min, max] = LIMITS[d.unit] || LIMITS[''];
    if (!Number.isInteger(value) || value < min || value > max) throw Error(`Le seuil doit être un nombre entier entre ${min} et ${max}.`);
    if (value === d.value) throw Error('Ce seuil est déjà en place.');
    return `Je change ${where} : dans sa colonne « Seuil », remplace le nombre ${d.value} par ${value}, sans changer le reste du texte (actuellement : « ${d.threshold} »). ${common}`;
  }
  throw Error('Action de délégation non reconnue.');
}

// Plafonds du gabarit (NOYAU §5, « La lecture de run et son budget », 1 Ko = 1 000 octets).
// noyau-local.md peut les abaisser : AIOS ne le lit pas et l'indique.
// Les fichiers de mémoire relèvent de « Tri de volume » ; ceux que l'agent ne trie pas seul
// (zone de l'opérateur, fiche d'hôte…) relèvent de « Découpe préparée » (gabarit 0.47.0).
export const CEILINGS = { 'operational-state.md': 16, 'learned-rules.md': 40, 'mistakes.md': 24, 'examples.md': 16, 'capabilities.md': 24, 'objectives.md': 12, 'procedures.md': 16, 'VERSION.md': 12, 'report.md': 12 };
export const CUT_CEILINGS = { 'noyau-local.md': 12, 'principles.md': 12, 'equipe.md': 12, 'paire.md': 12 };
const HOST_CEILING = 12;
// Variantes de nom qu'une synchronisation laisse (NOYAU §5, « Un nom altéré »).
export const syncVariant = name => /\s\(\d+\)\.[a-z]+$/i.test(name) || /\((?:copie en conflit|conflicted copy)[^)]*\)/i.test(name);

const utf8Bytes = text => new TextEncoder().encode(text).length;
// La fiche d'hôte compte pour sa partie « Constaté ici » (gabarit 0.47.0) : « Du gabarit » vient du dépôt.
export function hostLocalSize(text = '') {
  const lines = text.split(/(?<=\n)/), start = lines.findIndex(l => /^##\s+Constaté ici/i.test(l));
  return start < 0 ? utf8Bytes(text) : utf8Bytes(lines.slice(start).join(''));
}

async function sizes(dir, ceilings) {
  const out = [];
  for (const [file, ko] of Object.entries(ceilings)) {
    try { const info = await stat(path.join(dir, file)); if (info.isFile()) out.push({ file, size: info.size, ceiling: ko * 1000, over: Math.round((info.size / (ko * 1000) - 1) * 100) }); } catch {}
  }
  return out;
}
const heaviest = list => list.sort((a, b) => b.size / b.ceiling - a.size / a.ceiling);

export async function delegationProgress(agentDir) {
  const memory = path.join(agentDir, 'ai-memory');
  const volumes = heaviest(await sizes(memory, CEILINGS));
  const cuts = await sizes(memory, CUT_CEILINGS), duplicates = [];
  try {
    for (const e of await readdir(path.join(memory, 'hotes'), { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.md')) continue;
      if (syncVariant(e.name)) { duplicates.push(`hotes/${e.name}`); continue; }
      const size = hostLocalSize(await readFile(path.join(memory, 'hotes', e.name), 'utf8'));
      cuts.push({ file: `hotes/${e.name}`, size, ceiling: HOST_CEILING * 1000, over: Math.round((size / (HOST_CEILING * 1000) - 1) * 100), part: 'Constaté ici' });
    }
  } catch {}
  heaviest(cuts);
  try { for (const e of await readdir(memory, { withFileTypes: true })) if (e.isFile() && syncVariant(e.name)) duplicates.push(e.name); } catch {}
  let queueFiles = [], queueReadable = true;
  try { queueFiles = (await readdir(path.join(memory, '_a-integrer'), { withFileTypes: true })).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => e.name).sort(); }
  catch (e) { if (e.code !== 'ENOENT') queueReadable = false; }
  return { volumes, cuts, duplicates: duplicates.sort(), queue: queueFiles.length, queueFiles, queueReadable };
}
