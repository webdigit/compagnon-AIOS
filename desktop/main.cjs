const { app, BrowserWindow, ipcMain, dialog, nativeTheme, clipboard, shell } = require('electron');
const path = require('node:path');
const os = require('node:os');
const { mkdir, writeFile, mkdtemp, readFile } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const base = path.join(__dirname, '..');
const page = pathToFileURL(path.join(base, 'public', 'index.html')).href;
let pending;
let window;
const smoke = process.argv.includes('--smoke-test');
if (smoke) app.setPath('userData', path.join(os.tmpdir(), 'compagnon-aios-smoke'));

async function createWindow() {
  const { discover, parse, parseVersion } = await import('../lib.mjs');
  const { loadConfig, saveConfig, saveTheme, saveLanguage, savePreferredTool, saveAgentDisplayName, applyAgentDisplayNames, savePilotRound, applyPilotRounds, saveTeamMeeting, saveAgentTool, agentTool, applyAgentTools } = await import('../config.mjs');
  const { meetingLaunch, readMeeting } = await import('../team-meeting.mjs');
  const { createToolDetector, runCli } = await import('../cli-tools.mjs');
  const { createAgentModels } = await import('../agent-model.mjs');
  const agentModels = createAgentModels({ runCli: smoke ? async () => '' : runCli });
  const checkTools = smoke ? async () => [{ id: 'claude', name: 'Claude CLI', supported: true, available: true, detected: true, version: 'Test' }, { id: 'codex', name: 'Codex CLI', supported: true, available: true, detected: true, version: 'Test' }] : createToolDetector();
  const { TerminalSessions } = await import('../pty-sessions.mjs');
  const { UPDATE_PROMPT } = await import('../update.mjs');
  const { parseDelegations, delegationPrompt } = await import('../delegations.mjs');
  const { competencyPrompt, competencyArguments } = await import('../competency-change.mjs');
  const { folderNames } = await import('../folder-names.mjs');
  const { teamChannelPrompt, memberChannelPrompt } = await import('../team-channel.mjs');
  const { prepareTeamMember } = await import('../team-member.mjs');
  const { pilotRoundPrompt } = await import('../pilot-round.mjs');
  const { pendingMemberUpdates, memberUpdatePrompt, teamMembersOf } = await import('../member-updates.mjs');
  const { prepareMission, readMission, attachMissionLeads, pasteMission } = await import('../mission-actions.mjs');
  const { creationDestination, creationPrompt, installCompanion, installPublishedCompanion } = await import('../companion-create.mjs');
  const { withSchedules, scheduleLocations } = await import('../schedules.mjs');
  const { createAgentTasks, readSourceText, whenFromRule } = await import('../agent-tasks.mjs');
  const { applyDepartments, departmentNames, saveDepartmentName } = await import('../departments.mjs');
  const { createReleaseChecker, updateStatus } = await import('../releases.mjs');
  const checkRelease = smoke ? async () => ({ version: '0.41.0', checkedAt: new Date().toISOString(), error: null }) : createReleaseChecker();
  // Packaged builds keep machine-specific configuration outside the application.
  const configFile = smoke ? path.join(app.getPath('userData'), `config-test-${process.pid}-${Date.now()}.json`) : app.isPackaged ? path.join(app.getPath('userData'), 'config.local.json') : path.join(base, 'config.local.json');
  const smokeDirectory = smoke ? await mkdtemp(path.join(os.tmpdir(), 'aios-directory-picker-')) : null;
  const { createDoctorCare } = await import('../doctor-care.mjs');
  const { attachPilotCare, settleFalseAlarms } = await import('../pilot-care.mjs');
  const { attachPilotRecos, recosBackupFiles } = await import('../pilot-recos.mjs');
  const { createQueueIntegration, queueArguments } = await import('../queue-integration.mjs');
  const { CHOICES_FILE, parseChoices, undoChoicePrompt } = await import('../everyday-choices.mjs');
  const { createPlanReview } = await import('../plan-review.mjs');
  const { createMissionNews } = await import('../mission-news.mjs');
  const { createPairRelay, relayArguments, relayFolders } = await import('../pair-relay.mjs');
  const doctor = createDoctorCare(smoke ? `${configFile}.doctor.json` : app.isPackaged ? path.join(app.getPath('userData'), 'doctor-state.json') : path.join(base, '.local', 'doctor-state.json'));
  // Les accords donnés ici, à côté de la configuration (voir agreement-journal.mjs).
  const { createAgreementJournal, confirmPilotAgreements } = await import('../agreement-journal.mjs');
  const { readMemoryFile } = await import('../directory-entries.mjs');
  const journal = createAgreementJournal(smoke ? `${configFile}.accords.json` : app.isPackaged ? path.join(app.getPath('userData'), 'accords-aios.json') : path.join(base, '.local', 'accords-aios.json'));
  let lastDecisionPrompt = null, lastHealthPrompt = null, lastMistakePrompt = null, lastCreatePrompt = null;
  const terminals = new TerminalSessions(message => {
    if (window && !window.isDestroyed()) window.webContents.send('aios:terminal-event', message);
  }, smoke ? async ({ mode, prompt }) => { if (mode === 'decision') lastDecisionPrompt = prompt; if (mode === 'health') lastHealthPrompt = prompt; if (mode === 'mistake') lastMistakePrompt = prompt; if (mode === 'create') lastCreatePrompt = prompt; return { executable: path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoLogo', '-NoProfile', '-NoExit'], options: { cwd: smokeDirectory, env: process.env } }; } : null);
  terminals.models = agentModels;
  let { roots, theme, language, preferredTool, agentDisplayNames, pilotRounds, teamMeetings, agentTools } = await loadConfig(configFile, [path.join(os.homedir(), 'Claude'), path.join(os.homedir(), 'Codex')]);
  nativeTheme.themeSource = theme;
  const checkSender = event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw Error('Origine refusée');
  };
  let saving = false, creatingCompanion = false;
  ipcMain.handle('aios:save-tool', async (event, tool) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours.' };
    saving = true;
    try {
      if (!(await checkTools(true)).some(t => t.id === tool && t.available && t.supported)) throw Error('Ce CLI n’est pas disponible sur ce PC.');
      preferredTool = await savePreferredTool(configFile, tool, roots);
      return { ok: true, preferredTool };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  ipcMain.handle('aios:save-language', async (event, next) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try { language = await saveLanguage(configFile, next, roots); return { ok: true, language }; }
    catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  ipcMain.handle('aios:save-theme', async (event, next) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try {
      theme = await saveTheme(configFile, next, roots);
      nativeTheme.themeSource = theme;
      window.setBackgroundColor(theme === 'light' ? '#f3f5f1' : '#15181d');
      return { ok: true, theme };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  let knownAgents = new Map(), knownCoordination = null, knownMissions = null;
  ipcMain.handle('aios:rename-agent', async (event, directory, name) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try {
      if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Dossier de compagnon invalide.');
      const agent = knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent) throw Error('Ce compagnon n’est plus dans le périmètre parcouru. Actualisez.');
      agentDisplayNames = await saveAgentDisplayName(configFile, agent.path, name, roots);
      applyAgentDisplayNames({ agents: [agent] }, agentDisplayNames); pending = null;
      return { ok: true, name: agent.name, folderName: agent.folderName };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  ipcMain.handle('aios:save-agent-tool', async (event, directory, tool) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try {
      const agent = typeof directory === 'string' && path.isAbsolute(directory) && knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent) throw Error('Ce compagnon n’est plus dans le périmètre parcouru. Actualisez.');
      if (tool !== '' && !(await checkTools(true)).some(t => t.id === tool && t.available && t.supported)) throw Error('Ce CLI n’est pas disponible sur ce PC.');
      agentTools = await saveAgentTool(configFile, agent.path, tool, roots);
      applyAgentTools({ agents: [agent] }, agentTools); pending = null;
      return { ok: true, tool: agent.tool };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  // Le modèle de chaque agent, écrit dans son modele.md (agent-model.mjs).
  ipcMain.handle('aios:agent-model-choices', async (event, provider) => {
    checkSender(event);
    try { return { ok: true, ...(await agentModels.choices(provider)) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:save-agent-model', async (event, directories, provider, model) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try {
      const agents = (Array.isArray(directories) ? directories : []).map(d => {
        const agent = typeof d === 'string' && path.isAbsolute(d) && knownAgents.get(path.resolve(d).toLowerCase());
        if (!agent) throw Error('Ce compagnon n’est plus dans le périmètre parcouru. Actualisez.');
        return agent;
      });
      return { ok: true, ...(await agentModels.save(agents, provider, model)) };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; pending = null; }
  });
  const { previewDecision, acceptDecision } = await import('../decision-receipts.mjs');
  for (const [channel, operation] of [['aios:preview-decision', previewDecision], ['aios:accept-decision', acceptDecision]]) {
    ipcMain.handle(channel, async (event, directory, key, revision) => {
      checkSender(event);
      try {
        if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Agent hors du périmètre parcouru.');
        const agent = knownAgents.get(path.resolve(directory).toLowerCase());
        if (!agent) throw Error('Agent hors du périmètre parcouru.');
        return { ok: true, decision: await operation(agent.path, key, revision, { journal }) };
      } catch (e) { return { ok: false, error: e.message }; }
    });
  }
  const { decisionMessage } = await import('../decision-delivery.mjs');
  const { createTransmissions, createTerminalEngine, bracketedPaste } = await import('../transmissions.mjs');
  // Single entry point for every message handed to an agent (see transmissions.mjs). The engine choice,
  // the "session already open" check and the opening lock live there.
  const transmissions = createTransmissions({ engines: { terminal: createTerminalEngine(terminals) }, checkTools, getPreferredTool: () => preferredTool, getAgentTool: agent => agentTool(agentTools, agent.path), getRoots: () => roots, doctor, journal });
  const decisionAgent = directory => {
    if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Agent hors du périmètre parcouru.');
    const agent = knownAgents.get(path.resolve(directory).toLowerCase());
    if (!agent) throw Error('Agent hors du périmètre parcouru.'); return agent;
  };
  const { prepareHealthRepair } = await import('../health-repair.mjs');
  const { prepareMistakeProposal } = await import('../mistake-proposal.mjs');
  for (const [channel, kind, prepareProposal, refName, previewFirst] of [['aios:mistake-proposal', 'mistake', prepareMistakeProposal, 'sourceId', 'Prévisualisez l’erreur avant de continuer.'], ['aios:health-repair', 'health', prepareHealthRepair, 'id', 'Prévisualisez le constat avant de continuer.']]) {
    ipcMain.handle(channel, async (event, action, directory, reference, revision) => {
      checkSender(event);
      if (!['preview', 'start', 'copy'].includes(action)) return { ok: false, error: 'Action inconnue.' };
      try {
        const agent = decisionAgent(directory);
        if (action === 'start') return { ok: true, ...(await transmissions.deliver({ agent, kind, ref: { [refName]: reference, revision } })) };
        if (action === 'copy' && !/^[a-f0-9]{64}$/.test(revision || '')) throw Error(previewFirst);
        const proposal = await prepareProposal([...roots], agent.path, reference, action === 'preview' ? undefined : revision);
        if (action === 'preview') return { ok: true, proposal };
        // Explicit "Copier" button: the only path that writes to the clipboard.
        clipboard.writeText(proposal.message); return { ok: true };
      } catch (e) { return { ok: false, error: e.message }; }
    });
  }
  // Suppression d'un compagnon : code à recopier, puis corbeille du système (voir agent-delete.mjs).
  const { createAgentDeletion } = await import('../agent-delete.mjs');
  const deletion = createAgentDeletion({ trash: target => shell.trashItem(target), findRunning: directory => terminals.findRunning(directory) });
  ipcMain.handle('aios:delete-agent', async (event, action, directory, token, folder, code) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    try {
      const agent = decisionAgent(directory);
      if (action === 'prepare') return { ok: true, ...(await deletion.prepare(agent, [...roots], [...knownAgents.values()])) };
      if (action !== 'confirm') throw Error('Action inconnue.');
      saving = true;
      try { const done = await deletion.confirm(agent, [...roots], token, folder, code); knownAgents.delete(path.resolve(agent.path).toLowerCase()); await tasks.removeAgent(agent.path).catch(() => {}); await relay.removeAgent(agent.path).catch(() => {}); await queue.removeAgent(agent.path).catch(() => {}); pending = null; return { ok: true, ...done }; }
      finally { saving = false; }
    } catch (e) { return { ok: false, error: e.message }; }
  });
  // Le texte d'un dépôt de mission encore ouvert, à lire dans la visionneuse.
  ipcMain.handle('aios:read-mission', async (event, request) => {
    checkSender(event);
    try { return { ok: true, ...(await readMission(knownMissions, p => knownAgents.get(path.resolve(p).toLowerCase()), request)) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  const { instructionsText } = await import('../instructions.mjs');
  // Bouton « Copier le pointeur » / « Copier les Instructions complètes » : copie explicite, contrôlée.
  ipcMain.handle('aios:copy-instructions', async (event, directory, kind) => {
    checkSender(event);
    try {
      const agent = decisionAgent(directory), text = await instructionsText(agent.path, kind, agent.name);
      clipboard.writeText(text); return { ok: true, length: text.length };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  const { setPilotMaintenance } = await import('../pilot-maintenance.mjs');
  // Interrupteur « <pilote> peut décider de sa maintenance » : AIOS pose un reçu chez le membre et chez le pilote.
  ipcMain.handle('aios:pilot-maintenance', async (event, pilotDirectory, memberDirectories, status, kind) => {
    checkSender(event);
    try { return { ok: true, ...(await setPilotMaintenance({ coordination: knownCoordination, agents: [...knownAgents.values()] }, decisionAgent(pilotDirectory).path, (memberDirectories || []).map(d => decisionAgent(d).path), status, kind, { journal })) }; }
    catch (e) { return { ok: false, error: e.message }; }
    finally { pending = null; }
  });
  // Accords trouvés chez les agents mais pas donnés sur cet ordinateur : l'opérateur les confirme une fois.
  ipcMain.handle('aios:confirm-agreements', async (event, shown) => {
    checkSender(event);
    try { return { ok: true, ...(await confirmPilotAgreements({ coordination: knownCoordination, agents: [...knownAgents.values()] }, journal, shown)) }; }
    catch (e) { return { ok: false, error: e.message }; }
    finally { pending = null; }
  });
  ipcMain.handle('aios:doctor-agreement', async (event, directory, text) => {
    checkSender(event);
    try { const agent = decisionAgent(directory); await doctor.noteAgreement(agent.path, text); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:prepare-decision-reply', async (event, directory, key, revision) => {
    checkSender(event);
    try { return { ok: true, reply: await transmissions.deliver({ agent: decisionAgent(directory), kind: 'reply', ref: { key, revision } }) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:preview-decision-transmission', async (event, directory, key, revision) => {
    checkSender(event);
    try {
      const agent = decisionAgent(directory), decision = await previewDecision(agent.path, key, revision, { journal });
      return { ok: true, decision: { ...decision, message: decisionMessage(decision.existing, decision), terminalSession: terminals.findRunning(agent.path) } };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:transmit-decisions', async (event, directory, items) => {
    checkSender(event);
    try { return { ok: true, delivery: await transmissions.deliver({ agent: decisionAgent(directory), kind: 'decisions', ref: { items } }) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:transmit-decision', async (event, directory, key, revision) => {
    checkSender(event);
    try { return { ok: true, delivery: await transmissions.deliver({ agent: decisionAgent(directory), kind: 'decision', ref: { key, revision } }) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  // "Envoyer dans le terminal" (agreement, prepared reply, closure request): the main process rebuilds
  // and writes the text itself. No clipboard involved.
  ipcMain.handle('aios:send-transmission', async (event, kind, sessionId, directory, ref) => {
    checkSender(event);
    try {
      const agent = kind === 'closure' ? null : decisionAgent(directory);
      const result = await transmissions.send({ kind, sessionId, agent, ref: ref && typeof ref === 'object' ? ref : {} });
      return { ok: true, status: result.status, message: result.message };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  let lastSmokeLaunch = null;
  ipcMain.handle('aios:open-claude', async (event, directory, mode = 'session', createdVersion = '') => {
    checkSender(event);
    if (transmissions.opening) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    let updateRecorded = false;
    try { return await transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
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
      const session = await terminals.start(agent, mode, prompt, chosen, mode === 'competency' ? { args: competencyArguments(chosen, await folderNames(agent.path)) } : {});
      if (smoke) lastSmokeLaunch = { directory: agent.path, mode, prompt };
      return { ok: true, session };
    }); } catch (e) { if (updateRecorded) await doctor.launchFailed(directory).catch(() => {}); return { ok: false, error: e.code === 'ENOENT' ? 'Le dossier ou le terminal n’est plus accessible.' : e.message }; }
  });
  ipcMain.handle('aios:terminal-state', (event, id) => { checkSender(event); return terminals.state(id); });
  ipcMain.handle('aios:terminal-input', (event, id, data) => { checkSender(event); terminals.write(id, data); });
  ipcMain.handle('aios:terminal-resize', (event, id, cols, rows) => { checkSender(event); terminals.resize(id, cols, rows); });
  ipcMain.handle('aios:terminal-stop', (event, id) => { checkSender(event); terminals.stop(id); });
  ipcMain.handle('aios:choose-directory', async event => {
    checkSender(event);
    if (smoke) return [smokeDirectory];
    const result = await dialog.showOpenDialog(window, { title: language === 'en' ? 'Choose a folder to scan' : 'Choisir un répertoire à parcourir', properties: ['openDirectory', 'multiSelections'], buttonLabel: language === 'en' ? 'Choose' : 'Choisir' });
    return result.canceled ? [] : result.filePaths;
  });
  ipcMain.handle('aios:create-companion', async (event, selectedRoot, folderName, displayName) => {
    checkSender(event);
    if (creatingCompanion) return { ok: false, error: 'Une création est déjà en cours.' };
    creatingCompanion = true;
    try {
      const shown = typeof displayName === 'string' ? displayName.trim() : '';
      if (shown.length > 80 || /[\u0000-\u001f\u007f-\u009f]/u.test(shown)) throw Error('Le nom doit tenir sur une ligne de 80 caractères maximum.');
      const { destination, name } = creationDestination(roots, selectedRoot, folderName);
      const release = smoke ? await checkRelease() : await checkRelease(true);
      if (!release?.version) throw Error(release?.error || 'La version publiée du gabarit n’est pas confirmée.');
      const version = smoke
        ? await installCompanion(path.join(smokeDirectory, 'gabarit-source'), destination).then(() => release.version)
        : await installPublishedCompanion(destination, release.version);
      if (shown) agentDisplayNames = await saveAgentDisplayName(configFile, destination, shown, roots);
      pending = null;
      knownAgents.clear();
      return { ok: true, path: destination, version, name, prompt: creationPrompt(version) };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { creatingCompanion = false; }
  });
  ipcMain.handle('aios:save-roots', async (event, nextRoots) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est déjà en cours.' };
    saving = true;
    try {
      const next = await saveConfig(configFile, nextRoots);
      // Existing scans keep their original list; new requests use the saved roots.
      roots = next;
      knownAgents.clear();
      pending = null;
      return { ok: true, roots };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  // La réunion d'équipe (gabarit 0.53.0) : chaque étape ouvre un terminal, chez le pilote ou chez le
  // Responsable qualité, dont le dossier est à AIOS, à côté de sa configuration.
  const qualityDir = path.join(path.dirname(configFile), 'responsable-qualite');
  const meetingKey = p => path.resolve(p).toLowerCase();
  const teamOf = pilot => ((knownCoordination?.groups || []).find(g => meetingKey(g.coordinatorPath) === meetingKey(pilot.path))?.members || []).filter(m => m.status === 'resolved' && m.targetPath).map(m => knownAgents.get(meetingKey(m.targetPath))).filter(Boolean);
  ipcMain.handle('aios:team-meeting', async (event, directory, step) => {
    checkSender(event);
    if (transmissions.opening) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    try { return await transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
      const pilot = typeof directory === 'string' && knownAgents.get(meetingKey(directory));
      if (!pilot) throw Error('Cet agent ne fait plus partie des répertoires parcourus. Actualisez la vue.');
      const plan = await meetingLaunch({ step, pilot, settings: teamMeetings[meetingKey(pilot.path)], qualityDir, members: teamOf(pilot), running: dir => terminals.findRunning(dir) });
      if (plan.patch) teamMeetings = await saveTeamMeeting(configFile, pilot.path, plan.patch, roots);
      pending = null;
      if (plan.abandon) return { ok: true, abandoned: true };
      // La session de réunion est encore ouverte : la suite y est écrite, comme une réponse.
      if (plan.send) { terminals.write(plan.send.id, bracketedPaste(plan.prompt)); return { ok: true, session: plan.send, sent: true }; }
      const session = await terminals.start(plan.target, plan.mode, plan.prompt, await transmissions.provider(plan.target));
      return { ok: true, session };
    }); } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'Le dossier ou le terminal n’est plus accessible.' : e.message }; }
  });
  // Les tâches planifiées d'AIOS (agent-tasks.mjs) : même logique que app-claude/src/backend.mjs.
  const tasks = createAgentTasks({ file: smoke ? `${configFile}.taches.json` : path.join(app.isPackaged ? app.getPath('userData') : path.join(base, '.local'), 'taches-aios.json'), terminals, opening: () => transmissions.opening, launch: (agent, prompt) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => terminals.start(agent, 'task', prompt, await transmissions.provider(agent))) });
  // Les échanges entre paires (pair-relay.mjs) : l'agent attendu est réveillé dans son terminal.
  const relay = createPairRelay({ file: smoke ? `${configFile}.paires.json` : path.join(app.isPackaged ? app.getPath('userData') : path.join(base, '.local'), 'paires-aios.json'), terminals, opening: () => transmissions.opening, launch: (agent, prompt, { works, endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    const chosen = await transmissions.provider(agent);
    return terminals.start(agent, 'pair', prompt, chosen, { args: relayArguments(chosen, await relayFolders(agent, works)), endCode });
  }) });
  // La relecture d'un plan (plan-review.mjs) et la pastille du menu Missions (mission-news.mjs).
  const stateFile = (name, test) => smoke ? `${configFile}.${test}.json` : path.join(app.isPackaged ? app.getPath('userData') : path.join(base, '.local'), name);
  // La file `_a-integrer/` des agents au repos (queue-integration.mjs), sur un seul ordinateur par équipe.
  const queue = createQueueIntegration({ file: stateFile('file-aios.json', 'file'), terminals, opening: () => transmissions.opening, usable: agent => transmissions.provider(agent).then(chosen => chosen === 'claude', () => false), launch: (agent, prompt, { endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    await doctor.secureRepair(agent.path, (await recosBackupFiles(agent.path)).map(file => ({ file })), '');
    return terminals.start(agent, 'queue', prompt, 'claude', { args: queueArguments(await folderNames(agent.path)), unattended: true, endCode });
  }) });
  const news = createMissionNews({ file: stateFile('missions-vues.json', 'vues') });
  const reviews = createPlanReview({ file: stateFile('relectures-aios.json', 'relectures'), qualityDir, terminals, opening: () => transmissions.opening, launch: (agent, mode, prompt, { works, endCode }) => transmissions.exclusive('Une ouverture est déjà en cours.', async () => {
    const chosen = await transmissions.provider(agent);
    return terminals.start(agent, mode, prompt, chosen, { args: works.length ? relayArguments(chosen, await relayFolders(agent, works)) : [], endCode });
  }) });
  ipcMain.handle('aios:start-due-review', async event => {
    checkSender(event);
    try { return { ok: true, started: await reviews.tick() }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:opened-mission', async (event, key) => {
    checkSender(event);
    try { await news.open(key); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } finally { pending = null; }
  });
  const taskActions = {
    save: (agent, task) => tasks.save(agent, task), enable: (agent, id, enabled) => tasks.setEnabled(agent, id, enabled), confirm: (agent, id) => tasks.confirmSource(agent, id),
    remove: (agent, id) => tasks.remove(agent, id), run: (agent, id) => tasks.runNow(agent, id),
    source: async (agent, source) => {
      const found = (agent.schedules || []).find(s => s.host === source?.host && s.id === source?.id); if (!found) throw Error('La tâche à reprendre n’est plus lisible. Actualisez la vue.');
      return { name: found.name, when: whenFromRule(found.rule), text: await readSourceText(found, scheduleLocations()) };
    }
  };
  ipcMain.handle('aios:task', async (event, action, directory, ...rest) => {
    checkSender(event);
    try {
      if (!Object.hasOwn(taskActions, action)) throw Error('Action non reconnue.');
      return { ok: true, ...(await taskActions[action](decisionAgent(directory), ...rest)) };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { if (action !== 'source') pending = null; }
  });
  ipcMain.handle('aios:start-due-task', async event => {
    checkSender(event);
    try { return { ok: true, started: await tasks.tick(knownAgents.values()) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  const relayActions = { enable: (pilot, executor, on) => relay.setEnabled(pilot, executor, on === true), retry: (pilot, executor) => relay.retry(pilot, executor) };
  ipcMain.handle('aios:pair-relay', async (event, action, pilot, executor, on) => {
    checkSender(event);
    try {
      if (!Object.hasOwn(relayActions, action)) throw Error('Action non reconnue.');
      await relayActions[action](decisionAgent(pilot).path, decisionAgent(executor).path, on); return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { pending = null; }
  });
  ipcMain.handle('aios:release-agent', async (event, directory, id) => {
    checkSender(event);
    try { await relay.release(decisionAgent(directory).path, id); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } finally { pending = null; }
  });
  ipcMain.handle('aios:start-due-pair', async event => {
    checkSender(event);
    try { return { ok: true, started: await relay.tick() }; } catch (e) { return { ok: false, error: e.message }; }
  });
  const queueActions = { enable: (agent, on) => { if (!agent.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.'); return queue.setEnabled(agent, on === true); }, retry: agent => queue.retry(agent.path) };
  ipcMain.handle('aios:queue', async (event, action, directory, on) => {
    checkSender(event);
    try {
      if (!Object.hasOwn(queueActions, action)) throw Error('Action non reconnue.');
      await queueActions[action](decisionAgent(directory), on); return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
    finally { pending = null; }
  });
  ipcMain.handle('aios:start-due-queue', async event => {
    checkSender(event);
    try { return { ok: true, started: await queue.tick() }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:team-meeting-settings', async (event, directory, patch) => {
    checkSender(event);
    try {
      const agent = typeof directory === 'string' && knownAgents.get(meetingKey(directory));
      if (!agent?.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
      const clean = {}; if (typeof patch?.enabled === 'boolean') clean.enabled = patch.enabled; if (patch && 'days' in patch) clean.days = Number(patch.days);
      teamMeetings = await saveTeamMeeting(configFile, agent.path, clean, roots); pending = null;
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:pilot-care', async (event, directory, operator) => {
    checkSender(event);
    try { return { ok: true, ...(await transmissions.deliver({ agent: decisionAgent(directory), kind: 'care', ref: { operator: operator === true } })) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:pilot-recos', async (event, directory) => {
    checkSender(event);
    try { return { ok: true, ...(await transmissions.deliver({ agent: decisionAgent(directory), kind: 'recos' })) }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('aios:pilot-round-settings', async (event, directory, patch) => {
    checkSender(event);
    try {
      const agent = typeof directory === 'string' && knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent?.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
      const clean = {}; if (typeof patch?.enabled === 'boolean') clean.enabled = patch.enabled; if (patch && 'hours' in patch) clean.hours = Number(patch.hours); if (typeof patch?.care === 'boolean') clean.care = patch.care; if (typeof patch?.repair === 'boolean') clean.repair = patch.repair; if (typeof patch?.recos === 'boolean') clean.recos = patch.recos;
      pilotRounds = await savePilotRound(configFile, agent.path, clean, roots); pending = null;
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  let namedDepartments = departmentNames((await loadConfig(configFile, roots)).departmentNames);
  // Nom affiché d'un département (un dossier parcouru) : seulement dans la configuration d'AIOS.
  ipcMain.handle('aios:rename-department', async (event, root, name) => {
    checkSender(event);
    if (saving) return { ok: false, error: 'Un enregistrement est en cours. Réessayez dans un instant.' };
    saving = true;
    try { namedDepartments = await saveDepartmentName(configFile, root, name, roots); pending = null; return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
    finally { saving = false; }
  });
  ipcMain.handle('aios:snapshot', (event, forceRelease = false) => {
    checkSender(event);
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
        await withSchedules(data); await tasks.attach(data); await reviews.attach(data).catch(() => {}); await relay.attach(data); await queue.attach(data); await news.attach(data);
        applyDepartments(data, namedDepartments); attachMissionLeads(data);
        if (roots === scannedRoots) { knownAgents = new Map(data.agents.map(a => [path.resolve(a.path).toLowerCase(), a])); knownCoordination = data.coordination; knownMissions = data.missions; }
        return data;
      });
      pending = scan;
      scan.finally(() => { if (pending === scan) pending = null; }).catch(() => {});
    }
    return pending;
  });
  window = new BrowserWindow({
    title: 'Compagnon AIOS', width: 1320, height: 900,
    minWidth: 760, minHeight: 560, backgroundColor: theme === 'light' ? '#f3f5f1' : '#15181d', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), additionalArguments: [`--aios-theme=${theme}`, `--aios-language=${language}`], contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.once('ready-to-show', () => { if (!smoke) window.show(); });
  window.setMenuBarVisibility(false);
  let closing = false, confirmingClose = false;
  window.on('close', event => {
    if (closing || smoke || !terminals.running) { terminals.dispose(); return; }
    event.preventDefault();
    if (confirmingClose) return;
    confirmingClose = true;
    dialog.showMessageBox(window, language === 'en' ? { type: 'question', title: 'Sessions in progress', message: 'Quit AIOS and stop the terminal sessions in progress?', buttons: ['Stay in AIOS', 'Stop the sessions and quit'], defaultId: 0, cancelId: 0 } : { type: 'question', title: 'Sessions en cours', message: 'Quitter AIOS et arrêter les sessions de terminal en cours ?', buttons: ['Rester dans AIOS', 'Arrêter les sessions et quitter'], defaultId: 0, cancelId: 0 }).then(({ response }) => {
      confirmingClose = false;
      if (response === 1) { closing = true; terminals.dispose(); window.close(); }
    }).catch(() => { confirmingClose = false; });
  });
  window.on('closed', () => terminals.dispose());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== page) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  if (smoke) {
    window.webContents.on('did-finish-load', async () => {
      try {
        const report = await window.webContents.executeJavaScript(`(async () => {
          const data = await window.aios.snapshot();
          // L'application s'ouvre sur le Plateau : les cartes sont au Bureau.
          while (!document.querySelector('#navigation button') || !snapshot) await new Promise(r => setTimeout(r, 50));
          go('desktop');
          while (document.querySelectorAll('.agent-card').length !== data.agents.length || !document.querySelector('#navigation button')) await new Promise(r => setTimeout(r, 50));
          return { agents: data.agents.length, cards: document.querySelectorAll('.agent-card').length, modules: document.querySelectorAll('#navigation button').length, bridge: typeof window.aios.snapshot, nodeInRenderer: typeof require, title: document.title };
        })()`);
        console.log('AIOS_SMOKE ' + JSON.stringify(report));
        if (report.nodeInRenderer !== 'undefined' || report.bridge !== 'function') throw Error('Isolation invalide');
        if (report.cards !== report.agents || report.modules !== 8) throw Error('Interface incomplète');
        const pendingReport = await window.webContents.executeJavaScript(`(() => {
          const original = snapshot, oldKind = kind, oldQuery = query;
          try {
            const point = (type, title, extra = {}) => ({ kind: type, title, detail: '', date: '', file: 'operational-state.md', line: 1, ...extra });
            snapshot = { ...original, agents: original.agents.slice(0, 2).map((agent, i) => ({ ...agent, items: i ? [point('Erreur ouverte', 'Deuxième erreur')] : [point('Décision', 'Décision en attente'), point('Autorisation / évaluation', 'Autorisation en attente'), point('Décision', 'Accord déjà donné', { acceptance: { acceptedAt: new Date().toISOString() } }), point('Erreur ouverte', 'Erreur en attente'), point('Prévention à prouver', 'Prévention en attente')] })) };
            const cases = [['pending:decisions', 2], ['pending:errors', 2], ['pending:prevention', 1]];
            for (const [category, count] of cases) {
              go('desktop'); query = 'ancienne recherche restrictive'; document.querySelector('#search').value = query;
              const card = document.querySelector('[data-pending-category="' + category + '"]');
              if (Number(card.querySelector('strong').textContent) !== count || card.tagName !== 'BUTTON') throw Error('Compteur en attente incorrect');
              card.click();
              if (view !== 'interventions' || Number(document.querySelector('#itemCount').textContent) !== count || query || document.querySelector('#search').value || document.querySelector('#kind').value !== category) throw Error('Raccourci de compteur incorrect');
              if (category === 'pending:decisions' && document.querySelector('#items').textContent.includes('Accord déjà donné')) throw Error('Décision déjà acceptée présentée en attente');
            }
            go('desktop', snapshot.agents[0].path); document.querySelector('[data-pending-category="pending:errors"]').click();
            if (selected !== snapshot.agents[0].path || Number(document.querySelector('#itemCount').textContent) !== 1) throw Error('Périmètre du compagnon perdu');
            snapshot = { ...snapshot, agents: snapshot.agents.map(a => ({ ...a, items: [] })) };
            for (const [category] of cases) {
              go('desktop'); document.querySelector('[data-pending-category="' + category + '"]').click();
              if (Number(document.querySelector('#itemCount').textContent) !== 0 || !document.querySelector('#items .empty')) throw Error('Compteur vide mal filtré');
            }
            return { threeShortcuts: true, pendingOnly: true, clearsSearch: true, companionScope: true, zeroCount: true };
          } finally { snapshot = original; kind = oldKind; query = oldQuery; document.querySelector('#search').value = query; document.querySelector('#kind').value = kind; go('desktop'); }
        })()`);
        console.log('AIOS_PENDING_SHORTCUTS ' + JSON.stringify(pendingReport));
        const healthReport = await window.webContents.executeJavaScript(`(() => {
          const original = snapshot;
          try {
            const a = original.agents[0];
            const finding = { id: 'health-test', agentPath: a.path, rule: 'END_MARKER', severity: 'confirmed', title: 'Marqueur final absent', detail: 'Constat de test', file: 'NOYAU-instructions-projet.md', line: 3, evidence: 'Fin sans marqueur' };
            snapshot = { ...original, health: { checkedAt: original.scannedAt, scope: 'Lecture seule de test', recurring: [], agents: [{ agentPath: a.path, profile: 'Profil de test', checks: 2, findings: [finding, { ...finding, id: 'review-test', severity: 'review', title: 'À examiner' }] }] } };
            go('health');
            if (document.querySelectorAll('.health-finding').length !== 2 || !document.querySelector('.health-overview')) throw Error('Bilan incomplet');
            const filter = document.querySelector('select[aria-label="Filtrer les constats du bilan"]'); filter.value = 'confirmed'; filter.dispatchEvent(new Event('change'));
            if (document.querySelectorAll('.health-finding').length !== 1) throw Error('Filtre du bilan incorrect');
            document.querySelector('.health-finding button').click();
            if (!document.querySelector('#source').open) throw Error('Source du constat non consultable');
            document.querySelector('#source').close(); healthSeverity = '';
            return { view: true, severityFilter: true, source: true, noWriteControls: !document.querySelector('.health-finding .accept-recommendation') };
          } finally { snapshot = original; go('desktop'); }
        })()`);
        console.log('AIOS_HEALTH ' + JSON.stringify(healthReport));
        const updateReport = await window.webContents.executeJavaScript(`(async () => {
          localStorage.removeItem('aios.update-progress.v1'); updateProgress.clear(); updateMessages.clear(); go('desktop');
          const versions = document.querySelectorAll('.version-label').length;
          const button = document.querySelector('.update-companion');
          if (!button) return { versions, skipped: true };
          const name = button.closest('.agent-card')?.querySelector('h3')?.textContent;
          const updated = () => [...document.querySelectorAll('.agent-card')].find(card => card.querySelector('h3')?.textContent === name);
          button.click();
          if (!updated()?.querySelector('.update-spinner')) throw Error('Indicateur absent pendant l’ouverture');
          if (updated()?.querySelector('.update-companion')) throw Error('Bouton de mise à jour encore visible pendant l’ouverture');
          for (let i = 0; i < 100 && !updated()?.querySelector('.update-message[role="status"]'); i++) await new Promise(r => setTimeout(r, 50));
          if (!updated()?.querySelector('.update-message[role="status"]')) throw Error('Retour de mise à jour absent');
          if (updated()?.querySelector('.update-companion')) throw Error('Bouton de mise à jour réaffiché avant la version cible');
          if (!updated()?.querySelector('.update-spinner')) throw Error('Indicateur retiré avant la mise à jour de version');
          const savedProgress = JSON.parse(localStorage.getItem('aios.update-progress.v1'));
          if (!savedProgress.some(([p, v]) => p === window.aiosTerminal.runningSessions()[0].directory && v === snapshot.release.version)) throw Error('Cible de mise à jour non conservée');
          go('interventions'); go('desktop');
          if (!updated()?.querySelector('.update-spinner') || updated()?.querySelector('.update-companion')) throw Error('Suivi perdu après navigation');
          if (document.querySelector('#heading').textContent !== 'Bureau des compagnons') throw Error('Le bouton de mise à jour a ouvert la fiche');
          return { versions, simulatedLaunch: true, progressUntilVersion: true, persistedTarget: true, survivesNavigation: true };
        })()`);
        if (!updateReport.skipped && (lastSmokeLaunch?.mode !== 'update' || lastSmokeLaunch?.prompt !== UPDATE_PROMPT)) throw Error('Demande de migration incorrecte');
        console.log('AIOS_UPDATE ' + JSON.stringify(updateReport));
        const ptyReport = await window.webContents.executeJavaScript(`(async () => {
          const s = window.aiosTerminal.activeSession();
          if (!s) throw Error('Terminal intégré absent');
          document.querySelector('#terminalHide').click();
          if (!document.querySelector('#terminalDock').hidden) throw Error('Masquage impossible');
          document.querySelector('#terminalReopen').click();
          await window.aios.terminalInput(s.id, "Write-Output ('AIOS_' + 'PTY_ROUNDTRIP')\\r");
          let state;
          for (let i = 0; i < 150; i++) { state = await window.aios.terminalState(s.id); if (state.output.includes('AIOS_PTY_ROUNDTRIP')) break; await new Promise(r => setTimeout(r, 50)); }
          if (!state.output.includes('AIOS_PTY_ROUNDTRIP')) throw Error('Pas de retour PTY : ' + JSON.stringify(state.output.slice(-300)));
          return { inputOutput: true, hideAndRestore: true, running: state.running };
        })()`);
        console.log('AIOS_PTY ' + JSON.stringify(ptyReport));
        const terminalReport = await window.webContents.executeJavaScript(`(async () => {
          const invalid = await window.aios.openClaude('C:\\\\dossier-hors-perimetre-aios');
          if (invalid.ok) throw Error('Dossier hors périmètre accepté');
          const card = document.querySelector('.agent-card .agent-open');
          if (!card) return { denied: true, button: 'aucun agent' };
          card.click();
          const button = document.querySelector('.launch-claude');
          if (!button) throw Error('Bouton Claude absent');
          button.click();
          while (document.querySelector('.launch-claude').disabled) await new Promise(r => setTimeout(r, 50));
          if (!document.querySelector('#agentActions [role="status"]')) throw Error('Retour de lancement absent');
          return { denied: true, button: true, simulatedLaunch: true };
        })()`);
        console.log('AIOS_TERMINAL ' + JSON.stringify(terminalReport));
        const toolsReport = await window.webContents.executeJavaScript(`(async () => {
          const data = await window.aios.snapshot();
          if (!data.agents.length) return { skipped: true };
          go('settings');
          const choice = document.querySelector('select[aria-label="Outil IA par défaut"]');
          choice.value = 'codex'; choice.dispatchEvent(new Event('change'));
          while (choice.disabled) await new Promise(r => setTimeout(r, 30));
          if ((await window.aios.snapshot()).preferredTool !== 'codex') throw Error('Choix CLI non enregistré');
          const before = window.aiosTerminal.activeSession();
          const refused = await window.aios.openClaude(data.agents[0].path);
          if (refused.ok || !refused.error.includes('autre CLI')) throw Error('Changement de CLI pendant une session accepté');
          if (before) await window.aios.terminalStop(before.id);
          go('desktop', data.agents[0].path);
          const launch = document.querySelector('.launch-claude');
          if (!launch.textContent.includes('Codex CLI')) throw Error('Libellé CLI incorrect');
          launch.click(); while (document.querySelector('.launch-claude').disabled) await new Promise(r => setTimeout(r, 30));
          const session = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (session.provider !== 'codex') throw Error('Mauvais CLI lancé');
          await window.aios.terminalStop(session.id);
          return { preference: 'codex', crossToolGuard: true, simulatedCodexLaunch: true };
        })()`);
        if ((await loadConfig(configFile, roots)).preferredTool !== 'codex') throw Error('CLI non persisté sur disque');
        console.log('AIOS_TOOLS ' + JSON.stringify(toolsReport));
        const missionsReport = await window.webContents.executeJavaScript(`(() => {
          const original = snapshot;
          try {
            const [pilot, member] = original.agents;
            snapshot = { ...original, missions: { groups: [{ coordinatorPath: pilot.path, sourcePaths: [pilot.path, member.path], members: [{ name: 'Exécutant de test', targetPath: member.path, status: 'confirmed', exchanges: [{ id: '10', title: 'Lots de test', kindLabel: 'demande', authorSide: 'pilot', atLabel: '1 novembre 2026 à 17 h 25', waitingFor: 'executor', waitingNote: '', file: 'demande.md' }] }] }], unlinked: [], unresolved: [] } };
            go('missions');
            const stage = document.querySelector('.team-stage'), side = () => document.querySelector('.team-side').textContent;
            if (view !== 'missions' || !stage || !stage.textContent.includes(pilot.name + ' doit répondre') || stage.querySelectorAll('.team-folder').length !== 1) throw Error('Vue Missions incomplète');
            document.querySelector('.team-row').click();
            if (!side().includes('Mission 10, entre ' + pilot.name + ' et ' + member.name) || !side().includes('C’est à ' + member.name + ' d’avancer')) throw Error('Mission non affichée');
            const actions = [...document.querySelectorAll('.team-act')].map(b => b.textContent);
            for (const label of ['Relancer ' + member.name, 'Arrêter la mission', 'Lire le dernier fichier']) if (!actions.includes(label)) throw Error('Action absente : ' + label);
            document.querySelector('.team-side .is-back').click();
            go('coordination');
            if (!document.querySelector('.team-stage')) throw Error('Vue Coordination non affichée');
            return { folder: true, actions: actions.length, coordination: true };
          } finally { snapshot = original; go('desktop', original.agents[0].path); }
        })()`);
        console.log('AIOS_MISSIONS ' + JSON.stringify(missionsReport));
        const breadcrumbReport = await window.webContents.executeJavaScript(`(() => {
          const crumbs = document.querySelectorAll('#breadcrumb button');
          crumbs[crumbs.length - 1].click();
          if (document.querySelector('#heading').textContent !== 'Bureau des compagnons') throw Error('Retour au bureau incorrect');
          [...document.querySelectorAll('#navigation button')].find(b => b.textContent.includes('Réglages')).click();
          document.querySelector('#breadcrumb button').click();
          if (document.querySelector('#heading').textContent !== 'Plateau') throw Error('Retour à l’espace personnel incorrect');
          return { parent: true, root: true };
        })()`);
        console.log('AIOS_BREADCRUMB ' + JSON.stringify(breadcrumbReport));
        const scrollReport = await window.webContents.executeJavaScript(`(() => {
          const panel = document.querySelector('.content-scroll');
          const footer = document.querySelector('.statusbar');
          if (panel.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1) throw Error('Le contenu déborde sur la barre d’état');
          panel.scrollTop = panel.scrollHeight;
          if (panel.scrollHeight > panel.clientHeight && panel.scrollTop === 0) throw Error('Défilement inaccessible');
          const cards = document.querySelectorAll('.agent-card');
          if (cards.length) {
            cards[cards.length - 1].scrollIntoView({ block: 'end' });
            if (cards[cards.length - 1].getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1) throw Error('Dernière fiche inaccessible');
          }
          panel.scrollTop = 0;
          return { contained: true, scrollable: true, lastCardAccessible: true };
        })()`);
        console.log('AIOS_SCROLL ' + JSON.stringify(scrollReport));
        await mkdir(path.join(process.cwd(), '.local'), { recursive: true });
        window.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        await writeFile(path.join(process.cwd(), '.local', 'update-preview.png'), (await window.webContents.capturePage()).toPNG());
        const settingsReport = await window.webContents.executeJavaScript(`(async () => {
          const wait = async predicate => { while (!predicate()) await new Promise(r => setTimeout(r, 50)); };
          const settingsButton = [...document.querySelectorAll('#navigation button')].find(b => b.textContent.includes('Réglages'));
          settingsButton.click();
          const find = text => [...document.querySelectorAll('#settings button')].find(b => b.textContent === text);
          const before = document.querySelectorAll('.root-editor').length;
          find('+ Ajouter un dossier').click();
          await wait(() => document.querySelectorAll('.root-editor').length === before + 1);
          find('Annuler les changements').click();
          if (document.querySelectorAll('.root-editor').length !== before) throw Error('Annulation incorrecte');
          find('+ Ajouter un dossier').click();
          await wait(() => document.querySelectorAll('.root-editor').length === before + 1);
          find('Enregistrer et relire').click();
          await wait(() => document.querySelector('.settings-message')?.textContent.includes('enregistrés'));
          const saved = await window.aios.snapshot();
          if (saved.roots.length !== before + 1) throw Error('Configuration non enregistrée');
          let remove;
          while (remove = document.querySelector('#settings button[aria-label^="Retirer"]')) remove.click();
          find('Enregistrer et relire').click();
          await wait(() => document.querySelector('.settings-message')?.textContent.includes('enregistrés'));
          const empty = await window.aios.snapshot();
          if (empty.roots.length || empty.agents.length) throw Error('Retrait incomplet');
          return { add: true, cancel: true, save: true, remove: true, agentsAfterRemoval: empty.agents.length };
        })()`);
        console.log('AIOS_SETTINGS ' + JSON.stringify(settingsReport));
        const themeReport = await window.webContents.executeJavaScript(`(async () => {
          document.querySelector('.theme-choice[data-theme="light"]').click();
          while (document.querySelector('.theme-choice').disabled) await new Promise(r => setTimeout(r, 50));
          if (document.documentElement.dataset.theme !== 'light') throw Error('Thème clair non appliqué');
          return { lightApplied: true };
        })()`);
        const reloaded = await loadConfig(configFile, []);
        if (reloaded.theme !== 'light' || reloaded.roots.length !== 0) throw Error('Préférence non persistée ou répertoires modifiés');
        console.log('AIOS_THEME ' + JSON.stringify({ ...themeReport, persisted: true, rootsPreserved: true }));
        const approvalMemory = path.join(smokeDirectory, 'ai-memory');
        await mkdir(approvalMemory, { recursive: true });
        const approvalText = '## En attente d’une décision\n| # | Sujet | Ce qui manque pour trancher | Recommandation | Options |\n|---|---|---|---|---|\n| 1 | Date de test ? | Accord | Choisir lundi pour préparer. | |\n| 2 | Quel canal de test ? | Accord | Choisir B pour clarifier. | A : Email ; B : Appel ; C : Visite |\n';
        await writeFile(path.join(approvalMemory, 'report.md'), approvalText);
        const approvalVersion = '| | |\n|---|---|\n| Version courante | 0.40.0 |\n';
        await writeFile(path.join(approvalMemory, 'VERSION.md'), approvalVersion);
        await window.webContents.executeJavaScript(`(async () => {
          const saved = await window.aios.saveRoots([${JSON.stringify(smokeDirectory)}]); if (!saved.ok) throw Error(saved.error);
          snapshot = await window.aios.snapshot(); go('interventions');
          const action = document.querySelector('.accept-recommendation'); if (!action) throw Error('Bouton d’accord absent'); action.click();
          for (let n = 0; document.querySelector('#decisionConfirm').disabled; n++) {
            if (n > 100 || document.querySelector('#decisionFeedback').textContent) throw Error(document.querySelector('#decisionFeedback').textContent || 'Prévisualisation expirée');
            await new Promise(r => setTimeout(r, 30));
          }
          if (!document.querySelector('#decisionContent').textContent.includes('Choisir lundi')) throw Error('Recommandation non présentée');
        })()`);
        const { readdir, readFile } = require('node:fs/promises');
        if ((await readdir(approvalMemory)).length !== 2) throw Error('La prévisualisation a écrit dans la mémoire');
        const agreementWrites = [];
        // "Envoyer dans le terminal" must never write to the clipboard (explicit "Copier" buttons only).
        const clipboardWrites = [], clipboardWriteText = clipboard.writeText;
        clipboard.writeText = text => { clipboardWrites.push(text); };
        clipboard.writeText('sonde'); if (clipboardWrites.pop() !== 'sonde') throw Error('Surveillance du presse-papiers inactive');
        const writeBeforeAgreement = terminals.write.bind(terminals);
        terminals.write = (id, data) => { if (typeof data === 'string' && data.includes('Reçu local :')) agreementWrites.push(data); return writeBeforeAgreement(id, data); };
        const approvalReport = await window.webContents.executeJavaScript(`(async () => {
          document.querySelector('#decisionConfirm').click();
          while (!document.querySelector('#decisionFeedback').textContent.includes('Accord enregistré')) {
            if (document.querySelector('#decisionCancel').disabled === false) throw Error(document.querySelector('#decisionFeedback').textContent);
            await new Promise(r => setTimeout(r, 30));
          }
          while (!document.querySelector('.agreement-recorded')) await new Promise(r => setTimeout(r, 30));
          document.querySelector('#decisionCancel').click();
          const data = await window.aios.snapshot();
          if (!data.agents[0].items[0].acceptance) throw Error('Accord non relu');
          const denied = await window.aios.acceptDecision('C:/hors-perimetre', 'a'.repeat(64), 'b'.repeat(64));
          if (denied.ok) throw Error('Écriture hors périmètre acceptée');
          const waitFor = async (check, label) => {
            for (let n = 0; n < 150; n++) { if (check()) return; await new Promise(r => setTimeout(r, 30)); }
            throw Error(label + ' : ' + document.querySelector('#decisionFeedback').textContent);
          };
          go('desktop', data.agents[0].path);
          const renameCompanion = async name => {
            document.querySelector('#companionCog').click();
            if (!document.querySelector('#companionSettings').open) throw Error('Réglages du compagnon non ouverts');
            document.querySelector('#companionDisplayName').value = name;
            document.querySelector('#companionSettings form').requestSubmit();
            await waitFor(() => !document.querySelector('#companionSettings').open && !document.querySelector('#companionCog').disabled, 'Renommage du compagnon');
          };
          await renameCompanion('Amandine');
          if (document.querySelector('#heading').textContent !== 'Amandine' || !document.querySelector('#breadcrumb').textContent.includes('Amandine') || !document.querySelector('#agents').textContent.includes('Amandine')) throw Error('Nom personnalisé non propagé');
          if (!document.querySelector('#subtitle').textContent.includes(data.agents[0].folderName)) throw Error('Nom du dossier non conservé');
          const renamed = await window.aios.snapshot();
          if (renamed.agents[0].path !== data.agents[0].path || renamed.agents[0].name !== 'Amandine') throw Error('Dossier renommé ou nom non persisté');
          const renameDenied = await window.aios.renameAgent('C:/hors-perimetre', 'Interdit');
          if (renameDenied.ok) throw Error('Nom hors périmètre modifié');
          document.querySelector('#companionCog').click();
          const update = document.querySelector('#companionUpdateButton');
          if (!update || update.disabled || !document.querySelector('#companionUpdate').textContent.includes('0.41.0')) throw Error('Mise à jour absente des réglages du compagnon');
          update.click();
          await waitFor(() => !document.querySelector('#companionSettings').open, 'Mise à jour depuis les réglages');
          const updateSession = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (updateSession.mode !== 'update' || updateSession.directory !== data.agents[0].path) throw Error('Mauvais lancement depuis les réglages');
          await window.aios.terminalStop(updateSession.id);
          const existing = await window.aios.openClaude(data.agents[0].path);
          if (!existing.ok) throw Error(existing.error);
          await window.aiosTerminal.open(existing.session);
          await renameCompanion('Amandine temporaire');
          if (!document.querySelector('#terminalTabs').textContent.includes('Amandine temporaire') || window.aiosTerminal.activeSession().id !== existing.session.id) throw Error('Renommage du terminal a perdu la session');
          document.querySelector('#companionCog').click(); document.querySelector('#companionResetName').click();
          await waitFor(() => !document.querySelector('#companionSettings').open && !document.querySelector('#companionCog').disabled, 'Retour au nom du dossier');
          if (document.querySelector('#heading').textContent !== data.agents[0].folderName) throw Error('Nom du dossier non rétabli');
          await renameCompanion('Amandine');
          const replyKey = snapshot.agents[0].items.find(i => i.sourceId === '2').decisionKey;
          const picker = document.querySelector('#terminalDecisionChoice');
          if (picker.hidden) throw Error('Décisions absentes de la barre du terminal');
          picker.value = replyKey; picker.dispatchEvent(new Event('change'));
          await waitFor(() => !document.querySelector('#decisionReplyOption').hidden, 'Préparation de réponse');
          const preparedReply = document.querySelector('#decisionComposer textarea');
          if (document.querySelector('#decisionReplyOption').value !== 'recommendation' || !preparedReply.value.includes('j’accepte la recommandation') || document.querySelector('#decisionCopyMessage').textContent !== 'Envoyer dans le terminal') throw Error('Réponse recommandée non préparée');
          document.querySelector('#decisionCopyMessage').click();
          let replySent = false;
          for (let n = 0; n < 150; n++) { if ((await window.aios.terminalState(existing.session.id)).output.includes('la recommandation suivante')) { replySent = true; break; } await new Promise(r => setTimeout(r, 30)); }
          if (!replySent) throw Error('Réponse non écrite dans le terminal');
          await waitFor(() => document.querySelector('#decisionComposer').hidden, 'Réponse envoyée retirée du panneau');
          picker.value = replyKey; picker.dispatchEvent(new Event('change'));
          await waitFor(() => !document.querySelector('#decisionComposer').hidden && !document.querySelector('#decisionReplyOption').hidden, 'Nouvelle préparation de réponse');
          const answerChoice = document.querySelector('#decisionReplyOption');
          if (!answerChoice.querySelector('option[value="option:C"]')) throw Error('Troisième choix explicite absent');
          answerChoice.value = 'option:B'; answerChoice.dispatchEvent(new Event('change'));
          const answerText = document.querySelector('#decisionComposer textarea');
          if (answerText.readOnly || !answerText.value.includes('option B : Appel')) throw Error('Réponse choisie non préparée');
          answerText.value += ' Merci de détailler.'; answerText.dispatchEvent(new Event('input'));
          const editedReply = answerText.value;
          window.aiosTerminal.setDecisions(snapshot.agents);
          if (answerText.value !== editedReply) throw Error('Brouillon perdu à l’actualisation');
          document.querySelector('.transmit-decision').click();
          await waitFor(() => !document.querySelector('#decisionTransmit').disabled, 'Préparation de transmission');
          if (!document.querySelector('#decisionMessage').value.includes('decisions-operateur-aios/')) throw Error('Aperçu du message absent');
          document.querySelector('#decisionTransmit').click();
          await waitFor(() => !document.querySelector('#decisionReview').open, 'Message pour session existante');
          if (document.querySelector('#decisionComposer').hidden || !document.querySelector('#decisionCopyMessage')) throw Error('Message non préparé à côté du terminal');
          const preparedPicker = document.querySelector('#decisionComposer select');
          const replyEntry = [...preparedPicker.options].find(o => o.textContent === 'Quel canal de test ?');
          if (!replyEntry) throw Error('Réponse perdue en préparant un accord');
          preparedPicker.value = replyEntry.value; preparedPicker.dispatchEvent(new Event('change'));
          if (document.querySelector('#decisionComposer textarea').value !== editedReply) throw Error('Modification du brouillon perdue');
          const untouched = await window.aios.terminalState(existing.session.id);
          if (untouched.output.includes('Reçu local :')) throw Error('Message injecté dans la session existante');
          const agreementEntry = [...preparedPicker.options].find(o => !o.value.includes(':reply:'));
          if (!agreementEntry) throw Error('Accord absent du panneau');
          preparedPicker.value = agreementEntry.value; preparedPicker.dispatchEvent(new Event('change'));
          const agreementText = document.querySelector('#decisionComposer textarea');
          if (!agreementText.readOnly || !agreementText.value.includes('j’accepte la recommandation suivante') || !agreementText.value.includes('Reçu local :') || document.querySelector('#decisionCopyMessage').textContent !== 'Envoyer dans le terminal') throw Error('Accord non prêt à être envoyé');
          document.querySelector('#decisionCopyMessage').click();
          for (let n = 0; n < 80 && [...preparedPicker.options].some(o => !o.value.includes(':reply:')); n++) await new Promise(r => setTimeout(r, 30));
          await new Promise(r => setTimeout(r, 250));
          if ([...preparedPicker.options].some(o => !o.value.includes(':reply:'))) throw Error('Accord encore affiché après envoi');
          await window.aios.terminalStop(existing.session.id);
          document.querySelector('.transmit-decision').click();
          await waitFor(() => !document.querySelector('#decisionTransmit').disabled, 'Ouverture de transmission');
          document.querySelector('#decisionTransmit').click();
          await waitFor(() => !document.querySelector('#decisionReview').open, 'Nouveau CLI');
          const started = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (started.id === existing.session.id || started.mode !== 'decision') throw Error('Nouvelle session d’accord absente');
          await window.aios.terminalStop(started.id);
          const outside = await window.aios.transmitDecision('C:/hors-perimetre', 'a'.repeat(64), 'b'.repeat(64));
          if (outside.ok) throw Error('Transmission hors périmètre acceptée');
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { previewReadOnly: true, confirmed: true, persisted: true, outOfScopeDenied: true, existingSessionPrepared: true, agreementSent: true, newSessionStarted: true, companionRenamed: true, nameReset: true, liveTerminalRenamed: true, updateFromCompanionSettings: true, replyOptions: 3, editableReplyPreserved: true };
        })()`);
        terminals.write = writeBeforeAgreement;
        const agreementPaste = agreementWrites[0] || '';
        if (agreementWrites.length !== 1 || !agreementPaste.startsWith('\x1b[200~') || !agreementPaste.includes('j’accepte la recommandation suivante : Choisir lundi pour préparer.') || !agreementPaste.includes('Reçu local :') || !agreementPaste.endsWith('\x1b[201~\r')) throw Error('Accord non écrit dans le terminal');
        if (!lastDecisionPrompt?.includes('ai-memory/decisions-operateur-aios/')) throw Error('Message non transmis comme prompt initial');
        if (await readFile(path.join(approvalMemory, 'report.md'), 'utf8') !== approvalText) throw Error('Source modifiée par l’accord');
        if (await readFile(path.join(approvalMemory, 'VERSION.md'), 'utf8') !== approvalVersion) throw Error('Le CLI simulé a modifié la version');
        console.log('AIOS_APPROVAL ' + JSON.stringify(approvalReport));
        const mistakeText = '## M065 : Erreur simulée\nStatut : ouverte\nRecommandation : Vérifier les preuves avant de qualifier.\n\n## M066 : Sans recommandation\nStatut : ouverte\nRègle générée : R159.\n';
        await writeFile(path.join(approvalMemory, 'mistakes.md'), mistakeText);
        const mistakeReport = await window.webContents.executeJavaScript(`(async () => {
          const waitFor = async (test, label) => { for (let n = 0; !test(); n++) { if (n > 150) throw Error(label); await new Promise(r => setTimeout(r, 30)); } };
          await window.aios.saveRoots([${JSON.stringify(smokeDirectory)}]); snapshot = await window.aios.snapshot(); go('interventions');
          let agent = snapshot.agents[0], item = agent.items.find(i => i.sourceId === 'M065');
          source(agent, 'mistakes.md', item.line);
          if (!document.querySelector('#source').open || !document.querySelector('#sourceRecommendation').textContent.includes(item.recommendation)) throw Error('Recommandation absente de la modale');
          document.querySelector('#sourceAcceptRecommendation').click();
          if (document.querySelector('#source').open) throw Error('Visionneuse encore superposée à l’accord');
          for (let n = 0; document.querySelector('#decisionTransmit').disabled; n++) { if (n > 150) throw Error('Prévisualisation de l’erreur absente : ' + document.querySelector('#decisionFeedback').textContent + ' | ' + document.querySelector('#decisionContent').textContent.slice(0, 240)); await new Promise(r => setTimeout(r, 30)); }
          document.querySelector('#decisionTransmit').click();
          await waitFor(() => !document.querySelector('#decisionReview').open, 'Accord de l’erreur non transmis');
          const session = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (!session.running || session.mode !== 'decision') throw Error('CLI non ouvert pour la recommandation de l’erreur');
          await window.aios.terminalStop(session.id);
          snapshot = await window.aios.snapshot(); agent = snapshot.agents[0]; item = agent.items.find(i => i.sourceId === 'M065');
          source(agent, 'mistakes.md', item.line);
          if (!document.querySelector('#sourceAcceptRecommendation').textContent.includes('Transmettre l’accord')) throw Error('Accord existant non retrouvé');
          document.querySelector('#source').close();
          const absent = agent.items.find(i => i.title.startsWith('M066')); source(agent, 'mistakes.md', absent.line);
          if (document.querySelector('#sourceAcceptRecommendation')) throw Error('Recommandation inventée ou bouton précédent conservé');
          document.querySelector('#source').close();
          const plain = [...document.querySelectorAll('article.decision-item')].find(row => row.textContent.includes('M066'));
          const covered = [...document.querySelectorAll('article.decision-item')].find(row => row.textContent.includes('M065'));
          if (!plain?.querySelector('.mistake-analysis')) throw Error('Analyse absente pour une erreur sans recommandation');
          if (covered?.querySelector('.mistake-analysis')) throw Error('Analyse proposée alors qu’une recommandation existe');
          plain.querySelector('.mistake-analysis').click();
          await waitFor(() => document.querySelector('#mistakeAnalysisPrompt')?.value.includes('M066') && document.querySelector('#mistakeAnalysisPrompt').value.includes('R159') && !document.querySelector('#mistakeAnalysisStart').disabled, 'Demande d’analyse absente');
          document.querySelector('#mistakeAnalysisStart').click();
          await waitFor(() => window.aiosTerminal.activeSession(), 'CLI d’analyse absent');
          const analysis = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (!analysis.running || analysis.mode !== 'mistake') throw Error('Session d’analyse absente');
          await window.aios.terminalStop(analysis.id);
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { modalRecommendation: true, acceptedAndTransmitted: true, existingReceipt: true, noInventedRecommendation: true };
        })()`);
        if (!lastMistakePrompt?.includes('## M066') || !lastMistakePrompt.includes('R159') || !lastMistakePrompt.includes('Sans aucune écriture')) throw Error('Analyse non transmise comme prompt initial');
        if (await readFile(path.join(approvalMemory, 'mistakes.md'), 'utf8') !== mistakeText) throw Error('Fichier des erreurs modifié');
        console.log('AIOS_MISTAKE_APPROVAL ' + JSON.stringify(mistakeReport));
        await writeFile(path.join(approvalMemory, 'VERSION.md'), approvalVersion.replace('0.40.0', '0.41.0'));
        await window.webContents.executeJavaScript(`(async () => {
          for (let n = 0; busy; n++) { if (n > 150) throw Error('Lecture précédente non terminée'); await new Promise(r => setTimeout(r, 30)); }
          await window.aios.saveRoots([${JSON.stringify(smokeDirectory)}]);
          await load(); go('desktop');
          if (document.querySelector('.agent-card .update-spinner') || updateProgress.has(snapshot.agents[0].path)) throw Error('Indicateur conservé après relecture de la version cible');
          if (JSON.parse(localStorage.getItem('aios.update-progress.v1')).some(([p]) => p === snapshot.agents[0].path)) throw Error('Suivi terminé non effacé du stockage');
          const care = snapshot.doctor.find(a => a.agentPath === snapshot.agents[0].path);
          if (!care?.events.some(e => e.type === 'post-update' && e.target === '0.41.0') || care.pendingUpdate) throw Error('Contrôle après mise à jour absent');
          go('health', snapshot.agents[0].path);
          const history = document.querySelector('.doctor-care');
          if (!history?.textContent.includes('Contrôle après mise à jour')) throw Error('Dossier de soins non affiché');
          history.open = true; document.querySelector('.doctor-note').click();
          document.querySelector('#doctorAgreement textarea').value = 'Validation simulée : restaurer le README uniquement.';
          document.querySelector('#doctorAgreement button:last-child').click();
          for (let n = 0; document.querySelector('#doctorAgreement') || busy; n++) { if (n > 150) throw Error('Validation non enregistrée'); await new Promise(r => setTimeout(r, 30)); }
          await load();
          if (!snapshot.doctor.find(a => a.agentPath === snapshot.agents[0].path)?.events.some(e => e.type === 'operator-validation')) throw Error('Déclaration perdue');
          const outside = await window.aios.recordDoctorAgreement('C:/hors-perimetre', 'Test'); if (outside.ok) throw Error('Validation hors périmètre acceptée');
          go('desktop');
        })()`);
        console.log('AIOS_DOCTOR_CARE ' + JSON.stringify({ postUpdateCheck: true, careHistory: true, operatorDeclaration: true, outsideDenied: true }));
        await window.webContents.executeJavaScript(`(async () => {
          await window.aios.saveRoots([${JSON.stringify(smokeDirectory)}]); snapshot = await window.aios.snapshot(); go('desktop', snapshot.agents[0].path);
          document.querySelector('#companionCog').click();
          if (document.querySelector('#companionUpdateButton') || !document.querySelector('#companionUpdate').textContent.includes('À jour')) throw Error('Mise à jour proposée pour une version courante');
          document.querySelector('#companionSettings').close();
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
        })()`);
        console.log('AIOS_COMPANION_UPDATE ' + JSON.stringify({ settingsLaunch: true, hiddenWhenCurrent: true }));
        const beforeDoctor = (await readdir(approvalMemory)).sort();
        await window.webContents.executeJavaScript(`(async () => {
          await window.aios.saveRoots([${JSON.stringify(smokeDirectory)}]); snapshot = await window.aios.snapshot(); go('health', snapshot.agents[0].path);
          const action = [...document.querySelectorAll('.health-finding')].find(c => c.textContent.includes('README.md'))?.querySelector('.health-repair');
          if (!action) throw Error('Action de correctif absente'); action.click();
          for (let n = 0; document.querySelector('#healthRepairStart').disabled; n++) { if (n > 150) throw Error(document.querySelector('#healthRepairFeedback').textContent); await new Promise(r => setTimeout(r, 30)); }
          if (window.aiosTerminal.activeSession()) throw Error('CLI ouvert avant confirmation');
        })()`);
        if (lastHealthPrompt) throw Error('Demande de correctif envoyée avant confirmation');
        const doctorRepairReport = await window.webContents.executeJavaScript(`(async () => {
          const waitFor = async (test, label) => { for (let n = 0; !test(); n++) { if (n > 150) throw Error(label); await new Promise(r => setTimeout(r, 30)); } };
          document.querySelector('#healthRepairStart').click();
          await waitFor(() => !document.querySelector('#healthRepair'), 'CLI Docteur non ouvert');
          const first = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (!first.running || first.mode !== 'health' || first.directory !== snapshot.agents[0].path) throw Error('Mauvais terminal de correctif');
          const action = [...document.querySelectorAll('.health-finding')].find(c => c.textContent.includes('README.md')).querySelector('.health-repair');
          action.click(); await waitFor(() => !document.querySelector('#healthRepairStart').disabled, 'Seconde prévisualisation absente');
          document.querySelector('#healthRepairStart').click();
          await waitFor(() => !document.querySelector('#healthRepairCopy').hidden, 'Session existante non réutilisée');
          if (window.aiosTerminal.activeSession().id !== first.id || (await window.aios.terminalState(first.id)).output.includes('Examine cette anomalie')) throw Error('Injection dans le terminal existant');
          document.querySelector('#healthRepair button').click();
          const outside = await window.aios.previewHealthRepair('C:/hors-perimetre', 'test'); if (outside.ok) throw Error('Agent hors périmètre accepté');
          await window.aios.terminalStop(first.id);
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { previewBeforeLaunch: true, contextualCli: true, existingSessionPrepared: true, outsideDenied: true };
        })()`);
        if (!lastHealthPrompt?.includes('README.md') || !lastHealthPrompt.includes('accord explicite')) throw Error('Prompt de correctif incomplet');
        if (JSON.stringify((await readdir(approvalMemory)).sort()) !== JSON.stringify(beforeDoctor)) throw Error('Docteur a écrit dans la mémoire');
        console.log('AIOS_HEALTH_REPAIR ' + JSON.stringify(doctorRepairReport));
        if (!Object.values((await loadConfig(configFile, roots)).agentDisplayNames).includes('Amandine')) throw Error('Nom personnalisé absent du fichier de configuration');
        const creationParc = path.join(smokeDirectory, 'parc-creation'), creationAutre = path.join(smokeDirectory, 'autre-creation'), creationSource = path.join(smokeDirectory, 'gabarit-source');
        await mkdir(path.join(creationSource, 'template'), { recursive: true });
        await mkdir(path.join(creationSource, 'entrees'), { recursive: true });
        await mkdir(path.join(creationSource, '.git'), { recursive: true });
        await writeFile(path.join(creationSource, 'template', 'VERSION.md'), '| Version courante | <à remplir> |\n\n[fin de VERSION.md]\n');
        await writeFile(path.join(creationSource, 'template', 'NOYAU-instructions-projet.md'), 'noyau\n');
        await writeFile(path.join(creationSource, 'template', 'equipe.md'), 'coordination\n');
        await writeFile(path.join(creationSource, '.git', 'config'), 'secret\n');
        for (const file of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', 'README.md']) await writeFile(path.join(creationSource, 'entrees', file), file);
        await mkdir(creationParc); await mkdir(creationAutre);
        const creationReport = await window.webContents.executeJavaScript(`(async () => {
          const waitFor = async (test, label) => { for (let n = 0; !test(); n++) { if (n > 150) throw Error(label); await new Promise(r => setTimeout(r, 30)); } };
          const parc = ${JSON.stringify(creationParc)}, autre = ${JSON.stringify(creationAutre)};
          await window.aios.saveRoots([parc]); snapshot = await window.aios.snapshot(); go('desktop');
          document.querySelector('#newCompanion').click();
          const single = [...document.querySelectorAll('#companionCreate input[name="companionRoot"]')];
          if (single.length !== 1 || !single[0].checked || !document.querySelector('#companionCreateConfirm').disabled) throw Error('Emplacement unique non proposé');
          document.querySelector('#companionCreate').close();
          await window.aios.saveRoots([parc, autre]); snapshot = await window.aios.snapshot(); go('desktop');
          document.querySelector('#newCompanion').click();
          const choice = [...document.querySelectorAll('#companionCreate input[name="companionRoot"]')];
          if (choice.length !== 2 || choice.some(input => input.checked) || !document.querySelector('#companionCreateConfirm').disabled) throw Error('Emplacement précoché');
          const target = choice.find(input => input.value.toLowerCase().endsWith('autre-creation'));
          if (!target) throw Error('Second emplacement absent');
          target.click();
          const folder = document.querySelector('#companionFolderName');
          folder.value = 'Neuf'; folder.dispatchEvent(new Event('input'));
          document.querySelector('#newCompanionDisplayName').value = 'Camille';
          const destination = document.querySelector('#companionDestination').textContent;
          if (!destination.includes('Neuf') || !destination.toLowerCase().includes('autre-creation')) throw Error('Chemin de destination absent');
          if (document.querySelector('#companionCreateConfirm').disabled) throw Error('Création inactive');
          document.querySelector('#companionCreateConfirm').click();
          for (let n = 0; !snapshot.agents.some(agent => agent.name === 'Camille'); n++) {
            if (n > 150) throw Error(document.querySelector('#companionCreateFeedback').textContent || 'Compagnon non créé');
            await new Promise(r => setTimeout(r, 30));
          }
          if (document.querySelector('#companionCreate').open || !document.querySelector('#startNewCompanion')) throw Error('Fiche du nouveau compagnon absente');
          document.querySelector('#startNewCompanion').click();
          await waitFor(() => window.aiosTerminal.activeSession(), 'CLI de création absent');
          const created = await window.aios.terminalState(window.aiosTerminal.activeSession().id);
          if (!created.running || created.mode !== 'create') throw Error('Session de création absente');
          await window.aios.terminalStop(created.id);
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { singleRootSelected: true, choiceRequired: true, created: true, started: true };
        })()`);
        await readFile(path.join(creationAutre, 'Neuf', 'CLAUDE.md'));
        await readFile(path.join(creationAutre, 'Neuf', 'ai-memory', 'NOYAU-instructions-projet.md'));
        if (await readFile(path.join(creationAutre, 'Neuf', 'ai-memory', 'equipe.md'), 'utf8').catch(e => e.code) !== 'ENOENT') throw Error('Équipe installée sur un compagnon neuf');
        if (await readFile(path.join(creationAutre, 'Neuf', '.git', 'config'), 'utf8').catch(e => e.code) !== 'ENOENT') throw Error('Dépôt git copié dans le compagnon');
        if (!lastCreatePrompt?.includes('0.41.0') || !lastCreatePrompt.includes('accord explicite')) throw Error('Première consigne absente');
        if (!Object.values((await loadConfig(configFile, roots)).agentDisplayNames).includes('Camille')) throw Error('Nom affiché non enregistré');
        console.log('AIOS_COMPANION_CREATE ' + JSON.stringify(creationReport));
        const scheduleReport = await window.webContents.executeJavaScript(`(() => {
          const original = snapshot;
          const agent = { path: 'C:\\\\Compagnons\\\\Vincent', name: 'Vincent', folderName: 'Vincent', items: [], texts: {}, issues: [], competencies: [], metadata: {}, schedules: [], schedulesNote: '' };
          try {
            snapshot = { ...original, agents: [agent] };
            go('desktop', agent.path);
            const empty = document.querySelector('#agentSchedules');
            if (!empty || empty.hidden || !empty.textContent.includes('Aucune tâche planifiée lisible sur ce PC')) throw Error('Absence de tâche non affichée');
            if (empty.querySelector('button')) throw Error('Action proposée sur une tâche');
            agent.schedules = [{ host: 'Codex', name: 'Suivi de test', schedule: 'Toutes les 5 minutes', state: 'Active', detail: '', lastRun: '', targets: [agent.path] }, { host: 'Claude', name: 'Revue du matin', schedule: 'Tous les jours à 8 h', state: 'Partie dans le cloud', detail: 'Copie locale arrêtée. La suite active n’est pas lisible depuis ce PC.', lastRun: '23 septembre 2026 à 09:28', targets: ['C:\\\\Ailleurs\\\\Revue'] }];
            render();
            const section = document.querySelector('#agentSchedules');
            const text = section.textContent;
            if (!text.includes('Suivi de test') || !text.includes('Toutes les 5 minutes') || !text.includes('Revue du matin') || !text.includes('Copie locale arrêtée') || !text.includes('C:\\\\Ailleurs\\\\Revue') || !text.includes('Dernier passage : 23 septembre 2026 à 09:28')) throw Error('Tâches non affichées');
            if (section.querySelector('button')) throw Error('Action proposée sur une tâche');
            go('desktop');
            if (!document.querySelector('#agentSchedules').hidden) throw Error('Tâches affichées sans compagnon');
            return { listed: true, readOnly: true };
          } finally { snapshot = original; go('desktop'); }
        })()`);
        console.log('AIOS_SCHEDULES ' + JSON.stringify(scheduleReport));
        const cleanupRoots = ['terminal-cleanup-A', 'terminal-cleanup-B'].map(name => path.join(smokeDirectory, name));
        for (const root of cleanupRoots) { await mkdir(path.join(root, 'ai-memory'), { recursive: true }); await writeFile(path.join(root, 'ai-memory', 'operational-state.md'), '# Test de fermeture\n'); }
        const closureInputs = [], normalWrite = terminals.write.bind(terminals);
        terminals.write = (id, data) => {
          if (data.startsWith('Clôture cette session selon les consignes')) { closureInputs.push({ id, data }); return; }
          return normalWrite(id, data);
        };
        const cleanupReport = await window.webContents.executeJavaScript(`(async () => {
          const closeWithConfirmation = async id => {
            document.querySelector('#terminalStop').click();
            await waitFor(() => document.querySelector('#terminalStop').textContent.includes('Finaliser'), 'Demande de clôture non envoyée');
            if (document.querySelector('#terminalClosure').hidden === false || !(await window.aios.terminalState(id)).running) throw Error('Terminal arrêté ou panneau ouvert avant le compte rendu');
            document.querySelector('#terminalStop').click();
            const finish = document.querySelector('#terminalClosureStop');
            if (document.querySelector('#terminalClosure').hidden || !finish.disabled) throw Error('Arrêt sans confirmation de la clôture');
            const finished = document.querySelector('#terminalClosureFinished'); finished.checked = true; finished.dispatchEvent(new Event('change'));
            finish.click();
          };
          const waitFor = async (check, label) => { for (let i = 0; i < 150; i++) { if (check()) return; await new Promise(r => setTimeout(r, 30)); } throw Error(label); };
          const saved = await window.aios.saveRoots(${JSON.stringify(cleanupRoots)}); if (!saved.ok) throw Error(saved.error);
          snapshot = await window.aios.snapshot(); go('interventions');
          if (document.querySelectorAll('#terminalTabs button').length) throw Error('Anciennes sessions terminées encore affichées');
          await window.aios.saveTool('claude'); const first = await window.aios.openClaude(snapshot.agents[0].path);
          await window.aios.saveTool('codex'); const second = await window.aios.openClaude(snapshot.agents[1].path);
          if (!first.ok || !second.ok) throw Error('Ouverture des sessions de fermeture impossible');
          await window.aiosTerminal.open(first.session); await window.aiosTerminal.open(second.session);
          if (document.querySelectorAll('#terminalTabs button').length !== 2) throw Error('Deux onglets attendus');
          const dots = () => [...document.querySelectorAll('.terminal-open-dot')];
          if (dots().length !== 2 || !dots().some(d => d.title.includes('Claude CLI')) || !dots().some(d => d.title.includes('Codex CLI'))) throw Error('Pastilles Claude/Codex absentes');
          document.querySelector('#terminalHide').click(); go('files');
          if (dots().length !== 2 || !document.querySelector('#terminalDock').hidden) throw Error('Pastilles perdues avec un terminal masqué ou la navigation');
          document.querySelector('#terminalReopen').click();
          await closeWithConfirmation(second.session.id);
          await waitFor(() => document.querySelectorAll('#terminalTabs button').length === 1, 'Onglet arrêté non retiré');
          if (window.aiosTerminal.activeSession()?.id !== first.session.id || document.querySelector('#terminalDock').hidden) throw Error('Session restante non sélectionnée');
          if (dots().length !== 1 || !dots()[0].title.includes('Claude CLI')) throw Error('Pastille de la session arrêtée encore affichée');
          const replacement = await window.aios.openClaude(snapshot.agents[1].path); if (!replacement.ok) throw Error(replacement.error);
          await window.aiosTerminal.open(replacement.session);
          await window.aios.terminalInput(first.session.id, 'exit\\r');
          await waitFor(() => document.querySelectorAll('#terminalTabs button').length === 1, 'Sortie naturelle non retirée');
          if (window.aiosTerminal.activeSession()?.id !== replacement.session.id) throw Error('Fermeture en arrière-plan a changé la session active');
          if (dots().length !== 1 || !dots()[0].title.includes('Codex CLI')) throw Error('Pastille non retirée après sortie naturelle');
          document.querySelector('#terminalExpand').click();
          await closeWithConfirmation(replacement.session.id);
          await waitFor(() => document.querySelector('#terminalDock').hidden, 'Dernier terminal encore affiché');
          if (!document.querySelector('#terminalReopen').hidden || document.querySelector('main').classList.contains('terminal-max') || window.aiosTerminal.activeSession() || document.querySelectorAll('#terminalTabs button').length) throw Error('État de terminal vide incomplet');
          await new Promise(r => setTimeout(r, 100));
          if (document.querySelectorAll('#terminalTabs button').length) throw Error('Onglet terminé réapparu');
          if (dots().length) throw Error('Pastille affichée sans terminal ouvert');
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { stoppedTabRemoved: true, remainingSelected: true, backgroundExitRemoved: true, lastSessionHidden: true, expandedReset: true, sidebarIndicators: true, hiddenPanelIndicators: true, claudeAndCodex: true };
        })()`);
        terminals.write = normalWrite;
        if (closureInputs.length !== 2 || closureInputs.some(input => !input.data.endsWith('\r') || !input.data.includes('sauvegarde les informations utiles')) || closureInputs[0].id === closureInputs[1].id) throw Error('Demandes de clôture incorrectes ou dupliquées');
        cleanupReport.closureBeforeStop = true;
        console.log('AIOS_TERMINAL_CLEANUP ' + JSON.stringify(cleanupReport));
        clipboard.writeText = clipboardWriteText;
        if (clipboardWrites.length) throw Error('Presse-papiers modifié par un envoi dans le terminal');
        console.log('AIOS_SEND_NO_CLIPBOARD ' + JSON.stringify({ agreementReplyClosure: true, clipboardWrites: 0 }));
        const screenshotDir = path.join(process.cwd(), '.local');
        await mkdir(screenshotDir, { recursive: true });
        window.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        await writeFile(path.join(screenshotDir, 'settings-preview.png'), (await window.webContents.capturePage()).toPNG());
        await writeFile(path.join(screenshotDir, 'theme-light-preview.png'), (await window.webContents.capturePage()).toPNG());
        terminals.dispose(); await new Promise(resolve => setTimeout(resolve, 1200)); app.exit(0);
      } catch (e) { terminals.dispose(); console.error(e); app.exit(1); }
    });
    setTimeout(() => { console.error('Smoke test expiré'); app.exit(1); }, 60000).unref();
  }
  await window.loadFile(path.join(base, 'public', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(createWindow).catch(e => { console.error(e); if (!smoke) dialog.showErrorBox('AIOS — démarrage impossible', e.message); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
