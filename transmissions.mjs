// Single entry point for the messages AIOS hands to an agent's CLI (main process only).
// The interactive terminal (opening an agent, create, update, keystrokes) stays outside this module.
import { createDecisionDelivery, decisionsMessage } from './decision-delivery.mjs';
import { prepareDecisionReply as defaultPrepareReply, validateReplyText } from './decision-replies.mjs';
import { prepareHealthRepair as defaultPrepareHealth, preparePilotCare as defaultPrepareCare } from './health-repair.mjs';
import { prepareMistakeProposal as defaultPrepareMistake } from './mistake-proposal.mjs';
import { careArguments } from './pilot-care.mjs';
import { folderNames } from './folder-names.mjs';
import { preparePilotRecos as defaultPrepareRecos, recosArguments, recosBackupFiles, publishRecosReceipt } from './pilot-recos.mjs';
import { previewDecision } from './decision-receipts.mjs';

export const KINDS = Object.freeze(['decision', 'decisions', 'reply', 'health', 'care', 'recos', 'mistake', 'closure']);
export const CLOSURE_PROMPT = 'Clôture cette session selon les consignes de ce compagnon : sauvegarde les informations utiles et l’état du travail dans les fichiers prévus, signale les tâches en suspens et les éventuels échecs de sauvegarde, puis confirme explicitement que la clôture est terminée. N’entreprends aucune nouvelle tâche et attends ma confirmation avant de quitter.';
const QUALITY_TOOLS = ['claude', 'codex']; // voir qualitySettings et qualityArguments (team-meeting.mjs)
const REVISION = /^[a-f0-9]{64}$/;

// Engine contract: { id, start(agent, kind, message, provider), send(sessionId, message), findActive(agent), session(sessionId) }.
// Only the terminal engine exists today; an 'sdk' engine can be registered later without touching callers.
export function createTerminalEngine(terminals) {
  return Object.freeze({
    id: 'terminal',
    start: (agent, kind, message, provider, options) => terminals.start(agent, kind, message, provider, options),
    // Looked up at call time so that wrappers installed on `terminals` (smoke test) still see every write.
    send: (sessionId, message) => terminals.write(sessionId, message),
    findActive: agent => terminals.findRunning(agent.path),
    session: sessionId => { try { return terminals.state(sessionId); } catch { return null; } }
  });
}

export function bracketedPaste(message) {
  return `\x1b[200~${String(message).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()}\x1b[201~\r`;
}
export function singleLine(text) {
  return text.replace(/\s*\n\s*/g, ' ').trim() + '\r';
}

export function createTransmissions({
  engines, chooseEngine = () => 'terminal', checkTools, getPreferredTool = () => null, getAgentTool = () => '', getRoots = () => [], doctor = null, journal = null,
  prepare: { decision = (agent, key, revision) => previewDecision(agent, key, revision, { journal }), reply = (agent, key, revision) => defaultPrepareReply(agent, key, revision, { journal }), health = defaultPrepareHealth, care = defaultPrepareCare, recos = defaultPrepareRecos, mistake = defaultPrepareMistake } = {}
}) {
  const engineFor = (agent, kind) => {
    const id = chooseEngine(agent, kind), engine = engines[id];
    if (!engine) throw Error(`Moteur de transmission indisponible : ${id}.`);
    return engine;
  };
  let opening = false;
  const sending = new Set();
  async function exclusive(busyMessage, work) {
    if (opening) throw Error(busyMessage);
    opening = true;
    try { return await work(); } finally { opening = false; }
  }
  // L'IA de ce compagnon : son choix propre, sinon l'outil par défaut. Un choix indisponible arrête l'ouverture,
  // sans basculer en silence sur une autre IA.
  async function provider(agent, unavailable = 'Choisissez un CLI disponible dans Réglages.') {
    const tools = await checkTools(), usable = id => tools.some(t => t.id === id && t.available && t.supported);
    const own = agent?.path ? getAgentTool(agent) : '';
    if (own && !usable(own)) throw Error(`${tools.find(t => t.id === own)?.name || own} est l’IA choisie pour ce compagnon, mais elle n’est pas disponible sur cet ordinateur. Changez-la dans les réglages du compagnon (⚙).`);
    const chosen = own || getPreferredTool() || tools.find(t => t.available && t.supported)?.id;
    if (!usable(chosen)) throw Error(unavailable);
    if (!agent?.quality || QUALITY_TOOLS.includes(chosen)) return chosen;
    // Le Responsable qualité lit les dossiers de l'équipe : il ne tourne que là où AIOS sait le tenir en lecture.
    const guarded = QUALITY_TOOLS.find(usable);
    if (!guarded) throw Error('Le Responsable qualité a besoin de Claude CLI ou de Codex CLI : AIOS ne sait pas encore limiter ses droits avec une autre IA.');
    return guarded;
  }
  const terminalAdapter = engine => ({
    findRunning: directory => engine.findActive({ path: directory }),
    state: id => engine.session(id) || { running: false },
    start: (agent, kind, message, chosen) => engine.start(agent, kind, message, chosen)
  });
  const decisionDeliveries = new Map();
  const decisionDelivery = engine => {
    if (!decisionDeliveries.has(engine.id)) decisionDeliveries.set(engine.id, createDecisionDelivery({ terminals: terminalAdapter(engine), getProvider: agent => provider(agent, 'Accord enregistré. Choisissez un CLI disponible dans Réglages avant de transmettre.'), preview: decision }));
    return decisionDeliveries.get(engine.id);
  };

  // Opens the CLI with the message (status 'started'), or prepares it beside an existing session (status 'prepared').
  async function deliver({ agent, kind, ref = {} }) {
    if (!agent?.path) throw Error('Agent hors du périmètre parcouru.');
    const engine = engineFor(agent, kind);
    switch (kind) {
      case 'decision':
        return exclusive('Une ouverture de terminal est déjà en cours. Votre accord reste enregistré.', () => decisionDelivery(engine).transmit(agent, ref.key, ref.revision));
      case 'decisions':
        // Tous les accords d'un compagnon dans un seul message, au démarrage d'un terminal neuf.
        return exclusive('Une ouverture de terminal est déjà en cours. Vos accords restent enregistrés.', async () => {
          const items = Array.isArray(ref.items) ? ref.items : [];
          if (!items.length || items.length > 50) throw Error('Aucun accord à transmettre.');
          if (engine.findActive(agent)) throw Error('Un terminal est déjà ouvert pour ce compagnon : arrêtez-le pour transmettre tous les accords d’un coup.');
          const prepared = [];
          for (const item of items) prepared.push(await decisionDelivery(engine).prepare(agent, item?.key, item?.revision));
          const message = decisionsMessage(prepared.map(d => d.receipt));
          const session = await engine.start(agent, 'decision', message, await provider(agent, 'Accords enregistrés. Choisissez un CLI disponible dans Réglages avant de transmettre.'));
          return { message, session, count: prepared.length, status: session.reused ? 'prepared' : 'started' };
        });
      case 'reply':
        return exclusive('Une ouverture de terminal est en cours.', async () => {
          const prepared = await reply(agent, ref.key, ref.revision);
          // Nothing is written: the operator reviews the reply, then sends it with send().
          const session = engine.findActive(agent) || await engine.start(agent, 'session', '', await provider(agent));
          return { ...prepared, session, status: 'prepared' };
        });
      case 'health':
      case 'mistake':
        return exclusive('Une ouverture de terminal est en cours.', async () => {
          if (!REVISION.test(ref.revision || '')) throw Error(kind === 'health' ? 'Prévisualisez le constat avant de continuer.' : 'Prévisualisez l’erreur avant de continuer.');
          const proposal = kind === 'health'
            ? await health([...getRoots()], agent.path, ref.id, ref.revision)
            : await mistake([...getRoots()], agent.path, ref.sourceId, ref.revision);
          let session = engine.findActive(agent);
          if (session) {
            if (kind === 'health' && doctor) await doctor.repairRequested(agent.path, proposal, true);
            return { proposal, session, prepared: true, status: 'prepared' };
          }
          session = await engine.start(agent, kind, proposal.message, await provider(agent));
          const result = { proposal, session, prepared: !!session.reused, status: session.reused ? 'prepared' : 'started' };
          if (kind === 'health') {
            result.careWarning = '';
            try { if (doctor) await doctor.repairRequested(agent.path, proposal, !!session.reused); } catch (e) { result.careWarning = `Journal indisponible : ${e.message}`; }
          }
          return result;
        });
      case 'care':
        // Le soin demandé au nom du pilote : jamais par-dessus un travail en cours, et noté avant l'ouverture.
        return exclusive('Une ouverture de terminal est en cours.', async () => {
          // ref.operator : l'opérateur a cliqué sur « Soigner maintenant », sans délai ni accord de maintenance à attendre.
          if (!ref.operator && !agent.pilotCare?.keys?.length) throw Error('Aucun soin à demander pour ce compagnon. Actualisez la vue.');
          if (engine.findActive(agent)) throw Error('Un terminal est déjà ouvert pour ce compagnon : le soin attendra.');
          if (agent.background) throw Error('Ce compagnon travaille : le soin attendra qu’il soit au repos.');
          const proposal = await care([...getRoots()], agent.path, ref.operator ? null : agent.pilotCare.keys, ref.operator ? '' : agent.pilotCare.pilot, { repair: !!ref.operator || !!agent.pilotCare.repair, secure: (findings, version) => doctor.secureRepair(agent.path, findings, version) }), chosen = await provider(agent);
          const open = async () => ({ proposal, session: await engine.start(agent, 'health', proposal.message, chosen, { args: careArguments(chosen, proposal.files, proposal.referenceDir, await folderNames(agent.path)), unattended: !proposal.waiting, care: true, falseAlarm: proposal.falseAlarm }), status: 'started' });
          if (ref.operator) {
            const result = await open();
            try { await doctor.careByOperator(agent.path, proposal); } catch (e) { result.careWarning = `Journal indisponible : ${e.message}`; }
            return result;
          }
          await doctor.careRequested(agent.path, agent.pilotCare.pilot, proposal);
          try { return await open(); }
          catch (e) { await doctor.careFailed(agent.path, proposal.keys).catch(() => {}); throw e; }
        });
      case 'recos':
        // Les recommandations d'entretien, au nom du pilote : l'agent va au bout, seul, dans un terminal aux droits réduits.
        return exclusive('Une ouverture de terminal est en cours.', async () => {
          if (!agent.pilotRecos?.keys?.length) throw Error('Aucune recommandation à transmettre pour ce compagnon. Actualisez la vue.');
          if (engine.findActive(agent)) throw Error('Un terminal est déjà ouvert pour ce compagnon : ses recommandations attendront.');
          if (agent.background) throw Error('Ce compagnon travaille : ses recommandations attendront qu’il soit au repos.');
          const chosen = await provider(agent);
          if (chosen !== 'claude') throw Error('Seul Claude CLI sait travailler ici sans poser de question : ces recommandations attendent l’opérateur.');
          const proposal = await recos([...getRoots()], agent.path, agent.pilotRecos.keys, agent.pilotRecos.pilot, { journal });
          const { backup } = await doctor.secureRepair(agent.path, (await recosBackupFiles(agent.path)).map(file => ({ file })), '');
          await doctor.recosRequested(agent.path, agent.pilotRecos.pilot, proposal, backup);
          try { await publishRecosReceipt(agent.path, proposal); return { proposal, session: await engine.start(agent, 'recos', proposal.message, chosen, { args: recosArguments(await folderNames(agent.path)), unattended: true, endCode: proposal.endCode }), status: 'started' }; }
          catch (e) { await doctor.recosFailed(agent.path, proposal.keys).catch(() => {}); throw e; }
        });
      case 'closure':
        throw Error('La demande de clôture s’envoie dans une session ouverte.');
      default:
        throw Error('Type de transmission inconnu.');
    }
  }

  // Writes, into a running session, a text built here after the source has been checked again.
  // Never touches the clipboard.
  async function send({ kind, sessionId, agent = null, ref = {} }) {
    if (!['decision', 'reply', 'closure'].includes(kind)) throw Error('Type d’envoi inconnu.');
    if (typeof sessionId !== 'string' || !sessionId) throw Error('Session introuvable.');
    if (kind !== 'closure' && !agent?.path) throw Error('Agent hors du périmètre parcouru.');
    const engine = engineFor(agent, kind);
    if (sending.has(sessionId)) throw Error('Un envoi est déjà en cours pour cette session.');
    sending.add(sessionId);
    try {
      const session = engine.session(sessionId);
      if (!session?.running) throw Error('La session est arrêtée.');
      if (agent && session.directory !== agent.path) throw Error('Cette session appartient à un autre agent.');
      let text, message;
      if (kind === 'decision') {
        message = (await decisionDelivery(engine).prepare(agent, ref.key, ref.revision)).message;
        text = bracketedPaste(message);
      } else if (kind === 'reply') {
        message = validateReplyText(ref.text);
        await reply(agent, ref.key, ref.revision);
        text = singleLine(message);
      } else { message = CLOSURE_PROMPT; text = CLOSURE_PROMPT + '\r'; }
      await engine.send(sessionId, text);
      return { status: 'sent', session, message };
    } finally { sending.delete(sessionId); }
  }

  return { deliver, send, exclusive, provider, get opening() { return opening; } };
}
