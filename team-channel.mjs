// Ouvrir le canal de décision entre un coordinateur et ses membres (noyau/en-paire.md, « Le canal de
// décision », point 1). Il se déclare des deux côtés, en zone manuelle : AIOS n'écrit rien. Il dicte,
// dans le terminal de chacun, les valeurs exactes qu'il connaît par les dossiers parcourus.
import { parse } from './lib.mjs';

// Adresse d'un sous-dossier d'échange, avec le séparateur du dossier de l'agent (« \ » sous Windows).
export const handoffPath = (agentPath, name) => { const sep = agentPath.includes('\\') ? '\\' : '/'; return agentPath.replace(/[\\/]+$/, '') + sep + 'handoff' + sep + name + sep; };
const empty = v => !v || /^(aucun|aucune|-|—)$/i.test(v.trim());
// Le canal est fermé côté coordinateur si « Décisions » n'est pas « oui », ou si « Ce qu'il m'adresse » est vide.
export const channelClosed = m => m.decisions !== 'oui' || empty(m.address);

// Chez le coordinateur : « Décisions » à oui et l'adresse exacte de « Ce qu'il m'adresse », membre par membre.
export function teamChannelPrompt(equipeText, coordinator, group, names) {
  if (!Array.isArray(names) || !names.length || names.length > 50 || names.some(n => typeof n !== 'string' || !n.trim())) throw Error('Aucun membre choisi.');
  const members = parse({ 'equipe.md': equipeText }).team?.members || [];
  const lines = [];
  for (const name of [...new Set(names)]) {
    const found = members.filter(m => m.name === name);
    if (found.length !== 1) throw Error(`« ${name} » est introuvable ou en double dans equipe.md. Actualisez la vue.`);
    const resolved = (group?.members || []).find(m => m.name === name && m.status === 'resolved' && m.targetPath);
    if (!resolved) throw Error(`Le dossier de « ${name} » n'est pas identifié dans les dossiers parcourus. Actualisez la vue.`);
    const address = handoffPath(resolved.targetPath, coordinator.name);
    if (found[0].decisions === 'oui' && found[0].address === address) throw Error(`Le canal de « ${name} » est déjà ouvert de ton côté.`);
    lines.push(`- « ${name} » : « Décisions » à « oui », et « Ce qu'il m'adresse » à \`${address}\``);
  }
  return `Je change ai-memory/equipe.md, section « Les membres ». C'est ma zone manuelle et c'est moi, ton opérateur, qui te le dicte, par AIOS dans ton terminal, pour ouvrir le canal de décision (noyau/en-paire.md, « Le canal de décision », point 1) :\n${lines.join('\n')}\nCrée aussi chez toi, s'il manque, le sous-dossier ../handoff/<nom du membre>/ de chacun. Ne touche à rien d'autre : ni « Consignes », ni « Relançable », ni aucune autre ligne. Si une valeur est déjà juste, n'y touche pas. Montre chaque ligne avant et après, et inscris ma demande dans « Décisions de l'opérateur » du journal de la session. Si une ligne ou une colonne manque, n'écris rien pour elle et dis-moi ce que tu vois. L'autre côté, « Coordonné par » chez chaque membre, je le règle avec lui dans son propre terminal.`;
}

// Chez le membre : « Coordonné par » et « Son dossier d'échange », dans « Où vit le dossier ».
export function memberChannelPrompt(coordinator, memberName) {
  const address = handoffPath(coordinator.path, memberName);
  return `Je règle ton côté du canal de décision avec ${coordinator.name}, ton coordinateur (noyau/en-paire.md, « Le canal de décision », point 1). C'est moi, ton opérateur, qui te le dicte, par AIOS dans ton terminal. Dans la section « Où vit le dossier » de ton NOYAU, ce sont des trous à remplir, pas du texte du gabarit :\n- « Coordonné par » : \`${coordinator.name}\`\n- « Son dossier d'échange » : \`${address}\`\nCrée aussi chez toi, s'il manque, le sous-dossier ../handoff/${coordinator.name}/ : c'est là que tu lui déposeras tes missions D. Si une valeur est déjà juste, n'y touche pas. Ne touche à rien d'autre. Montre les deux lignes avant et après, inscris ma demande dans « Décisions de l'opérateur » du journal de la session, et dis-moi si j'ai le NOYAU à recoller dans les Instructions du projet (pas si elles sont le pointeur).`;
}
