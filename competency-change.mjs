// Ajouter, modifier ou retirer une compétence depuis la Carte (demande de JC du 29/12/2026) : une phrase suffit.
// AIOS n'écrit rien chez l'agent. Il lui transmet la phrase, et le clic vaut accord pour qu'il l'inscrive lui-même.
// Règle du gabarit (NOYAU §6) : une compétence qu'on active part stagiaire ; un grade ne change qu'à l'évaluation.
import { editRules } from './folder-names.mjs';

export const PHRASE_MAX = 1000;
export function competencyPhrase(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu, ' ').trim();
  if (!text) throw Error('Écris la compétence en une phrase.');
  if (text.length > PHRASE_MAX) throw Error('La phrase doit tenir en 1 000 caractères.');
  return text;
}

const START = 'Cette demande vient de moi, ton opérateur : je l’ai écrite dans la Carte d’AIOS, qui te la transmet. Lis tes instructions avant de travailler.';
const quoted = text => `> ${text.replace(/\n+/g, '\n> ')}`;
const common = (what, noted) => `En cliquant, j’ai donné mon accord pour ${what}. Fais-le maintenant, sans me redemander, dans la forme que tes fichiers portent déjà. ${noted} Inscris ma décision au registre de capabilities.md et dans « Décisions de l’opérateur » du journal de la session, à la date du jour.

Cette demande n’ouvre aucun droit de plus et ne change aucun autre grade. Ne touche ni aux noyaux, ni aux règles apprises, ni aux erreurs, ni aux cas du journal. Si un texte que tu ne peux pas modifier dit encore autre chose, signale-le-moi en une ligne.`;
const END = 'Dis-moi ensuite, en deux ou trois lignes, ce que tu as écrit. N’invente rien. Si ma phrase peut se comprendre de deux façons, ou si tes fichiers ne correspondent pas à ce que je décris, n’écris rien et pose-moi une seule question.';

// competencies : celles que l'agent déclare maintenant (lib.mjs). change : { action, name, text }.
export function competencyPrompt(competencies, change) {
  if (!change || typeof change !== 'object') throw Error('Demande de compétence invalide.');
  if (change.action === 'add') return [START, 'J’ajoute une compétence :', quoted(competencyPhrase(change.text)),
    common('l’activer', 'Donne-lui l’identifiant libre suivant et un nom court tiré de mes mots, au grade de départ : stagiaire, date du jour, accordé par « activation ». Ajoute-la à « Grades actuels » de capabilities.md, et ce qu’elle couvre dans l’identité de operational-state.md. Si une de tes compétences couvre déjà ce travail, n’écris rien et dis-moi laquelle.'), END].join('\n\n');
  const found = competencies.filter(c => c.name === change.name);
  if (found.length !== 1) throw Error('Compétence introuvable ou en double dans capabilities.md. Actualisez la vue.');
  const name = found[0].name;
  if (change.action === 'edit') return [START, `Je modifie ta compétence « ${name} » :`, quoted(competencyPhrase(change.text)),
    common('changer cette compétence, et elle seule', 'Garde son identifiant, son grade et sa date. Corrige son nom s’il ne dit plus ce qu’elle couvre, et ce qu’elle couvre là où tu le tiens.'),
    'Si ma phrase élargit cette compétence, ce que ton registre t’ouvre reste limité à ce qu’elle couvrait avant : sur la partie ajoutée, tu prépares et tu proposes, comme un stagiaire, jusqu’à ma prochaine décision de grade. Note-le au registre.', END].join('\n\n');
  if (change.action === 'remove') {
    if (competencies.length < 2) throw Error('C’est sa seule compétence. Ajoute d’abord la nouvelle, ou modifie celle-ci.');
    return [START, `Je retire ta compétence « ${name} » : tu ne l’exerces plus.`,
      common('la retirer', 'Enlève sa ligne de « Grades actuels » et de l’identité de operational-state.md, et referme au registre ce qui était ouvert sur elle seule. Garde l’historique : rien ne s’efface du journal, des règles ni des décisions passées. Si je te la redonne un jour, elle repartira stagiaire.'), END].join('\n\n');
  }
  throw Error('Action de compétence non reconnue.');
}

// Le clic vaut accord : Claude écrit sans redemander les fichiers où une compétence se tient, et eux seuls.
// Les autres CLI gardent leurs propres demandes.
const FILES = ['capabilities.md', 'operational-state.md', 'journal/**'];
export function competencyArguments(provider, names = []) {
  if (provider !== 'claude') return [];
  return ['--settings', JSON.stringify({ permissions: { allow: editRules(FILES, names), ...(names.length ? { additionalDirectories: names } : {}) } })];
}
