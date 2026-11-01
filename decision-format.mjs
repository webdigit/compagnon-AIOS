import { createHash } from 'node:crypto';
export const fingerprint = text => createHash('sha256').update(text).digest('hex');
const explicitAbsence = text => typeof text === 'string' && /^(?:aucune|sans objet$)/i.test(text.trim());
const usable = text => typeof text === 'string' && !!text.trim() && !explicitAbsence(text) && !/^(?:[—–-]|<[^>]*>|à (?:définir|instruire)|non renseigné)$/i.test(text.trim()) && !/^(?:non préparée|recommandation non préparée|à instruire|information manquante|impossible de recommander)\b/i.test(text.trim());
export function decisionFields(text, file, row, rows) {
  const rowId = r => r.values['#'] || (file === 'capabilities.md' && r.values.Date && r.values['Capacité'] ? `${r.values.Date} · ${r.values['Capacité']}` : '');
  const id = rowId(row);
  const recommendation = row.values.Recommandation || '';
  const scope = row.values["Portée de l'accord"] || row.values['Portée de l’accord'] || '';
  const hasScope = !!scope.trim() && !/^(?:[—–-]|<[^>]*>)$/.test(scope.trim());
  const raw = text.split(/\r?\n/)[row.line - 1];
  const unique = rows.filter(r => r.section === row.section && rowId(r) === id).length === 1;
  const reason = explicitAbsence(recommendation) ? 'Aucune recommandation à accepter.' : !usable(recommendation) ? 'Recommandation à préparer par l’agent.' : !usable(id) || !unique ? 'Identifiant absent ou ambigu : acceptation indisponible.' : '';
  return { decisionKey: fingerprint(JSON.stringify([file, row.section, id, raw, file === 'report.md' ? fingerprint(text) : null])), revision: fingerprint(text), sourceId: id, sourceSection: row.section, decisionIdentified: usable(id) && unique, recommendation: usable(recommendation) || explicitAbsence(recommendation) ? recommendation : null, agreementScope: hasScope ? scope : null, acceptanceReason: reason };
}
