// Délégations d'un compagnon (gabarit 0.46.0, capabilities.md, section « Délégations »).
// AIOS les lit et prépare une demande pour l'agent. Il n'écrit jamais dans capabilities.md.
import { readdir, stat } from 'node:fs/promises';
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

const LIMITS = { '%': [10, 1000], 'dépôts': [1, 100], '': [1, 1000] };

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
export const CEILINGS = { 'operational-state.md': 16, 'learned-rules.md': 40, 'mistakes.md': 24, 'examples.md': 16, 'capabilities.md': 24, 'objectives.md': 12, 'procedures.md': 16, 'VERSION.md': 12, 'principles.md': 12, 'equipe.md': 12, 'paire.md': 12, 'report.md': 12 };

export async function delegationProgress(agentDir) {
  const memory = path.join(agentDir, 'ai-memory'), volumes = [];
  for (const [file, ko] of Object.entries(CEILINGS)) {
    try { const info = await stat(path.join(memory, file)); if (info.isFile()) volumes.push({ file, size: info.size, ceiling: ko * 1000, over: Math.round((info.size / (ko * 1000) - 1) * 100) }); } catch {}
  }
  volumes.sort((a, b) => b.size / b.ceiling - a.size / a.ceiling);
  let queue = 0, queueReadable = true;
  try { queue = (await readdir(path.join(memory, '_a-integrer'), { withFileTypes: true })).filter(e => e.isFile() && e.name.endsWith('.md')).length; }
  catch (e) { if (e.code !== 'ENOENT') queueReadable = false; }
  return { volumes, queue, queueReadable };
}
