// La tournée du pilote (accord de JC du 19/12/2026) : à l'ouverture d'AIOS, une fois par intervalle,
// AIOS lance le passage de coordination du pilote dans son terminal (noyau/coordination.md). AIOS ne
// raisonne pas et n'écrit rien chez les agents : il garde seulement, dans sa configuration, le réglage
// et l'heure de la dernière tournée.
export const ROUND_HOURS = [6, 12, 24, 48, 72, 168];
export const ROUND_DEFAULT = { enabled: true, hours: 24, last: null };

export function normalizeRound(value = {}) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : ROUND_DEFAULT.enabled,
    hours: ROUND_HOURS.includes(v.hours) ? v.hours : ROUND_DEFAULT.hours,
    last: typeof v.last === 'string' && Number.isFinite(Date.parse(v.last)) ? v.last : null
  };
}
export function roundDue(settings, now = Date.now()) {
  const s = normalizeRound(settings);
  return s.enabled && (!s.last || now - Date.parse(s.last) >= s.hours * 3600000);
}
export function pilotRoundPrompt(coordinator) {
  return `Fais ta tournée maintenant : c'est ton passage de coordination (noyau/coordination.md), lancé par AIOS à son ouverture, à ma demande, une fois par intervalle. Pour chaque membre de equipe.md, dans l'ordre : lis son rapport, jamais sa mémoire. Réponds à ses missions D en attente, et tranche par consigne de maintenance ce que son reçu maintenance-pilote t'accorde (noyau/maintenance-pilote.md). Ouvre une mission U à un membre en retard de version si son reçu mise-a-jour-pilote le permet. Rien au-delà des accords déjà donnés, aucune relance de tâche programmée sans la capacité qui la permet, rien vers l'extérieur. Termine par ton rapport, puis dis-moi en quelques lignes, membre par membre, ce que tu as fait et ce qui m'attend, ${coordinator.name ? `en signant ${coordinator.name}` : 'en signant de ton nom'}.`;
}
