// Répliques du salon (gabarit compagnon 0.52.0) : l'agent écrit lui-même ai-memory/repliques.md, AIOS
// ne fait que le lire. On ne garde que les lignes de liste, courtes, sans gabarit à remplir (<…>), et
// on les affiche toujours en texte simple (textContent) : jamais interprétées.
const MAX_TEXT = 4000, MAX_QUIPS = 12, MAX_LENGTH = 80;

export function parseQuips(text) {
  if (typeof text !== 'string' || !text) return [];
  const quips = [];
  for (const line of text.slice(0, MAX_TEXT).split(/\r?\n/)) {
    const match = /^\s*[-*]\s+(.+?)\s*$/.exec(line);
    if (!match || /[<>]/.test(match[1])) continue;
    const quip = match[1].replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
    if (!quip || quip.length > MAX_LENGTH) continue;
    if (!quips.includes(quip)) quips.push(quip);
    if (quips.length >= MAX_QUIPS) break;
  }
  return quips;
}
