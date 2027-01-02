// Les choix courants (gabarit 0.60.0, noyau/delegations.md, « Choix courants ») : l'agent règle seul un choix interne,
// réversible et recommandé, puis l'inscrit dans choix-courants.md. AIOS lit ce fichier pour le montrer, et ne l'écrit
// jamais : « Annuler » porte la demande à l'agent, dans son terminal.
import { tables } from './lib.mjs';

export const CHOICES_FILE = 'choix-courants.md';
export const CHOICES_DELEGATION = 'Choix courants';
const clean = value => String(value ?? '').replace(/[*`\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const MAX = 60;

// « jj/mm/aaaa », ou null : une date illisible n'écarte pas la ligne.
function day(value) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value); if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 ? d.getTime() : null;
}
export function parseChoices(text = '') {
  return tables(text).filter(r => /^Choix réglés/i.test(r.section) && r.values.Choix && !r.cells.some(c => /^<.*>$/.test(c))).slice(0, MAX).map(r => {
    const state = clean(r.values['État']).toLowerCase();
    return { id: clean(r.values['#']).slice(0, 20), date: clean(r.values.Date), at: day(clean(r.values.Date)), choice: clean(r.values.Choix).slice(0, 400), done: clean(r.values['Ce qui a été fait']).slice(0, 600), undo: clean(r.values['Pour revenir en arrière']).slice(0, 600), by: clean(r.values.Par).slice(0, 120), state: /^(appliqu|réglé|fait)/.test(state) ? 'applied' : /^annul/.test(state) ? 'undone' : 'unknown', line: r.line };
  });
}
export const choicesDelegated = agent => (agent?.delegations || []).some(d => d.name === CHOICES_DELEGATION && d.state === 'active');

export function undoChoicePrompt(choices, { id } = {}) {
  const found = choices.filter(c => c.id && c.id === id);
  if (found.length !== 1) throw Error('Choix introuvable ou en double dans choix-courants.md. Actualisez la vue.');
  const c = found[0];
  if (c.state !== 'applied') throw Error('Ce choix n’est plus appliqué. Actualisez la vue.');
  return `Cette demande vient de moi, ton opérateur, envoyée par AIOS dans ton terminal. J’annule ton choix ${c.id} du ${c.date || 'jour non noté'}, inscrit dans ai-memory/${CHOICES_FILE} : « ${c.choice} ». Suis noyau/delegations.md, « Choix courants » : reviens en arrière comme la ligne le dit, passe son État à « annulé le » avec la date du jour, et inscris mes mots au journal. Ce sujet me revient désormais : ne le tranche plus seul, et présente-le-moi avec ta recommandation la prochaine fois qu’il se pose. Ne touche à rien d’autre. Si la ligne ne correspond pas, ou si revenir en arrière toucherait un client, de l’argent, un envoi ou un site en ligne, n’y touche pas et dis-moi ce que tu vois.`;
}

// Les sujets réservés que les mots suffisent à reconnaître : AIOS ne transmet pas ces points, ils vont droit à
// l'opérateur. Ce n'est qu'un premier filtre, volontairement court : l'agent trie le reste (pilot-recos.mjs).
// « facture » seul n'y est pas : « où classer les factures » est un choix d'organisation.
const RESERVED = /(?<!\p{L})(?:prix|tarifs?|tarifaires?|devis|abonnements?|paie(?:ment|r)s?|payer|rembours\p{L}*|refactur\p{L}*|facturer|facturation|eur|euros?|rgpd|gdpr|violation|fuite de données|incident|mots? de passe|promouvoir|promotion|rétrograd\p{L}*|grades?|désabonn\p{L}*|résili\p{L}*)(?!\p{L})|€/iu;
export const plainlyReserved = item => RESERVED.test(`${item?.title || ''} ${item?.detail || ''} ${item?.recommendation || ''}`);
