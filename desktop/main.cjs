const { app, BrowserWindow, ipcMain, dialog, nativeTheme } = require('electron');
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
  const { discover, parseVersion } = await import('../lib.mjs');
  const { loadConfig, saveConfig, saveTheme, savePreferredTool } = await import('../config.mjs');
  const { createToolDetector } = await import('../cli-tools.mjs');
  const checkTools = smoke ? async () => [{ id: 'claude', name: 'Claude CLI', supported: true, available: true, detected: true, version: 'Test' }, { id: 'codex', name: 'Codex CLI', supported: true, available: true, detected: true, version: 'Test' }] : createToolDetector();
  const { TerminalSessions } = await import('../pty-sessions.mjs');
  const { UPDATE_PROMPT } = await import('../update.mjs');
  const { createReleaseChecker, updateStatus } = await import('../releases.mjs');
  const checkRelease = smoke ? async () => ({ version: '0.41.0', checkedAt: new Date().toISOString(), error: null }) : createReleaseChecker();
  // Packaged builds keep machine-specific configuration outside the application.
  const configFile = smoke ? path.join(app.getPath('userData'), `config-test-${process.pid}.json`) : app.isPackaged ? path.join(app.getPath('userData'), 'config.local.json') : path.join(base, 'config.local.json');
  const smokeDirectory = smoke ? await mkdtemp(path.join(os.tmpdir(), 'aios-directory-picker-')) : null;
  const terminals = new TerminalSessions(message => {
    if (window && !window.isDestroyed()) window.webContents.send('aios:terminal-event', message);
  }, smoke ? async () => ({ executable: path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoLogo', '-NoProfile', '-NoExit'], options: { cwd: smokeDirectory, env: process.env } }) : null);
  let { roots, theme, preferredTool } = await loadConfig(configFile, [path.join(os.homedir(), 'Claude'), path.join(os.homedir(), 'Codex')]);
  nativeTheme.themeSource = theme;
  const checkSender = event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw Error('Origine refusée');
  };
  let saving = false;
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
  let knownAgents = new Map();
  const { previewDecision, acceptDecision } = await import('../decision-receipts.mjs');
  for (const [channel, operation] of [['aios:preview-decision', previewDecision], ['aios:accept-decision', acceptDecision]]) {
    ipcMain.handle(channel, async (event, directory, key, revision) => {
      checkSender(event);
      try {
        if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Agent hors du périmètre parcouru.');
        const agent = knownAgents.get(path.resolve(directory).toLowerCase());
        if (!agent) throw Error('Agent hors du périmètre parcouru.');
        return { ok: true, decision: await operation(agent.path, key, revision) };
      } catch (e) { return { ok: false, error: e.message }; }
    });
  }
  let openingClaude = false;
  let lastSmokeLaunch = null;
  ipcMain.handle('aios:open-claude', async (event, directory, mode = 'session') => {
    checkSender(event);
    if (openingClaude) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    openingClaude = true;
    try {
      if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw Error('Dossier invalide.');
      if (!['session', 'update'].includes(mode)) throw Error('Action non reconnue.');
      const agent = knownAgents.get(path.resolve(directory).toLowerCase());
      if (!agent) throw Error('Cet agent ne fait plus partie des répertoires parcourus. Actualisez la vue.');
      if (mode === 'update') {
        const installed = parseVersion(await readFile(path.join(agent.path, 'ai-memory', 'VERSION.md'), 'utf8'));
        if (updateStatus(installed, await checkRelease()) !== 'available') throw Error('Aucune version plus récente confirmée pour cet agent. Actualisez la vue.');
      }
      const tools = await checkTools();
      const chosen = preferredTool || tools.find(t => t.available && t.supported)?.id;
      if (!tools.some(t => t.id === chosen && t.available && t.supported)) throw Error('Choisissez un CLI disponible dans Réglages.');
      const session = await terminals.start(agent, mode, mode === 'update' ? UPDATE_PROMPT : '', chosen);
      if (smoke) lastSmokeLaunch = { directory: agent.path, mode, prompt: mode === 'update' ? UPDATE_PROMPT : '' };
      return { ok: true, session };
    } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'Le dossier ou le terminal n’est plus accessible.' : e.message }; }
    finally { openingClaude = false; }
  });
  ipcMain.handle('aios:terminal-state', (event, id) => { checkSender(event); return terminals.state(id); });
  ipcMain.handle('aios:terminal-input', (event, id, data) => { checkSender(event); terminals.write(id, data); });
  ipcMain.handle('aios:terminal-resize', (event, id, cols, rows) => { checkSender(event); terminals.resize(id, cols, rows); });
  ipcMain.handle('aios:terminal-stop', (event, id) => { checkSender(event); terminals.stop(id); });
  ipcMain.handle('aios:choose-directory', async event => {
    checkSender(event);
    if (smoke) return [smokeDirectory];
    const result = await dialog.showOpenDialog(window, { title: 'Choisir un répertoire à parcourir', properties: ['openDirectory', 'multiSelections'], buttonLabel: 'Choisir' });
    return result.canceled ? [] : result.filePaths;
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
  ipcMain.handle('aios:snapshot', (event, forceRelease = false) => {
    checkSender(event);
    if (!pending) {
      const scannedRoots = roots;
      const scan = Promise.all([discover([...roots]), checkRelease(forceRelease === true), checkTools(forceRelease === true)]).then(([data, release, tools]) => {
        data.release = release;
        data.tools = tools; data.preferredTool = preferredTool || tools.find(t => t.available && t.supported)?.id || null;
        data.agents.forEach(agent => { agent.updateStatus = updateStatus(agent.version, release); });
        if (roots === scannedRoots) knownAgents = new Map(data.agents.map(a => [path.resolve(a.path).toLowerCase(), a]));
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
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), additionalArguments: [`--aios-theme=${theme}`], contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.once('ready-to-show', () => { if (!smoke) window.show(); });
  window.setMenuBarVisibility(false);
  let closing = false, confirmingClose = false;
  window.on('close', event => {
    if (closing || smoke || !terminals.running) { terminals.dispose(); return; }
    event.preventDefault();
    if (confirmingClose) return;
    confirmingClose = true;
    dialog.showMessageBox(window, { type: 'question', title: 'Sessions en cours', message: 'Quitter AIOS et arrêter les sessions de terminal en cours ?', buttons: ['Rester dans AIOS', 'Arrêter les sessions et quitter'], defaultId: 0, cancelId: 0 }).then(({ response }) => {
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
          while (document.querySelectorAll('.agent-card').length !== data.agents.length || !document.querySelector('#navigation button')) await new Promise(r => setTimeout(r, 50));
          return { agents: data.agents.length, cards: document.querySelectorAll('.agent-card').length, modules: document.querySelectorAll('#navigation button').length, bridge: typeof window.aios.snapshot, nodeInRenderer: typeof require, title: document.title };
        })()`);
        console.log('AIOS_SMOKE ' + JSON.stringify(report));
        if (report.nodeInRenderer !== 'undefined' || report.bridge !== 'function') throw Error('Isolation invalide');
        if (report.cards !== report.agents || report.modules !== 9) throw Error('Interface incomplète');
        const updateReport = await window.webContents.executeJavaScript(`(async () => {
          const versions = document.querySelectorAll('.version-label').length;
          const button = document.querySelector('.update-companion');
          if (!button) return { versions, skipped: true };
          button.click();
          while (document.querySelector('.update-companion').disabled) await new Promise(r => setTimeout(r, 50));
          if (!document.querySelector('.update-message[role="status"]')) throw Error('Retour de mise à jour absent');
          if (document.querySelector('#heading').textContent !== 'Bureau des compagnons') throw Error('Le bouton de mise à jour a ouvert la fiche');
          return { versions, simulatedLaunch: true };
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
          if (!state.output.includes('AIOS_PTY_ROUNDTRIP')) throw Error('Pas de retour PTY');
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
            snapshot = { ...original, missions: { groups: [{ coordinatorPath: pilot.path, sourcePaths: [pilot.path, member.path], members: [{ name: 'Exécutant de test', targetPath: member.path, status: 'confirmed' }] }], unlinked: [], unresolved: [] } };
            go('missions');
            if (!document.querySelector('.coordinator-node').textContent.includes('PILOTE') || document.querySelectorAll('.coord-member').length !== 1) throw Error('Schéma Missions incomplet');
            return { pilot: true, executor: true, sources: document.querySelectorAll('.skills-source').length };
          } finally { snapshot = original; go('desktop', original.agents[0].path); }
        })()`);
        console.log('AIOS_MISSIONS ' + JSON.stringify(missionsReport));
        const breadcrumbReport = await window.webContents.executeJavaScript(`(() => {
          const crumbs = document.querySelectorAll('#breadcrumb button');
          crumbs[crumbs.length - 1].click();
          if (document.querySelector('#heading').textContent !== 'Bureau des compagnons') throw Error('Retour au bureau incorrect');
          [...document.querySelectorAll('#navigation button')].find(b => b.textContent.includes('Réglages')).click();
          document.querySelector('#breadcrumb button').click();
          if (document.querySelector('#heading').textContent !== 'Bureau des compagnons') throw Error('Retour à l’espace personnel incorrect');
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
        const approvalText = '## En attente d’une décision\n| # | Sujet | Ce qui manque pour trancher | Recommandation |\n|---|---|---|---|\n| 1 | Date de test ? | Accord | Choisir lundi pour préparer. |\n';
        await writeFile(path.join(approvalMemory, 'report.md'), approvalText);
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
        if ((await readdir(approvalMemory)).length !== 1) throw Error('La prévisualisation a écrit dans la mémoire');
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
          await window.aios.saveRoots([]); snapshot = await window.aios.snapshot(); go('settings');
          return { previewReadOnly: true, confirmed: true, persisted: true, outOfScopeDenied: true };
        })()`);
        if (await readFile(path.join(approvalMemory, 'report.md'), 'utf8') !== approvalText) throw Error('Source modifiée par l’accord');
        console.log('AIOS_APPROVAL ' + JSON.stringify(approvalReport));
        const screenshotDir = path.join(process.cwd(), '.local');
        await mkdir(screenshotDir, { recursive: true });
        window.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        await writeFile(path.join(screenshotDir, 'settings-preview.png'), (await window.webContents.capturePage()).toPNG());
        await writeFile(path.join(screenshotDir, 'theme-light-preview.png'), (await window.webContents.capturePage()).toPNG());
        terminals.dispose(); await new Promise(resolve => setTimeout(resolve, 1200)); app.exit(0);
      } catch (e) { terminals.dispose(); console.error(e); app.exit(1); }
    });
    setTimeout(() => { console.error('Smoke test expiré'); app.exit(1); }, 45000).unref();
  }
  await window.loadFile(path.join(base, 'public', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(createWindow).catch(e => { console.error(e); if (!smoke) dialog.showErrorBox('AIOS — démarrage impossible', e.message); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
