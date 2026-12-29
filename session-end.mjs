// La fin d'un travail dans un terminal que l'opérateur a ouvert, ou où il a écrit (demande de JC du 29/12/2026).
// Le silence ne prouve rien : l'agent peut attendre une réponse. AIOS lui demande donc une ligne de fin, et ne la
// croit que si l'opérateur n'a rien tapé depuis. La ligne porte un numéro qui monte à chaque fois : un écran qui se
// redessine remontre l'ancienne ligne, jamais une nouvelle.
import { announced, plainOutput } from './agent-tasks.mjs';

// -1 : rien d'annoncé ; 0 : la ligne demandée au lancement (AIOS-FINI-code) ; 1 et plus : les suivantes.
export function endLevel(output, code) {
  if (!code) return -1;
  const levels = [...plainOutput(output).matchAll(new RegExp(`AIOS-FINI-${code}-(\\d{1,3})-OK`, 'g'))].map(m => Number(m[1]));
  return levels.length ? Math.max(...levels) : announced(output, code) ? 0 : -1;
}
// Ce qu'une session retient : le plus haut numéro vu, et celui qui était déjà là à la dernière saisie de l'opérateur.
export const newEnd = code => ({ code, level: -1, typedLevel: -1 });
export function readEnd(end, output) { end.level = Math.max(end.level, endLevel(output, end.code)); return end; }
export function operatorTyped(end, output) { readEnd(end, output); end.typedLevel = end.level; }
export const isOver = end => !!end.code && end.level > end.typedLevel;

// La consigne, ajoutée à celles de Claude pour cette session. Les autres CLI n'ont pas d'option sûre pour ça : leurs
// terminaux ouverts à la main ne se ferment pas seuls. Une seule ligne, et le mot de la fin n'y est jamais écrit tel quel.
const SKIP = ['install', 'quality'];
export function endArguments(provider, { mode, code, asked = false, quality = false }) {
  if (provider !== 'claude' || !code || quality || SKIP.includes(mode)) return [];
  return ['--append-system-prompt', `Consigne d’AIOS, qui a ouvert ce terminal. ${asked ? 'La première demande te donne sa propre ligne de fin : suis-la. Ce qui suit vaut seulement si l’opérateur t’écrit ensuite ici. ' : ''}Quand tout ce que l’opérateur t’a demandé est entièrement fini et que tu n’attends de lui ni réponse, ni accord, ni décision, termine ton message par une toute dernière ligne, seule, faite des mots AIOS, FINI, ${code}, d’un numéro et du mot OK, dans cet ordre, reliés par des tirets, sans espace. Le numéro vaut 1 la première fois, puis monte de 1 à chaque nouvelle fois dans cette session. Cette ligne permet à AIOS de fermer ce terminal quand un collègue t’attend. Si tu poses une question, si tu proposes un choix ou au moindre doute, ne l’écris pas. Ne l’écris dans aucun fichier et n’en parle pas à l’opérateur.`];
}
