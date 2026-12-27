import { readMemoryFile } from './directory-entries.mjs';
import path from 'node:path';
import { currentDecision, readReceipts, recordedReceipts } from './decision-receipts.mjs';
import { tables } from './lib.mjs';
import { fingerprint } from './decision-format.mjs';

// Optional explicit Options column, not an inferred list extracted from prose or terminal output.
export function explicitOptions(value = '') {
  const normalized = value.replace(/<br\s*\/?\s*>/gi, '\n').trim();
  const parts = normalized.split(/\n|;\s*(?=[A-Z0-9]{1,3}\s*[:)])/i).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 12) return [];
  const options = parts.map(part => { const m = /^([A-Z]|\d{1,2})\s*[:)]\s*(\S[\s\S]*)$/i.exec(part); return m ? { code: m[1].toUpperCase(), label: m[2].trim() } : null; });
  if (options.some(o => !o || /<[^>]*>/.test(o.label)) || new Set(options.map(o => o.code)).size !== options.length) return [];
  return options;
}
export async function prepareDecisionReply(agent, key, revision, { journal } = {}) {
  const item = await currentDecision(agent.path, key, revision);
  if (!item.decisionIdentified) throw Error('Décision mal identifiée : consulter la source avant de répondre.');
  if ((await recordedReceipts(agent.path, await readReceipts(agent.path), journal)).some(r => r.decisionKey === key)) throw Error('Un accord est déjà enregistré. Utilisez sa transmission ; une autre option nécessite une correction explicite auprès de l’agent.');
  const text = await readMemoryFile(agent.path, item.file);
  if (fingerprint(text) !== revision) throw Error('La source a changé. Actualisez.');
  const row = tables(text).find(r => r.line === item.line);
  const prefix = `Pour la décision ${item.sourceId} de ${item.file} (« ${item.title} »)`;
  const options = explicitOptions(row?.values.Options || '').map(o => ({ ...o, reply: `${prefix}, je choisis l’option ${o.code} : ${o.label}` }));
  const recommendationReply = item.recommendation && !item.acceptanceReason ? `${prefix}, j’accepte la recommandation suivante : ${item.recommendation}` : '';
  const message = recommendationReply || `${prefix}, voici ma réponse : `;
  return { directory: agent.path, decisionKey: key, revision, question: item.title, source: `${item.file} · point ${item.sourceId}`, recommendationReply, options, message };
}
export function validateReplyText(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 8000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text)) throw Error('Réponse vide, trop longue (8 000 caractères maximum) ou contenant des caractères de contrôle.');
  return text;
}
