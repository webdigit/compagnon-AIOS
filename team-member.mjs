// Faire entrer un agent dans l'équipe d'un pilote, ou l'en sortir, depuis la vue Coordination. L'équipe se déclare en
// zone manuelle (equipe.md chez le pilote, « Coordonné par » chez le membre) : AIOS n'y écrit rien. Il dicte à chacun,
// dans son propre terminal, les valeurs exactes. Les fichiers sont relus avant chaque demande.
import path from 'node:path';
import { parse } from './lib.mjs';
import { handoffPath } from './team-channel.mjs';
import { missionPair } from './mission-actions.mjs';
import { readPairExchanges } from './missions-exchange.mjs';

const key = p => path.resolve(p).toLowerCase();
const STALE = 'Cette équipe a changé. Actualisez la vue.';
const day = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };
const LOG = 'inscris ma demande dans « Décisions de l\'opérateur » du journal de la session';
const intro = (now, name) => `[équipe · AIOS · ${day(now)}] ${name}, c'est moi, ton opérateur, qui te le dicte, par AIOS dans ton terminal.`;

// Chez le pilote : la ligne du nouveau membre. Ni relance ni délégation de consignes ne s'ouvrent avec elle.
export function addPilotPrompt(pilot, agent, name, now = Date.now()) {
  const sep = agent.path.includes('\\') ? '\\' : '/', report = agent.path.replace(/[\\/]+$/, '') + sep + 'ai-memory' + sep + 'report.md';
  return `${intro(now, pilot.name)} ${name} entre dans ton équipe. Ajoute une ligne à ai-memory/equipe.md, section « Les membres », ta zone manuelle, avec ces valeurs :
- « Membre » : ${name}
- « Projet » : ${name}, ${agent.path}
- « Rapport » : \`${report}\`
- « Tâche programmée » : \`aucune\`
- « Passage attendu » : \`aucun\`
- « Relançable » : \`non\`
- « Décisions » : \`oui\`
- « Consignes » : \`non\`
- « Ce qu'il m'adresse » : \`${handoffPath(agent.path, pilot.name)}\`
- « Depuis le » : ${day(now)}
Crée aussi chez toi, s'il manque, le sous-dossier ../handoff/${name}/. Ne touche à aucune autre ligne. Si une colonne manque dans ton tableau, passe-la et dis-le-moi. S'il y figure déjà, n'écris rien et dis-moi ce que tu vois. Montre-moi la ligne ajoutée, et ${LOG}. Je règle son côté, « Coordonné par », avec lui dans son propre terminal.`;
}

// Chez le membre : « Coordonné par » et « Son dossier d'échange », dans « Où vit le dossier ».
export function addMemberPrompt(pilot, agent, name, now = Date.now()) {
  return `${intro(now, agent.name)} Tu entres dans l'équipe de ${pilot.name}, ton coordinateur (noyau/en-paire.md, « Le canal de décision », point 1). Dans la section « Où vit le dossier » de ton NOYAU, ce sont des trous à remplir, pas du texte du gabarit :
- « Coordonné par » : \`${pilot.name}\`
- « Son dossier d'échange » : \`${handoffPath(pilot.path, name)}\`
Crée aussi chez toi, s'il manque, le sous-dossier ../handoff/${pilot.name}/. Si « Coordonné par » nomme déjà un autre agent, n'écris rien et dis-le-moi. Ne touche à rien d'autre. Montre les deux lignes avant et après, ${LOG}, et dis-moi si j'ai le NOYAU à recoller dans les Instructions du projet (pas si elles sont le pointeur).`;
}

const KEEP = 'N\'efface aucun fichier et garde les dossiers d\'échange. Si une mission est encore ouverte entre vous, dis-le-moi.';
export function removePilotPrompt(pilot, name, pairName, now = Date.now()) {
  return `${intro(now, pilot.name)} ${name} sort de ton équipe. Retire sa ligne de ai-memory/equipe.md, section « Les membres », ta zone manuelle.${pairName ? ` Retire aussi de ton paire.md, sous « Mes paires », la ligne du collègue ${pairName}.` : ''} Recopie d'abord mot pour mot ce que tu retires dans le journal de la session, pour pouvoir le remettre. Tu ne tranches plus sa maintenance, tu ne le mets plus à jour et tu ne le relances plus. ${KEEP} Ne touche à aucune autre ligne. Montre-moi ce que tu as retiré, et ${LOG}. Je règle son côté avec lui dans son propre terminal.`;
}
export function removeMemberPrompt(pilot, agent, pairName, now = Date.now()) {
  return `${intro(now, agent.name)} Tu sors de l'équipe de ${pilot.name}. Dans la section « Où vit le dossier » de ton NOYAU, ce sont des trous à remplir, pas du texte du gabarit :
- « Coordonné par » : \`aucun\`
- « Son dossier d'échange » : \`aucun\`
${pairName ? `Retire aussi de ton paire.md, sous « Mes paires », la ligne du collègue ${pairName}. ` : ''}Recopie d'abord mot pour mot ce que tu remplaces dans le journal de la session, pour pouvoir le remettre. Je retire aussi ce que je lui avais délégué chez toi : relis les reçus de decisions-operateur-aios/, et si « Consignes du coordinateur », « Maintenance par le pilote », « Mise à jour à la demande du coordinateur » ou les bonnes pratiques communes sont ouvertes à ton registre, referme-les. ${KEEP} Si « Coordonné par » nomme un autre agent que ${pilot.name}, n'écris rien et dis-le-moi. Montre les lignes avant et après, ${LOG}, et dis-moi si j'ai le NOYAU à recoller dans les Instructions du projet (pas si elles sont le pointeur).`;
}

// La demande à écrire chez `agent`, qui est le pilote ou le compagnon concerné. request : { action, pilot, member }.
export async function prepareTeamMember({ coordination, missions }, agentAt, agent, request, readEquipe, now = Date.now()) {
  const { action, pilot: pilotPath, member: memberPath } = request && typeof request === 'object' ? request : {};
  if (!['add', 'remove'].includes(action)) throw Error('Action non reconnue.');
  const pilot = typeof pilotPath === 'string' && agentAt(pilotPath), member = typeof memberPath === 'string' && agentAt(memberPath);
  if (!pilot?.team || !member || key(pilot.path) === key(member.path)) throw Error(STALE);
  const atPilot = key(agent.path) === key(pilot.path);
  if (!atPilot && key(agent.path) !== key(member.path)) throw Error(STALE);
  const groups = coordination?.groups || [], own = g => key(g.coordinatorPath) === key(pilot.path), line = g => g.members.find(m => m.targetPath && key(m.targetPath) === key(member.path));
  const entry = groups.filter(own).map(line).find(Boolean), elsewhere = groups.find(g => !own(g) && line(g));
  const pair = missionPair(missions, pilot, member);
  if (action === 'add') {
    if (member.team) throw Error('Ce compagnon coordonne déjà une équipe : il ne peut pas entrer dans une autre.');
    if (elsewhere) throw Error('Ce compagnon est déjà dans l’équipe d’un autre pilote. Retirez-le d’abord de cette équipe.');
    const name = entry?.name || pair.member?.name || path.basename(member.path);
    if (!atPilot) return addMemberPrompt(pilot, member, name, now);
    if (entry) throw Error('Ce compagnon est déjà dans cette équipe. Actualisez la vue.');
    const listed = parse({ 'equipe.md': await readEquipe(pilot.path) }).team.members;
    if (listed.some(m => m.name.toLowerCase() === name.toLowerCase())) throw Error(`« ${name} » figure déjà dans equipe.md. Vérifiez cette ligne avant d’ajouter ce compagnon.`);
    return addPilotPrompt(pilot, member, name, now);
  }
  // Le côté du membre peut partir après celui du pilote : sa ligne a alors pu disparaître entre-temps.
  if (!entry && (atPilot || elsewhere)) throw Error(STALE);
  // Une paire qui a encore une mission ouverte reste en place, sinon la mission n'aurait plus personne pour la suivre.
  const open = pair.member ? await readPairExchanges(pilot, member, pair.member.name) : [];
  const owner = atPilot ? pilot : member, proof = pair.member?.evidence?.find(e => key(e.ownerPath) === key(owner.path));
  const pairName = proof && !open.length ? owner.pairs?.find(p => p.line === proof.line)?.name || '' : '';
  return atPilot ? removePilotPrompt(pilot, entry.name, pairName, now) : removeMemberPrompt(pilot, member, pairName, now);
}
