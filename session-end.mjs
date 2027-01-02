// La fin d'un travail dans un terminal que l'opérateur a ouvert, ou où il a écrit (demande de JC du 29/12/2026).
// Le silence ne prouve rien : l'agent peut attendre une réponse. AIOS lui demande donc une ligne de fin, et ne la
// croit que si l'opérateur n'a rien tapé depuis. La ligne porte un numéro qui monte à chaque fois : un écran qui se
// redessine remontre l'ancienne ligne, jamais une nouvelle.
import { announced, plainOutput } from './agent-tasks.mjs';
import { lookedByUser, touchedByUser, typedByUser } from './agent-model.mjs';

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

// Un clic n'est pas une réponse, sauf s'il remet au travail un agent au repos : l'écran bouge encore bien après.
// Une sélection ou un message « copié » ne le font bouger qu'un instant.
export const REST_MS = 3000, RESTART_MS = 10_000, WATCH_MS = 30_000;
// Un terminal fini se ferme seul 30 s plus tard (demande de JC du 02/01/2027), partout où la ligne de fin s'affiche.
// Chaque signe de vie repousse ces 30 s. L'agent se remet au travail (message en attente, travail en arrière-plan) :
// l'écran bouge sans arrêt bien après la ligne, qui ne vaut alors plus rien.
export const CLOSE_MS = 30_000, RESUME_MS = 5000;
const DRAFT_MIN = 2; // une seule touche répond à un menu ; à partir de deux, c'est un texte commencé
const KEYS = /\x1b\[200~([\s\S]*?)\x1b\[201~|\x1b[[O][0-?]*[ -/]*[@-~]|\x1b\r|[\s\S]/g;
// Ce qui reste écrit sans avoir été envoyé, en nombre de caractères.
export function draftAfter(size, data) {
  for (const [key, pasted] of String(data).matchAll(KEYS)) {
    if (pasted !== undefined) size += pasted.length;
    else if (key === '\r' || key === '\x03' || key === '\x15') size = 0;
    else if (key === '\x7f' || key === '\b') size = Math.max(0, size - 1);
    else if (key === '\x1b\r' || key >= ' ') size++;
  }
  return size;
}
// Finie, et rien d'écrit à l'agent qui attende encore d'être envoyé.
export const isDone = s => isOver(s.end) && !(s.draft >= DRAFT_MIN);
// L'heure où fermer ce terminal, ou 0 s'il doit rester ouvert.
export function closeDue(s, at) {
  if (!isOver(s.end)) s.endedAt = 0;
  else if (!s.endedAt || s.endedLevel !== s.end.level) { s.endedAt = at; s.endedLevel = s.end.level; }
  return isDone(s) ? Math.max(s.endedAt, s.touchedAt || 0, s.lookedAt || 0, s.stillSince) + CLOSE_MS : 0;
}
// L'écran a changé.
export function moved(s, at) {
  closeDue(s, at); if (at - s.stillSince > REST_MS) s.burstAt = at;
  s.stillSince = at;
  if (s.endedAt && at - Math.max(s.endedAt, s.burstAt || 0, s.touchedAt || 0, s.lookedAt || 0) >= RESUME_MS) s.end.typedLevel = s.end.level;
  if (!s.touch) return;
  const since = at - s.touch.at; if (since < RESTART_MS) return;
  if (since <= WATCH_MS) { s.typed = true; s.end.typedLevel = Math.max(s.end.typedLevel, s.touch.level); }
  s.touch = null; // au-delà, le clic est trop ancien pour en être la cause
}
// Ce que l'opérateur envoie au terminal.
export function noteInput(s, data, at) {
  if (s.touch && at - s.touch.at > WATCH_MS) s.touch = null;
  s.draft = draftAfter(s.draft || 0, data);
  if (typedByUser(data)) { s.typed = true; s.touch = null; s.screen.read(); operatorTyped(s.end, s.output); }
  else if (touchedByUser(data)) {
    s.screen.read(); readEnd(s.end, s.output); s.touchedAt = at;
    if (s.touch) s.touch.at = at; else if (at - s.stillSince >= REST_MS) s.touch = { at, level: s.end.level };
  } else if (lookedByUser(data)) { s.lookedAt = at; if (s.touch) s.touch.at = at; } // la molette fait bouger l'écran, pas l'agent
}
export const isOver = end => !!end.code && end.level > end.typedLevel;

// La consigne, ajoutée à celles de Claude pour cette session. Les autres CLI n'ont pas d'option sûre pour ça : leurs
// terminaux ouverts à la main ne se ferment pas seuls. Une seule ligne, et le mot de la fin n'y est jamais écrit tel quel.
const SKIP = ['install', 'quality'];
export function endArguments(provider, { mode, code, asked = false, quality = false }) {
  if (provider !== 'claude' || !code || quality || SKIP.includes(mode)) return [];
  return ['--append-system-prompt', `Consigne d’AIOS, qui a ouvert ce terminal. ${asked ? 'La première demande te donne sa propre ligne de fin : suis-la. Ce qui suit vaut seulement si l’opérateur t’écrit ensuite ici. ' : ''}Quand tout ce que l’opérateur t’a demandé est entièrement fini et que tu n’attends de lui ni réponse, ni accord, ni décision, termine ton message par une toute dernière ligne, seule, faite des mots AIOS, FINI, ${code}, d’un numéro et du mot OK, dans cet ordre, reliés par des tirets, sans espace. Le numéro vaut 1 la première fois, puis monte de 1 à chaque nouvelle fois dans cette session. AIOS ferme ce terminal 30 secondes après cette ligne. Si tu poses une question, si tu proposes un choix, si un travail tourne encore en arrière-plan ou au moindre doute, ne l’écris pas. Ne l’écris dans aucun fichier et n’en parle pas à l’opérateur.`];
}
