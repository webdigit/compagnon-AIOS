// Équivalent de desktop/main.cjs pour l'app Claude installable : les mêmes opérations que les
// gestionnaires IPC d'Electron, appelées directement depuis la page au lieu de passer par ipcMain.
// Les modules d'AIOS (lib, config, transmissions...) sont importés tels quels ; seuls Node et
// Electron sont remplacés (voir src/shims et build.mjs).
import path from 'node:path';
import { readMemoryFile } from '../../directory-entries.mjs';
import { discover, parse, parseVersion } from '../../lib.mjs';
import { loadConfig, saveConfig, saveTheme, saveLanguage, savePreferredTool, saveAgentDisplayName, applyAgentDisplayNames, savePilotRound, applyPilotRounds, saveTeamMeeting, saveAgentTool, agentTool, applyAgentTools } from '../../config.mjs';
import { meetingLaunch, readMeeting } from '../../team-meeting.mjs';
import { createToolDetector, cliDefinitions, runCli } from '../../cli-tools.mjs';
import { createAgentModels } from '../../agent-model.mjs';
import { TerminalSessions } from '../../pty-sessions.mjs';
import { UPDATE_PROMPT } from '../../update.mjs';
import { creationDestination, creationPrompt, installCompanion } from '../../companion-create.mjs';
import { applyDepartments, departmentNames, saveDepartmentName } from '../../departments.mjs';
import { withSchedules, loadScheduleSources, scheduleLocations } from '../../schedules.mjs';
import { createReleaseChecker, updateStatus } from '../../releases.mjs';
import { createAgentTasks, readSourceText, whenFromRule } from '../../agent-tasks.mjs';
import { createDoctorCare } from '../../doctor-care.mjs';
import { attachPilotCare, settleFalseAlarms } from '../../pilot-care.mjs';
import { attachPilotRecos, recosBackupFiles } from '../../pilot-recos.mjs';
import { createQueueIntegration, queueArguments } from '../../queue-integration.mjs';
import { CHOICES_FILE, parseChoices, undoChoicePrompt } from '../../everyday-choices.mjs';
import { createPlanReview } from '../../plan-review.mjs';
import { createMissionNews } from '../../mission-news.mjs';
import { createPairRelay, relayArguments, relayFolders } from '../../pair-relay.mjs';
import { previewDecision, acceptDecision } from '../../decision-receipts.mjs';
import { createAgreementJournal, confirmPilotAgreements } from '../../agreement-journal.mjs';
import { setPilotMaintenance } from '../../pilot-maintenance.mjs';
import { decisionMessage } from '../../decision-delivery.mjs';
import { createTransmissions, createTerminalEngine, bracketedPaste } from '../../transmissions.mjs';
import { prepareHealthRepair } from '../../health-repair.mjs';
import { prepareMistakeProposal } from '../../mistake-proposal.mjs';
import { parseDelegations, delegationPrompt } from '../../delegations.mjs';
import { competencyPrompt, competencyArguments } from '../../competency-change.mjs';
import { folderNames } from '../../folder-names.mjs';
import { teamChannelPrompt, memberChannelPrompt } from '../../team-channel.mjs';
import { prepareTeamMember } from '../../team-member.mjs';
import { pilotRoundPrompt } from '../../pilot-round.mjs';
import { pendingMemberUpdates, memberUpdatePrompt, teamMembersOf } from '../../member-updates.mjs';
import { prepareMission, readMission, attachMissionLeads, pasteMission } from '../../mission-actions.mjs';
import { instructionsText } from '../../instructions.mjs';
import { createAgentDeletion } from '../../agent-delete.mjs';
import { moveToTrash } from './trash.js';
import { host } from './host.js';
import { curlFetch, downloadTemplate } from './network.js';
import { posixCommand, posixRunCli, posixToolDetector, shell, terminalEnv } from './posix.js';
import { installCommand, installDisplay } from '../../cli-install.mjs';
import { codexThreadCwds } from './codex-threads.js';

export function userDataDirectory() {
  const { platform, env, homedir } = host;
  if (platform === 'win32') return path.join(env.APPDATA || path.join(homedir, 'AppData', 'Roaming'), 'Compagnon-AIOS');
  if (platform === 'darwin') return path.join(homedir, 'Library', 'Application Support', 'Compagnon-AIOS');
  return path.join(env.XDG_CONFIG_HOME || path.join(homedir, '.config'), 'Compagnon-AIOS');
}

export async function createBackend({ copyText }) {
  const win = host.platform === 'win32';
  const base = userDataDirectory();
  // Même emplacement que l'exe Electron installé : les deux habillages partagent réglages et dossier de soins.
  const configFile = path.join(base, 'config.local.json');
  const doctor = createDoctorCare(path.join(base, 'doctor-state.json'), curlFetch);
  const journal = createAgreementJournal(path.join(base, 'accords-aios.json'));
  const detectTools = win ? createToolDetector(host.env) : posixToolDetector();
  // Un CLI pris en charge mais absent porte la commande de son installeur officiel (bouton « Installer »).
  const checkTools = async force => (await detectTools(force)).map(t => t.supported && !t.detected && installDisplay(t.id, host.platform) ? { ...t, install: installDisplay(t.id, host.platform) } : t);
  const checkRelease = createReleaseChecker(curlFetch);
  const listeners = new Set();
  const agentModels = createAgentModels({ runCli: win ? (id, args) => runCli(id, args, host.env) : posixRunCli });
  const terminals = new TerminalSessions(message => listeners.forEach(fn => { try { fn(message); } catch (e) { console.error(e); } }), win ? null : posixCommand, agentModels);
  let { roots, theme, language, preferredTool, agentDisplayNames, pilotRounds, teamMeetings, agentTools } = await loadConfig(configFile, [path.join(host.homedir, 'Claude'), path.join(host.homedir, 'Codex')]);
  let saving = false, creatingCompanion = false, pending = null, knownAgents = new Map(), knownCoordination = null, knownMissions = null;
  const result = async work => { try { return { ok: true, ...(await work()) }; } catch (e) { return { ok: false, error: e.message }; } };
  const serial = async work => {
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try { return await result(work); } finally { saving = false; }
  };
  const agentFor = directory => {
    if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Agent hors du périmètre parcouru.');
    const agent = knownAgents.get(path.resolve(directory).toLowerCase());
    if (!agent) throw Error('Agent hors du périmètre parcouru.');
    return agent;
  };
  const deletion = createAgentDeletion({ trash: moveToTrash, findRunning: directory => terminals.findRunning(directory) });
  const transmissions = createTransmissions({ engines: { terminal: createTerminalEngine(terminals) }, checkTools, getPreferredTool: () => preferredTool, getAgentTool: agent => agentTool(agentTools, agent.path), getRoots: () => roots, doctor, journal });
  const schedules = () => loadScheduleSources(scheduleLocations(host.env, host.homedir), { openThreads: codexThreadCwds });

  const tasks = createAgentTasks({ file: path.join(base, 'taches-aios.json'), terminals, opening: () => transmissions.opening, launch: (agent, prompt) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => terminals.start(agent, 'task', prompt, await transmissions.provider(agent))) });
  // Les échanges entre paires (pair-relay.mjs) : l'agent attendu est réveillé dans son terminal.
  const relay = createPairRelay({ file: path.join(base, 'paires-aios.json'), terminals, opening: () => transmissions.opening, launch: (agent, prompt, { works, endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    const chosen = await transmissions.provider(agent);
    return terminals.start(agent, 'pair', prompt, chosen, { args: relayArguments(chosen, await relayFolders(agent, works)), endCode });
  }) });
  const taskChange = work => result(work).finally(() => { pending = null; });

  const proposal = (kind, prepare, refName, previewFirst) => async (action, directory, reference, revision) => {
    if (!['preview', 'start', 'copy'].includes(action)) return { ok: false, error: 'Action inconnue.' };
    return result(async () => {
      const agent = agentFor(directory);
      if (action === 'start') return transmissions.deliver({ agent, kind, ref: { [refName]: reference, revision } });
      if (action === 'copy' && !/^[a-f0-9]{64}$/.test(revision || '')) throw Error(previewFirst);
      const prepared = await prepare([...roots], agent.path, reference, action === 'preview' ? undefined : revision);
      if (action === 'preview') return { proposal: prepared };
      // Bouton « Copier » explicite : seul chemin qui écrit dans le presse-papiers.
      await copyText(prepared.message);
      return {};
    });
  };
  const mistake = proposal('mistake', prepareMistakeProposal, 'sourceId', 'Prévisualisez l’erreur avant de continuer.');
  // La réunion d'équipe (gabarit 0.53.0) : même logique que desktop/main.cjs.
  const qualityDir = path.join(base, 'responsable-qualite');
  const meetingKey = p => path.resolve(p).toLowerCase();
  const teamOf = pilot => ((knownCoordination?.groups || []).find(g => meetingKey(g.coordinatorPath) === meetingKey(pilot.path))?.members || []).filter(m => m.status === 'resolved' && m.targetPath).map(m => knownAgents.get(meetingKey(m.targetPath))).filter(Boolean);
  async function teamMeeting(directory, step) {
    if (transmissions.opening) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    try {
      return await transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
        const pilot = typeof directory === 'string' && knownAgents.get(meetingKey(directory));
        if (!pilot) throw Error('Cet agent ne fait plus partie des répertoires parcourus. Actualisez la vue.');
        const plan = await meetingLaunch({ step, pilot, settings: teamMeetings[meetingKey(pilot.path)], qualityDir, members: teamOf(pilot), running: dir => terminals.findRunning(dir) });
        if (plan.patch) teamMeetings = await saveTeamMeeting(configFile, pilot.path, plan.patch, roots);
        pending = null;
        if (plan.abandon) return { ok: true, abandoned: true };
        // La session de réunion est encore ouverte : la suite y est écrite, comme une réponse.
        if (plan.send) { terminals.write(plan.send.id, bracketedPaste(plan.prompt)); return { ok: true, session: plan.send, sent: true }; }
        return { ok: true, session: await terminals.start(plan.target, plan.mode, plan.prompt, await transmissions.provider(plan.target)) };
      });
    } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'Le dossier ou le terminal n’est plus accessible.' : e.message }; }
  }
  // La relecture d'un plan (plan-review.mjs) et la pastille du menu Missions (mission-news.mjs).
  // La file `_a-integrer/` des agents au repos (queue-integration.mjs), sur un seul ordinateur par équipe.
  const queue = createQueueIntegration({ file: path.join(base, 'file-aios.json'), terminals, opening: () => transmissions.opening, usable: agent => transmissions.provider(agent).then(chosen => chosen === 'claude', () => false), launch: (agent, prompt, { endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    await doctor.secureRepair(agent.path, (await recosBackupFiles(agent.path)).map(file => ({ file })), '');
    return terminals.start(agent, 'queue', prompt, 'claude', { args: queueArguments(await folderNames(agent.path)), unattended: true, endCode });
  }) });
  const news = createMissionNews({ file: path.join(base, 'missions-vues.json') });
  const reviews = createPlanReview({ file: path.join(base, 'relectures-aios.json'), qualityDir, terminals, opening: () => transmissions.opening, launch: (agent, mode, prompt, { works, endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    const chosen = await transmissions.provider(agent);
    return terminals.start(agent, mode, prompt, chosen, { args: works.length ? relayArguments(chosen, await relayFolders(agent, works)) : [], endCode });
  }) });
  const health = proposal('health', prepareHealthRepair, 'id', 'Prévisualisez le constat avant de continuer.');

  async function openClaude(directory, mode = 'session', createdVersion = '') {
    if (transmissions.opening) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    let updateRecorded = false;
    try {
      return await transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
        if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Dossier invalide.');
        if (!['session', 'update', 'create', 'delegation', 'team-channel', 'member-channel', 'pilot-round', 'pilot-update', 'mission', 'competency', 'team-member', 'choice-undo'].includes(mode)) throw Error('Action non reconnue.');
        const agent = knownAgents.get(path.resolve(directory).toLowerCase());
        if (!agent) throw Error('Cet agent ne fait plus partie des répertoires parcourus. Actualisez la vue.');
        let delegationText = '';
        if (mode === 'delegation') {
          if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon. Arrêtez-le pour envoyer cette demande.');
          delegationText = delegationPrompt(parseDelegations(await readMemoryFile(agent.path, 'capabilities.md')), createdVersion);
        }
        if (mode === 'competency') {
          // Une compétence ajoutée, changée ou retirée depuis la Carte : la liste est relue, puis la phrase part à l'agent.
          delegationText = competencyPrompt(parse({ 'capabilities.md': await readMemoryFile(agent.path, 'capabilities.md') }).competencies, createdVersion);
          const open = terminals.findRunning(agent.path); if (open) return pasteMission(terminals, open, delegationText);
        }
        if (mode === 'choice-undo') {
          // Un choix courant que l'opérateur annule (everyday-choices.mjs) : l'agent revient en arrière lui-même.
          delegationText = undoChoicePrompt(parseChoices(await readMemoryFile(agent.path, CHOICES_FILE)), createdVersion);
          const open = terminals.findRunning(agent.path); if (open) return pasteMission(terminals, open, delegationText);
        }
        if (mode === 'pilot-round') {
          if (!agent.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
          if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon : la tournée attendra.');
          pilotRounds = await savePilotRound(configFile, agent.path, { last: new Date().toISOString() }, roots);
          delegationText = pilotRoundPrompt(agent);
        }
        if (mode === 'pilot-update') {
          // La mission U d'un membre, menée sur le poste (gabarit 0.55.0) : AIOS relit les fichiers d'échange avant d'ouvrir.
          if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon : la mise à jour attendra.');
          const pilot = typeof createdVersion?.pilot === 'string' && knownAgents.get(path.resolve(createdVersion.pilot).toLowerCase());
          if (!pilot?.team) throw Error('Ce pilote ne fait plus partie des répertoires parcourus. Actualisez la vue.');
          const key = p => path.resolve(p).toLowerCase();
          const waiting = (await pendingMemberUpdates(pilot, teamMembersOf(pilot, knownCoordination, p => knownAgents.get(key(p))))).find(u => key(u.member) === key(agent.path));
          if (!waiting) throw Error('Aucune mission de mise à jour n’attend ce compagnon. Actualisez la vue.');
          delegationText = memberUpdatePrompt(pilot, waiting);
        }
        if (mode === 'mission') {
          // Une demande depuis la vue Missions : les fichiers de la paire sont relus, et l'agent visé est celui qui doit agir.
          const request = await prepareMission({ missions: knownMissions, coordination: knownCoordination }, p => knownAgents.get(path.resolve(p).toLowerCase()), createdVersion);
          if (path.resolve(request.agent.path).toLowerCase() !== path.resolve(agent.path).toLowerCase()) throw Error('Cette mission ou cette paire a changé. Actualisez la vue.');
          const open = terminals.findRunning(agent.path); if (open) return pasteMission(terminals, open, request.prompt);
          delegationText = request.prompt;
        }
        if (mode === 'team-member') {
          // Ajouter à l'équipe d'un pilote, ou en retirer : chacun reçoit sa part dans son propre terminal.
          delegationText = await prepareTeamMember({ coordination: knownCoordination, missions: knownMissions }, p => knownAgents.get(path.resolve(p).toLowerCase()), agent, createdVersion, p => readMemoryFile(p, 'equipe.md'));
          const open = terminals.findRunning(agent.path); if (open) return pasteMission(terminals, open, delegationText);
        }
        if (mode === 'member-channel') {
          if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon. Arrêtez-le pour envoyer cette demande.');
          const key = p => path.resolve(p).toLowerCase();
          const group = (knownCoordination?.groups || []).find(g => typeof createdVersion?.coordinator === 'string' && key(g.coordinatorPath) === key(createdVersion.coordinator));
          const member = group?.members.find(m => m.status === 'resolved' && m.targetPath && key(m.targetPath) === key(agent.path));
          const coordinator = group && knownAgents.get(key(group.coordinatorPath));
          if (!member || !coordinator) throw Error('Ce compagnon ne figure pas dans l’équipe de ce coordinateur (equipe.md). Actualisez la vue.');
          delegationText = memberChannelPrompt(coordinator, member.name);
        }
        if (mode === 'team-channel') {
          if (!agent.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
          if (terminals.findRunning(agent.path)) throw Error('Un terminal est déjà ouvert pour ce compagnon. Arrêtez-le pour envoyer cette demande.');
          delegationText = teamChannelPrompt(await readMemoryFile(agent.path, 'equipe.md'), agent, (knownCoordination?.groups || []).find(g => path.resolve(g.coordinatorPath).toLowerCase() === path.resolve(agent.path).toLowerCase()), createdVersion?.members);
        }
        if (mode === 'update') {
          const installed = parseVersion(await readMemoryFile(agent.path, 'VERSION.md'));
          const release = await checkRelease();
          if (updateStatus(installed, release) !== 'available') throw Error('Aucune version plus récente confirmée pour cet agent. Actualisez la vue.');
          if (!terminals.findRunning(agent.path)) updateRecorded = await doctor.beginUpdate({ ...agent, version: installed }, release.version);
        }
        const chosen = await transmissions.provider(agent);
        const prompt = mode === 'update' ? UPDATE_PROMPT : mode === 'create' ? creationPrompt(createdVersion) : ['delegation', 'team-channel', 'member-channel', 'pilot-round', 'pilot-update', 'mission', 'competency', 'team-member', 'choice-undo'].includes(mode) ? delegationText : '';
        return { ok: true, session: await terminals.start(agent, mode, prompt, chosen, mode === 'competency' ? { args: competencyArguments(chosen, await folderNames(agent.path)) } : {}) };
      });
    } catch (e) {
      if (updateRecorded) await doctor.launchFailed(directory).catch(() => {});
      return { ok: false, error: e.code === 'ENOENT' ? 'Le dossier ou le terminal n’est plus accessible.' : e.message };
    }
  }

  function snapshot(forceRelease = false) {
    if (!pending) {
      const scannedRoots = roots;
      const scan = Promise.all([discover([...roots], { journal }), checkRelease(forceRelease === true), checkTools(forceRelease === true)]).then(async ([data, release, tools]) => {
        applyAgentDisplayNames(data, agentDisplayNames); applyPilotRounds(data, pilotRounds); applyAgentTools(data, agentTools);
        await Promise.all(data.agents.filter(a => a.team).map(async a => { try { a.meeting = await readMeeting(a, qualityDir, teamMeetings[meetingKey(a.path)]); } catch (e) { a.meeting = { stage: 'idle', error: e.message }; } }));
        const scanned = new Map(data.agents.map(a => [meetingKey(a.path), a]));
        await Promise.all(data.agents.filter(a => a.team).map(async a => { try { a.memberUpdates = await pendingMemberUpdates(a, teamMembersOf(a, data.coordination, p => scanned.get(meetingKey(p)))); } catch { a.memberUpdates = []; } }));
        data.release = release;
        data.tools = tools; data.preferredTool = preferredTool || tools.find(t => t.available && t.supported)?.id || null;
        data.agents.forEach(agent => { agent.updateStatus = updateStatus(agent.version, release); });
        await settleFalseAlarms(terminals, doctor).catch(() => {});
        try { data.doctor = await doctor.observe(data); } catch (e) { data.doctor = []; data.doctorError = `Dossier de soins indisponible : ${e.message}`; }
        attachPilotCare(data); attachPilotRecos(data);
        await withSchedules(data, schedules); await tasks.attach(data); await reviews.attach(data).catch(() => {}); await relay.attach(data); await queue.attach(data); await news.attach(data);
        applyDepartments(data, namedDepartments); attachMissionLeads(data);
        if (roots === scannedRoots) { knownAgents = new Map(data.agents.map(a => [path.resolve(a.path).toLowerCase(), a])); knownCoordination = data.coordination; knownMissions = data.missions; }
        return data;
      });
      pending = scan;
      scan.finally(() => { if (pending === scan) pending = null; }).catch(() => {});
    }
    return pending;
  }

  let namedDepartments = departmentNames((await loadConfig(configFile, roots)).departmentNames);
  const api = {
    initialTheme: theme,
    initialLanguage: language,
    saveLanguage: next => serial(async () => { language = await saveLanguage(configFile, next, roots); return { language }; }),
    saveTheme: next => serial(async () => { theme = await saveTheme(configFile, next, roots); return { theme }; }),
    saveTool: tool => serial(async () => {
      if (!(await checkTools(true)).some(t => t.id === tool && t.available && t.supported)) throw Error('Ce CLI n’est pas disponible sur ce poste.');
      preferredTool = await savePreferredTool(configFile, tool, roots); return { preferredTool };
    }),
    saveAgentTool: (directory, tool) => serial(async () => {
      const agent = agentFor(directory);
      if (tool !== '' && !(await checkTools(true)).some(t => t.id === tool && t.available && t.supported)) throw Error('Ce CLI n’est pas disponible sur ce poste.');
      agentTools = await saveAgentTool(configFile, agent.path, tool, roots);
      applyAgentTools({ agents: [agent] }, agentTools); pending = null;
      return { tool: agent.tool };
    }),
    // Le modèle de chaque agent, écrit dans son modele.md (agent-model.mjs).
    agentModelChoices: provider => result(() => agentModels.choices(provider)),
    saveAgentModel: (directories, provider, model) => serial(() => agentModels.save((Array.isArray(directories) ? directories : []).map(agentFor), provider, model).finally(() => { pending = null; })),
    snapshot,
    installTool: tool => result(async () => {
      const found = (await checkTools(true)).find(t => t.id === tool);
      if (!found?.install) throw Error(found?.detected ? `${found.name} est déjà installé. Cliquez sur Actualiser.` : 'Pas d’installation proposée pour ce CLI.');
      const command = installCommand(tool, { platform: host.platform, env: win ? host.env : terminalEnv(), shell: shell(), cwd: host.homedir });
      return { session: await terminals.startInstall(tool, command, host.homedir) };
    }),
    saveRoots: nextRoots => serial(async () => { roots = await saveConfig(configFile, nextRoots); knownAgents.clear(); pending = null; return { roots }; }),
    renameAgent: (directory, name) => serial(async () => {
      if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Dossier de compagnon invalide.');
      const agent = knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent) throw Error('Ce compagnon n’est plus dans le périmètre parcouru. Actualisez.');
      agentDisplayNames = await saveAgentDisplayName(configFile, agent.path, name, roots);
      applyAgentDisplayNames({ agents: [agent] }, agentDisplayNames); pending = null;
      return { name: agent.name, folderName: agent.folderName };
    }),
    renameDepartment: (root, name) => serial(async () => { namedDepartments = await saveDepartmentName(configFile, root, name, roots); pending = null; return {}; }),
    // Suppression d'un compagnon : code à recopier, puis corbeille du système (voir agent-delete.mjs).
    prepareAgentDeletion: directory => result(async () => deletion.prepare(agentFor(directory), [...roots], [...knownAgents.values()])),
    deleteAgent: (directory, token, folder, code) => serial(async () => {
      const agent = agentFor(directory), done = await deletion.confirm(agent, [...roots], token, folder, code);
      knownAgents.delete(path.resolve(agent.path).toLowerCase()); await tasks.removeAgent(agent.path).catch(() => {}); await relay.removeAgent(agent.path).catch(() => {}); await queue.removeAgent(agent.path).catch(() => {}); pending = null; return done;
    }),
    openClaude: directory => openClaude(directory),
    startNewCompanion: (directory, creation) => openClaude(directory, 'create', creation),
    updateCompanion: directory => openClaude(directory, 'update'),
    changeDelegation: (directory, change) => openClaude(directory, 'delegation', change),
    changeCompetency: (directory, change) => openClaude(directory, 'competency', change),
    openTeamChannel: (directory, members) => openClaude(directory, 'team-channel', { members }),
    moveTeamMember: (directory, request) => openClaude(directory, 'team-member', request),
    startPilotRound: directory => openClaude(directory, 'pilot-round'),
    startMemberUpdate: (directory, pilot) => openClaude(directory, 'pilot-update', { pilot }),
    askMission: (directory, request) => openClaude(directory, 'mission', request),
    readMission: request => result(() => readMission(knownMissions, p => knownAgents.get(path.resolve(p).toLowerCase()), request)),
    startPilotCare: directory => result(() => transmissions.deliver({ agent: agentFor(directory), kind: 'care' })),
    startCareNow: directory => result(() => transmissions.deliver({ agent: agentFor(directory), kind: 'care', ref: { operator: true } })),
    startPilotRecos: directory => result(() => transmissions.deliver({ agent: agentFor(directory), kind: 'recos' })),
    savePilotRound: (directory, patch) => result(async () => {
      const agent = typeof directory === 'string' && knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent?.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
      const clean = {}; if (typeof patch?.enabled === 'boolean') clean.enabled = patch.enabled; if (patch && 'hours' in patch) clean.hours = Number(patch.hours); if (typeof patch?.care === 'boolean') clean.care = patch.care; if (typeof patch?.repair === 'boolean') clean.repair = patch.repair; if (typeof patch?.recos === 'boolean') clean.recos = patch.recos;
      pilotRounds = await savePilotRound(configFile, agent.path, clean, roots); pending = null;
    }),
    // Les tâches planifiées d'AIOS (agent-tasks.mjs).
    saveTask: (directory, task) => taskChange(() => tasks.save(agentFor(directory), task)),
    enableTask: (directory, id, enabled) => taskChange(() => tasks.setEnabled(agentFor(directory), id, enabled)),
    confirmTaskSource: (directory, id) => taskChange(() => tasks.confirmSource(agentFor(directory), id)),
    removeTask: (directory, id) => taskChange(() => tasks.remove(agentFor(directory), id)),
    runTask: (directory, id) => taskChange(() => tasks.runNow(agentFor(directory), id)),
    startDueTask: () => result(async () => ({ started: await tasks.tick(knownAgents.values()) })),
    // Les échanges entre paires (pair-relay.mjs).
    setPairRelay: (pilot, executor, on) => taskChange(() => relay.setEnabled(agentFor(pilot).path, agentFor(executor).path, on === true)),
    retryPairRelay: (pilot, executor) => taskChange(() => relay.retry(agentFor(pilot).path, agentFor(executor).path)),
    releaseAgent: (directory, id) => taskChange(() => relay.release(agentFor(directory).path, id)),
    startDuePair: () => result(async () => ({ started: await relay.tick() })),
    // La file à intégrer (queue-integration.mjs) et les choix courants (everyday-choices.mjs).
    setQueueHost: (directory, on) => taskChange(() => { const agent = agentFor(directory); if (!agent.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.'); return queue.setEnabled(agent, on === true); }),
    retryQueue: directory => taskChange(() => queue.retry(agentFor(directory).path)),
    startDueQueue: () => result(async () => ({ started: await queue.tick() })),
    undoChoice: (directory, change) => openClaude(directory, 'choice-undo', change),
    startDueReview: () => result(async () => ({ started: await reviews.tick() })),
    openedMission: key => taskChange(() => news.open(key)),
    readTaskSource: (directory, source) => result(async () => {
      const found = (agentFor(directory).schedules || []).find(s => s.host === source?.host && s.id === source?.id); if (!found) throw Error('La tâche à reprendre n’est plus lisible. Actualisez la vue.');
      return { name: found.name, when: whenFromRule(found.rule), text: await readSourceText(found, scheduleLocations(host.env, host.homedir)) };
    }),
    teamMeeting: (directory, step) => teamMeeting(directory, step),
    saveTeamMeeting: (directory, patch) => result(async () => {
      const agent = typeof directory === 'string' && knownAgents.get(meetingKey(directory));
      if (!agent?.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
      const clean = {}; if (typeof patch?.enabled === 'boolean') clean.enabled = patch.enabled; if (patch && 'days' in patch) clean.days = Number(patch.days);
      teamMeetings = await saveTeamMeeting(configFile, agent.path, clean, roots); pending = null;
    }),
    openMemberChannel: (directory, coordinator) => openClaude(directory, 'member-channel', { coordinator }),
    // Copie explicite (bouton) : seul chemin, avec les autres « Copier », qui écrit dans le presse-papiers.
    copyInstructions: (directory, kind) => result(async () => {
      const agent = agentFor(directory), text = await instructionsText(agent.path, kind, agent.name);
      await copyText(text); return { length: text.length };
    }),
    createCompanion: async (selectedRoot, folderName, displayName) => {
      if (creatingCompanion) return { ok: false, error: 'Une création est déjà en cours.' };
      creatingCompanion = true;
      try {
        return await result(async () => {
          const shown = typeof displayName === 'string' ? displayName.trim() : '';
          if (shown.length > 80 || /[\u0000-\u001f\u007f-\u009f]/u.test(shown)) throw Error('Le nom doit tenir sur une ligne de 80 caractères maximum.');
          const { destination, name } = creationDestination(roots, selectedRoot, folderName);
          const release = await checkRelease(true);
          if (!release?.version) throw Error(release?.error || 'La version publiée du gabarit n’est pas confirmée.');
          const version = await downloadTemplate(release.version, source => installCompanion(source, destination));
          if (shown) agentDisplayNames = await saveAgentDisplayName(configFile, destination, shown, roots);
          pending = null; knownAgents.clear();
          return { path: destination, version, name, prompt: creationPrompt(version) };
        });
      } finally { creatingCompanion = false; }
    },
    setPilotMaintenance: (pilot, members, status, kind) => result(async () => { pending = null; return setPilotMaintenance({ coordination: knownCoordination, agents: [...knownAgents.values()] }, agentFor(pilot).path, (members || []).map(d => agentFor(d).path), status, kind, { journal }).finally(() => { pending = null; }); }),
    confirmAgreements: shown => result(() => confirmPilotAgreements({ coordination: knownCoordination, agents: [...knownAgents.values()] }, journal, shown).finally(() => { pending = null; })),
    previewDecision: (directory, key, revision) => result(async () => ({ decision: await previewDecision(agentFor(directory).path, key, revision, { journal }) })),
    acceptDecision: (directory, key, revision) => result(async () => ({ decision: await acceptDecision(agentFor(directory).path, key, revision, { journal }) })),
    previewDecisionTransmission: (directory, key, revision) => result(async () => {
      const agent = agentFor(directory), decision = await previewDecision(agent.path, key, revision, { journal });
      return { decision: { ...decision, message: decisionMessage(decision.existing, decision), terminalSession: terminals.findRunning(agent.path) } };
    }),
    transmitDecisions: (directory, items) => result(async () => ({ delivery: await transmissions.deliver({ agent: agentFor(directory), kind: 'decisions', ref: { items } }) })),
    transmitDecision: (directory, key, revision) => result(async () => ({ delivery: await transmissions.deliver({ agent: agentFor(directory), kind: 'decision', ref: { key, revision } }) })),
    prepareDecisionReply: (directory, key, revision) => result(async () => ({ reply: await transmissions.deliver({ agent: agentFor(directory), kind: 'reply', ref: { key, revision } }) })),
    sendTransmission: (kind, sessionId, directory, ref) => result(async () => {
      const agent = kind === 'closure' ? null : agentFor(directory);
      const sent = await transmissions.send({ kind, sessionId, agent, ref: ref && typeof ref === 'object' ? ref : {} });
      return { status: sent.status, message: sent.message };
    }),
    previewHealthRepair: (directory, id) => health('preview', directory, id),
    startHealthRepair: (directory, id, revision) => health('start', directory, id, revision),
    copyHealthRepair: (directory, id, revision) => health('copy', directory, id, revision),
    recordDoctorAgreement: (directory, text) => result(async () => { await doctor.noteAgreement(agentFor(directory).path, text); return {}; }),
    previewMistakeProposal: (directory, sourceId) => mistake('preview', directory, sourceId),
    startMistakeProposal: (directory, sourceId, revision) => mistake('start', directory, sourceId, revision),
    copyMistakeProposal: (directory, sourceId, revision) => mistake('copy', directory, sourceId, revision),
    terminalState: async id => terminals.state(id),
    terminalInput: async (id, data) => terminals.write(id, data),
    terminalResize: async (id, cols, rows) => terminals.resize(id, cols, rows),
    terminalStop: async id => terminals.stop(id),
    onTerminalEvent: callback => { listeners.add(callback); return () => listeners.delete(callback); }
  };
  return { api, terminals, checkRelease, cliDefinitions };
}
