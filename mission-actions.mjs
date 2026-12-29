// Agir sur une mission depuis la vue Missions. AIOS n'écrit rien dans les dossiers d'échange : il ouvre le terminal
// de celui qui doit agir, avec la demande de l'opérateur. Les fichiers de la paire sont relus avant chaque demande.
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { handoffPath } from './team-channel.mjs';
import { readFinishedFile, readPairExchanges, readExchangeFile } from './missions-exchange.mjs';
import { applyText, briefPrompt, gatherPrompt, PLAN_RULES, planFollowUp, REVIEW_LINE } from './plan-review.mjs';

export const STALE_DAYS = 7;
const key = p => path.resolve(p).toLowerCase();
const STALE_VIEW = 'Cette mission ou cette paire a changé. Actualisez la vue.', IN_REVIEW = 'Le Responsable qualité relit ce travail. AIOS le rend ensuite au pilote.';

// Jours pleins depuis le dernier dépôt, d'après l'heure inscrite dans son nom.
export function missionAge(stamp, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(stamp || '');
  return m ? Math.max(0, Math.floor((now - new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()) / 86400000)) : 0;
}
const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const label = exchange => exchange.id ? `la mission ${exchange.id}` : `le dépôt sans numéro « ${exchange.file} »`;
const head = (now, name, other, exchange) => `[mission · AIOS · ${stamp(now)}] ${name}, c'est moi, ton opérateur, par AIOS dans ton terminal. Il s'agit de ${label(exchange)} avec ${other} (noyau/en-paire.md). Dernier dépôt : ${exchange.file}.`;

export function answerText(value, empty = 'Écrivez votre réponse avant de l’envoyer.') {
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (!text) throw Error(empty);
  if (text.length > 2000 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(text)) throw Error('Le texte doit tenir en 2 000 caractères, sans caractère spécial de contrôle.');
  return text;
}

// Qui reçoit la demande : celui qui doit avancer, ou celui qui conduit la mission pour l'arrêter et porter une réponse.
export function missionTarget(action, exchange) {
  if (action === 'push') return exchange.waitingFor === 'executor' ? 'executor' : 'pilot';
  // Un dépôt sans numéro ne peut pas être clos par un complément : seul son auteur peut le ranger.
  return exchange.id ? exchange.openedBy : exchange.authorSide;
}

export function missionPrompt(action, name, other, exchange, { text = '', now = Date.now() } = {}) {
  const intro = head(now, name, other, exchange), plan = exchange.plan && missionTarget(action, exchange) === 'pilot' ? `\n${planFollowUp(exchange.plan)}` : '';
  if (action === 'push' && plan && exchange.review?.state) return `${intro}\n${applyText({ ...exchange.review, id: exchange.id, colleague: other })}\nNe traite que ce plan. Termine en me disant en quelques lignes où il en est.`;
  if (action === 'push') return `${intro} La main est à toi et je te relance. Relis les fichiers de cette mission, puis fais ce qui t'attend maintenant, selon ce module, et dépose ton fichier. Si elle est déjà close, range-la. Si quelque chose te bloque ou demande ma décision, dis-le-moi ici. ${plan ? `${plan}\nNe traite que ce plan.` : 'Ne traite que cette mission.'} Termine en me disant en quelques lignes où elle en est.`;
  if (action === 'stop' && !exchange.id) return `${intro} Ma décision : « J'arrête ce dépôt, il n'appelle plus de suite. » Déplace ce seul fichier dans _clos/, dans le même sous-dossier d'échange, sans changer son nom ni son contenu. N'efface rien. Confirme-moi en une ligne.`;
  if (action === 'stop') return `${intro} Ma décision, à citer mot pour mot : « J'arrête la mission ${exchange.id}. » Dépose le complement qui en cite l'abandon, avec la date d'aujourd'hui, l'en-tête et le marqueur de fin habituels. Son titre est exactement « # Mission ${exchange.id} abandonnée », rien d'autre sur cette ligne : c'est ce qu'AIOS lit pour la retirer. Puis range selon ce module, dans l'ordre prévu. N'efface aucun fichier et n'entreprends rien d'autre. Confirme-moi en une ligne.`;
  if (action === 'answer') return `${intro} Tu as demandé ma décision. La voici, à citer mot pour mot :\n« ${text} »\nDépose le complement qui la cite avec la date d'aujourd'hui, sans la reformuler, et la mission reprend. Si j'arrête la mission, le titre du complement est exactement « # Mission ${exchange.id} abandonnée ». Si ma réponse ne suffit pas pour trancher, dis-le-moi ici et n'écris rien. Inscris-la aussi dans « Décisions de l'opérateur » du journal de la session.${plan}`;
  throw Error('Action non reconnue.');
}

export function sortPrompt(pilot, waiting, now = Date.now()) {
  const lines = waiting.map(({ name, exchange }) => `- ${name} · ${exchange.id ? `mission ${exchange.id}` : 'sans numéro'} · ${exchange.file} · ${missionAge(exchange.stamp, now)} jours`);
  return `[tri des missions · AIOS · ${stamp(now)}] ${pilot.name}, c'est moi, ton opérateur, par AIOS dans ton terminal. Ces missions n'ont pas bougé depuis plus d'une semaine (noyau/en-paire.md) :\n${lines.join('\n')}\nPour chacune, relis ses fichiers. Si la main est à toi, traite-la maintenant : ta revue, ou ta réponse. Si la main est à l'autre, dis-moi si elle a encore un sens. Ne relance personne toi-même. Puis présente-moi en une seule liste courte celles que tu proposes d'arrêter, avec la raison en quelques mots, et attends mon accord : l'abandon est ma décision. Pour chaque mission que j'arrête, dépose le complement qui cite mes mots, au titre exact « # Mission <numéro> abandonnée ». N'efface aucun fichier.`;
}

// Le responsable qui suit les missions d'un compagnon : le pilote de son département (décision de JC, 27 et 29/12/2026),
// c'est-à-dire celui qui y mène le plus de compagnons, d'après equipe.md et paire.md. Rien pour le responsable lui-même.
export function attachMissionLeads(data) {
  const byKey = new Map(data.agents.map(a => [key(a.path), a])), led = new Map();
  for (const graph of [data.coordination, data.missions]) for (const g of graph?.groups || []) {
    const lead = byKey.get(key(g.coordinatorPath)); if (!lead) continue;
    const team = led.get(lead) || new Set(); led.set(lead, team);
    for (const m of g.members) { const agent = m.targetPath && byKey.get(key(m.targetPath)); if (agent && agent !== lead) team.add(agent); }
  }
  const leads = new Map();
  for (const [lead, team] of led) {
    const home = lead.department || '', size = [...team].filter(a => (a.department || '') === home).length, best = leads.get(home);
    if (size && (!best || size > best.size)) leads.set(home, { lead, size });
  }
  for (const agent of data.agents) { const lead = leads.get(agent.department || '')?.lead; agent.missionLead = lead && lead !== agent ? lead.path : null; agent.leadsMissions = lead === agent; }
  return data;
}

// Où en est la paire entre le responsable et l'agent : quels côtés la déclarent déjà dans leur paire.md.
export function missionPair(graph, lead, agent) {
  const find = (a, b) => (graph?.groups || []).find(g => key(g.coordinatorPath) === key(a.path))?.members.find(m => m.targetPath && key(m.targetPath) === key(b.path));
  const member = find(lead, agent), says = who => !!member?.evidence?.some(e => key(e.ownerPath) === key(who.path));
  return { member, reversed: !!find(agent, lead), pilotSide: says(lead), executorSide: says(agent) };
}
const PAIR_HEAD = '| Collègue | Son projet | Ce qu\'il m\'adresse | Mon rôle | Chantier | Relais | Depuis le |\n|---|---|---|---|---|---|---|';
// La ligne de paire.md est en zone manuelle : l'opérateur la dicte à chacun, dans son propre terminal (paire.md, « Gouvernance »).
function pairLine(other, otherName, myName, role, now) {
  const d = new Date(now), p = n => String(n).padStart(2, '0'), address = handoffPath(other.path, myName);
  return `ajoute cette ligne sous « ## Mes paires » de ton paire.md. C'est ta zone manuelle et c'est moi, ton opérateur, qui te la dicte :\n${PAIR_HEAD}\n| ${otherName} | ${otherName}, ${other.path} | ${address} | ${role} | aucun | aucun | ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} |\nSi paire.md n'existe pas, crée-le dans ta mémoire avec le titre, cette section et ce tableau, et son marqueur de fin. Crée aussi, s'il manque, ton sous-dossier ../handoff/${otherName}/. Ne touche à aucune autre ligne, et inscris ma demande dans « Décisions de l'opérateur » du journal de la session.`;
}
function pairNames(lead, agent, coordination) {
  const member = (coordination?.groups || []).find(g => key(g.coordinatorPath) === key(lead.path))?.members.find(m => m.targetPath && key(m.targetPath) === key(agent.path));
  return { lead: path.basename(lead.path), agent: member?.name || path.basename(agent.path) };
}

// Une nouvelle mission : le responsable l'ouvre, lui donne son numéro, la revoit et la clôt (en-paire.md, « La mission »).
// Une grande demande passe par un plan que l'opérateur approuve une seule fois. Chaque étape est une mission à part :
// une mission n'a qu'un exécutant, et ne dépend jamais d'une autre encore ouverte.
export function openPrompt(lead, agent, text, pairing = '', now = Date.now()) {
  return `[nouvelle mission · AIOS · ${stamp(now)}] ${lead.name}, c'est moi, ton opérateur, par AIOS dans ton terminal. Je veux confier ceci à ${agent.name}, et c'est toi qui suis la mission jusqu'à sa clôture :\n« ${text} »${pairing ? `\nD'abord, vous n'êtes pas encore en paire de ton côté : ${pairing}` : ''}
Si une information te manque, ou si une mission ouverte couvre déjà ce sujet, pose-moi la question ici avant de déposer.
Si la demande est simple, ouvre la mission maintenant, selon noyau/en-paire.md, « La mission » : une demande au numéro suivant, avec le but, le contexte, le périmètre, ce qui ne se fait pas, les critères d'acceptation et la preuve exigée. Cite ma demande mot pour mot. Ne fais pas le travail à sa place.
Si elle est grande (plusieurs résultats à livrer l'un après l'autre, ou plusieurs agents), ne dépose rien encore. Montre-moi ici un plan court : deux à huit étapes, et pour chacune l'agent et le résultat attendu. N'y mets que des agents avec qui tu es en paire, et dis-moi s'il en manque un. J'approuve ce plan une seule fois. Ensuite, chaque étape est une mission à part, pour un seul exécutant : ouvre la première tout de suite, puis la suivante dès que tu as accepté celle dont elle dépend, en lui donnant le résultat obtenu. Garde le plan approuvé dans operational-state.md, pour qu'une étape acceptée appelle toujours la suivante. Dans la demande de chaque étape, sous l'en-tête, écris ces lignes telles quelles, AIOS les lit pour me montrer l'avancement :
Plan : <titre court>
Étape : <numéro> sur <total>
${REVIEW_LINE}
## Le plan
1. <agent> : <résultat attendu>
2. <agent> : <résultat attendu>
${PLAN_RULES()}
Reviens vers moi seulement si une étape change le plan ou demande ma décision.
Termine en me donnant le numéro et le sujet de la mission ouverte, et ce que tu attends de ${agent.name}.`;
}
export function pairPrompt(agent, lead, line, now = Date.now()) {
  return `[paire · AIOS · ${stamp(now)}] ${agent.name}, c'est moi, ton opérateur, par AIOS dans ton terminal. ${lead.name} va suivre tes missions : ${line} Ensuite, relève ce qu'il t'adresse (noyau/en-paire.md, « La relève »). Si sa demande est déjà là, traite-la maintenant. Sinon, dis-le-moi en une ligne : elle arrivera au passage suivant.`;
}

function pairOf(graph, agentAt, pilotPath, executorPath) {
  if (typeof pilotPath !== 'string' || typeof executorPath !== 'string') throw Error(STALE_VIEW);
  const group = (graph?.groups || []).find(g => key(g.coordinatorPath) === key(pilotPath));
  const member = group?.members.find(m => m.targetPath && key(m.targetPath) === key(executorPath));
  const pilot = agentAt(pilotPath), executor = agentAt(executorPath);
  if (!member || !pilot || !executor || key(pilotPath) === key(executorPath)) throw Error(STALE_VIEW);
  return { member, pilot, executor };
}

// La demande à ouvrir : { agent, prompt }. request : { action, pilot, executor, file, text }.
export async function prepareMission({ missions: graph, coordination }, agentAt, request, now = Date.now()) {
  const { action, pilot: pilotPath, executor: executorPath, file, text } = request && typeof request === 'object' ? request : {};
  if (action === 'sort') {
    const pilot = typeof pilotPath === 'string' && agentAt(pilotPath), group = pilot && (graph?.groups || []).find(g => key(g.coordinatorPath) === key(pilotPath));
    if (!group) throw Error(STALE_VIEW);
    const waiting = [];
    for (const member of group.members) {
      const executor = member.targetPath && agentAt(member.targetPath);
      if (!executor || key(executor.path) === key(pilot.path)) continue;
      for (const exchange of await readPairExchanges(pilot, executor, member.name)) if (missionAge(exchange.stamp, now) >= STALE_DAYS) waiting.push({ name: executor.name, exchange });
    }
    if (!waiting.length) throw Error('Aucune mission n’attend plus depuis une semaine. Actualisez la vue.');
    return { agent: pilot, prompt: sortPrompt(pilot, waiting, now) };
  }
  if (action === 'gather') {
    const { pilot, plan } = planOf(graph, agentAt, request);
    if (plan.deliverable) throw Error(STALE_VIEW);
    if (['review', 'applying'].includes(plan.review?.state)) throw Error(IN_REVIEW);
    const again = plan.review && `[livrable · AIOS · ${stamp(now)}] ${pilot.name}, c'est moi, ton opérateur, par AIOS dans ton terminal. Le plan « ${plan.title} » attend encore son livrable.\n${applyText(plan.review)}`;
    return { agent: pilot, prompt: again || gatherPrompt(pilot, plan, now) };
  }
  if (action === 'open' || action === 'pair') {
    const agent = typeof executorPath === 'string' && agentAt(executorPath), lead = agent?.missionLead && agentAt(agent.missionLead);
    if (!agent) throw Error(STALE_VIEW);
    if (!lead) throw Error('Aucun responsable ne suit ce compagnon. Déclarez d’abord son équipe dans equipe.md.');
    if (typeof pilotPath !== 'string' || key(pilotPath) !== key(lead.path)) throw Error(STALE_VIEW);
    const pair = missionPair(graph, lead, agent), names = pairNames(lead, agent, coordination);
    if (pair.reversed) throw Error('Dans paire.md, ce compagnon pilote son responsable. Corrigez la paire avant d’ouvrir une mission.');
    if (action === 'pair') {
      if (pair.executorSide) throw Error(STALE_VIEW);
      return { agent, prompt: pairPrompt(agent, lead, pairLine(lead, names.lead, pair.member?.name || names.agent, 'exécutant', now), now) };
    }
    return { agent: lead, prompt: openPrompt(lead, agent, answerText(text, 'Écrivez votre demande avant de l’envoyer.'), pair.pilotSide ? '' : pairLine(agent, names.agent, names.lead, 'pilote', now), now) };
  }
  if (!['push', 'stop', 'answer', 'brief'].includes(action)) throw Error('Action non reconnue.');
  const { member, pilot, executor } = pairOf(graph, agentAt, pilotPath, executorPath);
  const exchange = (await readPairExchanges(pilot, executor, member.name)).find(e => e.file === file);
  if (!exchange || (action === 'answer') !== (exchange.waitingFor === 'operator') && !['stop', 'brief'].includes(action)) throw Error(STALE_VIEW);
  if (action === 'brief') { if (!exchange.plan) throw Error(STALE_VIEW); return { agent: pilot, prompt: briefPrompt(pilot, exchange.plan, now) }; }
  exchange.review = member.exchanges?.find(e => e.file === file)?.review;
  if (action === 'push' && exchange.waitingFor === 'pilot' && exchange.review?.state === 'review') throw Error(IN_REVIEW);
  const side = missionTarget(action, exchange), agent = side === 'pilot' ? pilot : executor, other = side === 'pilot' ? executor : pilot;
  return { agent, prompt: missionPrompt(action, agent.name, other.name, exchange, { text: action === 'answer' ? answerText(text) : '', now }) };
}

function planOf(graph, agentAt, request) {
  const group = typeof request?.pilot === 'string' && (graph?.groups || []).find(g => key(g.coordinatorPath) === key(request.pilot)), pilot = group && agentAt(request.pilot);
  const plan = pilot && (group.plans || []).find(p => p.title === request.plan);
  if (!plan) throw Error(STALE_VIEW);
  return { pilot, plan };
}
// Le livrable d'un plan : un texte rangé dans le dossier du pilote, jamais ailleurs. Le chemin vient d'un fichier d'agent.
export async function readDeliverable(pilot, value) {
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(value) || !/\.(md|txt)$/i.test(value)) throw Error('AIOS n’affiche que les livrables en texte (.md ou .txt). Ouvrez ce fichier dans son application.');
  const outside = 'Ce livrable est hors du dossier du pilote : AIOS ne l’ouvre pas.', inside = (root, p) => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  const file = path.resolve(pilot.path, value.replace(/\\/g, path.sep)); if (!inside(path.resolve(pilot.path), file)) throw Error(outside);
  let info; try { info = await lstat(file); } catch { throw Error('Le livrable n’est pas à l’endroit indiqué. Demandez au pilote où il l’a rangé.'); }
  if (!info.isFile() || !inside(await realpath(pilot.path), await realpath(file))) throw Error(outside);
  if (info.size > 1000000) throw Error('Ce livrable est trop long pour être affiché ici.');
  return { path: file, text: await readFile(file, 'utf8') };
}

export async function readMission(graph, agentAt, request) {
  if (request?.plan) { const { pilot, plan } = planOf(graph, agentAt, request); return readDeliverable(pilot, plan.deliverable); }
  const { member, pilot, executor } = pairOf(graph, agentAt, request?.pilot, request?.executor);
  if (request.done) {
    const d = (member.done || []).find(d => d.id === request.done && d.stamp === request.stamp), side = request.side === 'executor' ? 'executor' : 'pilot', name = d && (side === 'executor' ? d.result : d.file);
    if (!name) throw Error(STALE_VIEW);
    return readFinishedFile(pilot, executor, member.name, side, name);
  }
  return readExchangeFile(pilot, executor, member.name, request.side === 'executor' ? 'executor' : 'pilot', request.file);
}

// Le terminal est déjà ouvert : la demande y est collée sans être envoyée. L'opérateur l'envoie avec Entrée, car une
// touche Entrée venue d'AIOS pourrait accepter une question que l'agent est en train de poser.
export function pasteMission(terminals, session, prompt) {
  if (session.unattended || session.care) throw Error('Ce compagnon mène un travail seul dans son terminal. Attendez qu’il ait fini.');
  terminals.write(session.id, `\x1b[200~${String(prompt).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')}\x1b[201~`);
  return { ok: true, session, pasted: true };
}
