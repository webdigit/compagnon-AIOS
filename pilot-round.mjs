// La tournée du pilote (accord de JC du 19/12/2026) : à l'ouverture d'AIOS, une fois par intervalle,
// AIOS lance le passage de coordination du pilote dans son terminal (noyau/coordination.md). AIOS ne
// raisonne pas et n'écrit rien chez les agents : il garde seulement, dans sa configuration, le réglage
// et l'heure de la dernière tournée.
export const ROUND_HOURS = [6, 12, 24, 48, 72, 168];
export const ROUND_DEFAULT = { enabled: true, hours: 24, last: null, care: true, repair: true, recos: false };

export function normalizeRound(value = {}) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : ROUND_DEFAULT.enabled,
    hours: ROUND_HOURS.includes(v.hours) ? v.hours : ROUND_DEFAULT.hours,
    last: typeof v.last === 'string' && Number.isFinite(Date.parse(v.last)) ? v.last : null,
    care: typeof v.care === 'boolean' ? v.care : ROUND_DEFAULT.care, // le soin demandé par le pilote (pilot-care.mjs)
    repair: typeof v.repair === 'boolean' ? v.repair : ROUND_DEFAULT.repair, // les réparations simples, sans attendre l'opérateur
    recos: typeof v.recos === 'boolean' ? v.recos : ROUND_DEFAULT.recos // les recommandations d'entretien (pilot-recos.mjs) : coupé tant que l'opérateur n'a pas coché
  };
}
export function roundDue(settings, now = Date.now()) {
  const s = normalizeRound(settings);
  return s.enabled && (!s.last || now - Date.parse(s.last) >= s.hours * 3600000);
}
const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

export function pilotRoundPrompt(coordinator, now = Date.now()) {
  return `[tournée du pilote · AIOS · ${stamp(now)}] Fais ta tournée maintenant : c'est ton passage de coordination (noyau/coordination.md), lancé par AIOS à son ouverture, à ma demande, une fois par intervalle. Pour chaque membre de equipe.md, dans l'ordre : lis son rapport, jamais sa mémoire. Réponds à ses missions D en attente, et tranche par consigne de maintenance ce que son reçu maintenance-pilote t'accorde (noyau/maintenance-pilote.md). Ouvre une mission U à un membre en retard de version si son reçu mise-a-jour-pilote le permet. Relance toi-même la tâche programmée d'un membre dont la capacité « Relance seule » est ouverte, aux conditions de noyau/coordination.md, point 5 : cette tournée vaut un run de ta tâche programmée. Sans cette capacité, propose la relance. Si cette session ne sait pas déclencher une tâche, ne contourne pas : liste les relances que tu aurais faites, consigne comprise. Passe aussi tes propres points ouverts au tri « Choix courants » de noyau/delegations.md, si cette ligne est active chez toi. Rien au-delà des accords déjà donnés, rien vers l'extérieur. Termine par ton rapport, puis dis-moi en quelques lignes, membre par membre, ce que tu as fait, ce que l'équipe a réglé seule et ce qui m'attend vraiment, ${coordinator.name ? `en signant ${coordinator.name}` : 'en signant de ton nom'}.`;
}
