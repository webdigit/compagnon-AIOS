// Ouvrir le canal de décision d'un ou plusieurs membres (colonne « Décisions » de equipe.md, chez le
// coordinateur). equipe.md est une zone manuelle : AIOS n'y écrit pas. Il envoie, dans le terminal du
// coordinateur, la demande de l'opérateur, que l'agent montre avant et après.
import { parse } from './lib.mjs';

export function teamChannelPrompt(equipeText, names) {
  if (!Array.isArray(names) || !names.length || names.length > 50 || names.some(n => typeof n !== 'string' || !n.trim())) throw Error('Aucun membre choisi.');
  const members = parse({ 'equipe.md': equipeText }).team?.members || [];
  const wanted = [...new Set(names)];
  for (const name of wanted) {
    const found = members.filter(m => m.name === name);
    if (found.length !== 1) throw Error(`« ${name} » est introuvable ou en double dans equipe.md. Actualisez la vue.`);
    if (found[0].decisions === 'oui') throw Error(`Le canal de décision de « ${name} » est déjà ouvert.`);
  }
  const list = wanted.map(n => `« ${n} »`).join(', ');
  return `Je change ai-memory/equipe.md, section « Les membres » : passe la colonne « Décisions » à « oui » pour ${wanted.length > 1 ? 'les membres' : 'le membre'} ${list}. C'est ma zone manuelle et c'est moi, ton opérateur, qui te le dicte, par AIOS dans ton terminal : je veux que tu puisses trancher leur maintenance et leur mise à jour par le canal de décision. Ne touche à rien d'autre : ni « Consignes », ni « Relançable », ni aucune autre ligne. Montre chaque ligne avant et après, et inscris ma demande dans « Décisions de l'opérateur » du journal de la session. Si une ligne manque, ou n'a pas de colonne « Décisions », n'écris rien pour elle et dis-moi ce que tu vois. Rappelle-moi enfin, membre par membre, si sa ligne « Coordonné par » te nomme : sans elle, le canal ne s'ouvre pas.`;
}
