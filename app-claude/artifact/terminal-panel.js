(() => {
  if (!window.aios?.terminalState) return;
  const main = document.querySelector('main');
  const dock = document.createElement('section'); dock.id = 'terminalDock'; dock.hidden = true;
  dock.setAttribute('aria-label', 'Terminal IA');
  const header = document.createElement('div'); header.className = 'terminal-header';
  const title = document.createElement('strong'); title.textContent = 'TERMINAL IA';
  const tabs = document.createElement('div'); tabs.id = 'terminalTabs';
  const status = document.createElement('span'); status.id = 'terminalStatus'; status.setAttribute('role', 'status');
  let replyDecisions = [], replyPreparing = false;
  const replyPicker = document.createElement('select'); replyPicker.id = 'terminalDecisionChoice'; replyPicker.hidden = true; replyPicker.setAttribute('aria-label', 'Répondre à une décision de cet agent');
  const control = (text, id, action) => { const b = document.createElement('button'); b.textContent = text; b.id = id; b.onclick = action; return b; };
  const sessions = new Map(), early = new Map(), closed = new Set(); let active = null;
  const fit = () => {
    if (dock.hidden || !active) return;
    const s = sessions.get(active); if (!s) return;
    try { s.fit.fit(); } catch { /* waiting for a visible layout */ }
  };
  const stop = control('Clôturer la session', 'terminalStop', () => { void requestClosure(); });
  const closure = document.createElement('section'); closure.id = 'terminalClosure'; closure.className = 'decision-composer'; closure.hidden = true;
  const closureText = document.createElement('p'); closureText.textContent = 'La demande est déjà dans le terminal. Attendez le compte rendu, puis confirmez avant d’arrêter. AIOS ne peut pas vérifier que l’agent a terminé ses sauvegardes.';
  const finished = document.createElement('input'); finished.type = 'checkbox'; finished.id = 'terminalClosureFinished';
  const finishedLabel = document.createElement('label'); finishedLabel.append(finished, ' J’ai vérifié le compte rendu : la clôture et les sauvegardes sont terminées.');
  const closureStatus = document.createElement('p'); closureStatus.setAttribute('role', 'status');
  async function requestClosure() {
    const s = sessions.get(active); if (!s?.running || s.closureBusy) return;
    if (s.mode === 'install') { await window.aios.terminalStop(s.id).catch(() => {}); return; }
    if (s.closureRequested) {
      closure.dataset.sessionId = s.id; closure.hidden = false; finished.checked = false;
      closureStatus.textContent = 'Demande déjà envoyée dans le terminal. Vérifiez le compte rendu avant d’arrêter.';
      renderClosure(); fit(); return;
    }
    s.closureBusy = true; stop.disabled = true;
    try {
      // The closure text is built and written by the main process (transmissions.mjs).
      const result = await window.aios.sendTransmission('closure', s.id);
      if (!result.ok) throw Error(result.error);
      s.closureRequested = true;
      status.textContent = 'Demande de clôture envoyée dans le terminal.';
    } catch { status.textContent = 'Envoi non confirmé. Vérifiez le terminal avant de réessayer.'; }
    finally { s.closureBusy = false; refresh(); fit(); sessions.get(active)?.term.focus(); }
  }
  const finishClosure = control('Arrêter le terminal après clôture', 'terminalClosureStop', async () => {
    const s = sessions.get(closure.dataset.sessionId);
    if (!s?.running || s.id !== active || !s.closureRequested || !finished.checked || s.closureBusy) return;
    s.closureBusy = true; renderClosure();
    try { await window.aios.terminalStop(s.id); closeSession(s.id); }
    catch { if (closure.dataset.sessionId === s.id) closureStatus.textContent = 'Impossible d’arrêter le terminal. Vous pouvez réessayer.'; }
    finally { s.closureBusy = false; renderClosure(); }
  });
  const hideClosure = control('Revenir au terminal', 'terminalClosureHide', () => { closure.hidden = true; fit(); sessions.get(active)?.term.focus(); });
  finished.onchange = () => renderClosure();
  function renderClosure() {
    const s = sessions.get(closure.dataset.sessionId);
    if (!s?.running || s.id !== active || !s.closureRequested) { closure.hidden = true; return; }
    finishClosure.disabled = !finished.checked || !!s.closureBusy;
  }
  closure.append(closureText, finishedLabel, finishClosure, closureStatus, hideClosure);
  const expand = control('Agrandir', 'terminalExpand', () => { main.classList.toggle('terminal-max'); expand.textContent = main.classList.contains('terminal-max') ? 'Réduire' : 'Agrandir'; fit(); });
  const hide = control('Masquer', 'terminalHide', () => { dock.hidden = true; main.classList.remove('terminal-max'); expand.textContent = 'Agrandir'; });
  header.append(title, replyPicker, status, stop, expand, hide);
  const hosts = document.createElement('div'); hosts.className = 'terminal-hosts';
  const prepared = new Map(); let selectedPrepared = null;
  const composer = document.createElement('section'); composer.className = 'decision-composer'; composer.id = 'decisionComposer'; composer.hidden = true;
  const composerTitle = document.createElement('strong'); composerTitle.textContent = 'Accord prêt pour le terminal';
  const choice = document.createElement('select'); choice.setAttribute('aria-label', 'Message préparé pour ce terminal');
  const replyOption = document.createElement('select'); replyOption.id = 'decisionReplyOption'; replyOption.setAttribute('aria-label', 'Réponse recommandée ou option explicite'); replyOption.hidden = true;
  const draft = document.createElement('textarea'); draft.readOnly = true; draft.rows = 3; draft.setAttribute('aria-label', 'Réponse à envoyer dans le terminal');
  const explanation = document.createElement('p'); explanation.textContent = 'L’accord est déjà enregistré. Envoyez le message quand le CLI attend une consigne.';
  const copyStatus = document.createElement('p'); copyStatus.setAttribute('role', 'status');
  let renderingComposer = false;
  const copy = control('Envoyer dans le terminal', 'decisionCopyMessage', async () => {
    const key = selectedPrepared, delivery = prepared.get(key); if (!delivery) return;
    copy.disabled = true;
    try {
      // The main process checks the source again, rebuilds the text and writes it (no clipboard).
      const kind = delivery.kind === 'reply' ? 'reply' : 'decision';
      const ref = { key: delivery.decisionKey, revision: delivery.revision, ...(kind === 'reply' ? { text: delivery.message } : {}) };
      if (kind === 'decision') {
        prepared.delete(key);
        if (selectedPrepared === key) selectedPrepared = null;
        copyStatus.textContent = '';
        renderComposer();
        fit();
        await new Promise(r => setTimeout(r, 150));
      }
      const result = await window.aios.sendTransmission(kind, delivery.session.id, delivery.directory, ref);
      if (!result.ok) throw Error(result.error);
      sessions.get(delivery.session.id)?.term.focus();
      if (delivery.kind === 'reply') {
        // Une fois envoyée, la réponse préparée disparaît : il ne reste que le terminal.
        prepared.delete(key);
        if (selectedPrepared === key) selectedPrepared = null;
        copyStatus.textContent = '';
        renderComposer(); fit();
        status.textContent = 'Réponse envoyée dans le terminal. Aucun accord enregistré.';
      }
    } catch (e) {
      if (delivery.kind !== 'reply' && !prepared.has(key)) { prepared.set(key, delivery); selectedPrepared = key; renderComposer(); fit(); }
      if (key === selectedPrepared) copyStatus.textContent = e.message;
    }
    finally { if (prepared.get(key)) copy.disabled = !prepared.get(key).message?.trim(); }
  });
  const dismiss = control('Masquer ce message', 'decisionDismissMessage', () => { prepared.delete(selectedPrepared); selectedPrepared = null; renderComposer(); fit(); });
  choice.onchange = () => { selectedPrepared = choice.value; renderComposer(); };
  draft.oninput = () => {
    if (renderingComposer) return;
    const d = prepared.get(selectedPrepared); if (d?.kind !== 'reply') return;
    d.message = draft.value; d.selection = ''; replyOption.value = ''; copyStatus.textContent = ''; copy.disabled = !draft.value.trim();
  };
  replyOption.onchange = () => {
    if (renderingComposer) return;
    const d = prepared.get(selectedPrepared); if (d?.kind !== 'reply') return;
    d.selection = replyOption.value;
    if (replyOption.value === 'recommendation') d.message = d.recommendationReply;
    else if (replyOption.value.startsWith('option:')) d.message = d.options.find(o => `option:${o.code}` === replyOption.value)?.reply || '';
    else if (!d.message.trim() && d.recommendationReply) d.message = d.recommendationReply;
    renderComposer();
  };
  composer.append(composerTitle, choice, replyOption, draft, explanation, copy, dismiss, copyStatus);
  function refreshReplyPicker() {
    const s = sessions.get(active), available = replyDecisions.filter(d => d.directory === s?.directory);
    replyPicker.hidden = !s?.running || !available.length || !window.aios.prepareDecisionReply;
    replyPicker.disabled = replyPreparing; replyPicker.replaceChildren();
    const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Préparer une réponse…'; replyPicker.append(placeholder);
    for (const d of available) { const option = document.createElement('option'); option.value = d.decisionKey; option.textContent = `${d.file} · ${d.sourceId} · ${d.title}`; replyPicker.append(option); }
  }
  replyPicker.onchange = async () => {
    const decision = replyDecisions.find(d => d.directory === sessions.get(active)?.directory && d.decisionKey === replyPicker.value);
    if (!decision || replyPreparing) return;
    replyPreparing = true; replyPicker.disabled = true;
    try { const result = await window.aios.prepareDecisionReply(decision.directory, decision.decisionKey, decision.revision); if (!result.ok) throw Error(result.error); await prepareReply(result.reply); }
    catch (e) { status.textContent = e.message; }
    finally { replyPreparing = false; refreshReplyPicker(); }
  };
  dock.append(header, tabs, closure, composer, hosts); main.append(dock);
  function renderComposer() {
    const entries = [...prepared.entries()].filter(([, d]) => d.session.id === active);
    composer.hidden = !entries.length;
    if (!entries.length) return;
    if (!entries.some(([key]) => key === selectedPrepared)) selectedPrepared = entries[0][0];
    choice.replaceChildren();
    for (const [key, d] of entries) { const option = document.createElement('option'); option.value = key; option.textContent = d.question; choice.append(option); }
    const d = prepared.get(selectedPrepared), editable = d.kind === 'reply';
    if (editable && d.selection === 'recommendation' && d.recommendationReply) d.message = d.recommendationReply;
    else if (editable && d.selection?.startsWith('option:')) d.message = d.options.find(o => `option:${o.code}` === d.selection)?.reply || d.message;
    renderingComposer = true;
    choice.value = selectedPrepared; draft.value = d.message || ''; draft.readOnly = !editable; draft.maxLength = 8000; copy.disabled = !draft.value.trim();
    copy.textContent = 'Envoyer dans le terminal';
    explanation.textContent = editable ? 'La réponse est prête. Envoyez-la quand le CLI attend un message. AIOS n’enregistre aucun accord.' : 'L’accord est déjà enregistré. Envoyez le message quand le CLI attend une consigne.';
    composerTitle.textContent = editable ? 'Réponse prête pour le terminal — aucun accord enregistré' : 'Accord prêt pour le terminal';
    replyOption.hidden = !editable; replyOption.replaceChildren();
    if (editable) {
      const custom = document.createElement('option'); custom.value = ''; custom.textContent = 'Réponse personnalisée'; replyOption.append(custom);
      if (d.recommendationReply) { const option = document.createElement('option'); option.value = 'recommendation'; option.textContent = 'Accepter la recommandation'; replyOption.append(option); }
      for (const o of d.options) { const option = document.createElement('option'); option.value = `option:${o.code}`; option.textContent = `${o.code} — ${o.label}`; replyOption.append(option); }
      replyOption.value = d.selection || '';
    }
    renderingComposer = false;
  }
  const reopen = control('Terminal', 'terminalReopen', () => { if (active) show(active); });
  reopen.hidden = true; document.querySelector('.commandbar').append(reopen);
  function closeSession(id) {
    const s = sessions.get(id);
    if (!s) return;
    const wasActive = active === id;
    s.running = false; sessions.delete(id); early.delete(id); closed.add(id);
    s.term.dispose(); s.host.remove();
    for (const [key, delivery] of prepared) if (delivery.session.id === id) { prepared.delete(key); if (selectedPrepared === key) selectedPrepared = null; }
    if (active === id) active = [...sessions.keys()].at(-1) || null;
    for (const session of sessions.values()) session.host.hidden = session.id !== active;
    reopen.hidden = sessions.size === 0;
    if (!sessions.size) {
      dock.hidden = true; main.classList.remove('terminal-max'); expand.textContent = 'Agrandir';
    }
    refresh(); requestAnimationFrame(() => { fit(); if (wasActive && !dock.hidden) sessions.get(active)?.term.focus(); });
  }
  function refresh() {
    tabs.replaceChildren();
    for (const s of sessions.values()) {
      const b = control(`${s.name} · ${s.toolName || 'CLI'}${s.mode === 'update' ? ' · Mise à jour' : s.mode === 'decision' ? ' · Accord' : s.mode === 'health' ? ' · Soin' : s.mode === 'recos' ? ' · Entretien' : s.mode === 'mission' ? ' · Mission' : s.mode === 'task' ? ' · Tâche planifiée' : s.mode === 'pair' ? ' · Relève de paire' : s.mode === 'queue' ? ' · File à intégrer' : s.mode === 'install' ? (s.running ? ' · En cours' : s.exitCode === 0 ? ' · Terminée' : ' · Échec') : ''}${s.running || s.mode === 'install' ? '' : ' · Arrêtée'}`, '', () => show(s.id));
      b.className = s.id === active ? 'active' : ''; b.setAttribute('aria-pressed', String(s.id === active)); tabs.append(b);
    }
    const s = sessions.get(active);
    title.textContent = s ? `TERMINAL · ${s.toolName || 'CLI'}` : 'TERMINAL IA';
    status.textContent = s ? s.running ? s.ending ? 'Travail terminé : ce terminal se ferme dans 30 secondes. Écris à l’agent pour le garder ouvert.' : s.notice ? `Session en cours · ${s.notice}` : 'Session en cours' : `Session terminée${s.exitCode == null ? '' : ` · code ${s.exitCode}`}` : '';
    stop.disabled = !s?.running;
    stop.textContent = s?.mode === 'install' ? 'Arrêter l’installation' : s?.closureRequested ? 'Finaliser la clôture' : 'Clôturer la session';
    renderClosure();
    renderComposer();
    refreshReplyPicker();
    window.dispatchEvent(new Event('aios-terminal-sessions-changed'));
  }
  function show(id) {
    if (!sessions.has(id)) return;
    active = id; dock.hidden = false;
    for (const s of sessions.values()) s.host.hidden = s.id !== id;
    refresh(); requestAnimationFrame(() => { fit(); sessions.get(id)?.term.focus(); });
  }
  function deliver(s, message) {
    if (sessions.get(s.id) !== s) return;
    if (message.type === 'data' && message.seq > s.seq) { s.seq = message.seq; s.term.write(message.data); }
    // L'IA a refusé le modèle choisi pour l'agent : la session continue en automatique.
    if (message.type === 'model') { s.notice = message.notice; refresh(); }
    if (message.type === 'ending') { s.ending = message.ending; if (s.id === active) refresh(); }
    if (message.type !== 'exit') return;
    if (message.finished) window.dispatchEvent(new CustomEvent('aios-session-finished', { detail: { directory: s.directory } }));
    // Installation d'un CLI : le terminal reste lisible après la fin, et la détection est relancée.
    if (s.mode === 'install') {
      s.running = false; s.exitCode = message.exitCode; refresh();
      window.dispatchEvent(new CustomEvent('aios-cli-installed', { detail: { provider: s.provider, exitCode: message.exitCode } }));
    } else closeSession(s.id);
  }
  window.aios.onTerminalEvent(message => {
    if (message.type === 'model') window.dispatchEvent(new Event('aios-model-reset'));
    if (closed.has(message.id)) return;
    const s = sessions.get(message.id);
    if (s?.ready) deliver(s, message);
    else {
      const queue = early.get(message.id) || []; queue.push(message);
      while (queue.length > 1000) queue.shift(); early.set(message.id, queue);
    }
  });
  // background : la session lancée seule par AIOS (réunion d'équipe…) prend son onglet sans voler la
  // place de celle qu'on regarde ; on la retrouve dans les onglets du terminal.
  async function open(info, { background = false } = {}) {
    if (closed.has(info.id)) return;
    if (sessions.has(info.id)) { if (!background) show(info.id); return; }
    if (sessions.size >= 8) {
      const ended = [...sessions.values()].find(s => !s.running);
      if (ended) closeSession(ended.id);
    }
    const host = document.createElement('div'); host.className = 'terminal-host'; hosts.append(host);
    const term = new Terminal({ cursorBlink: true, fontSize: 13, fontFamily: 'Cascadia Mono, Consolas, monospace', scrollback: 5000, allowProposedApi: false, theme: window.aiosTheme.terminalColors() });
    const addon = new FitAddon.FitAddon(); term.loadAddon(addon);
    term.parser.registerOscHandler(52, () => true);
    const s = { ...info, host, term, fit: addon, ready: false, seq: 0 }; sessions.set(s.id, s);
    if (background) {
      // Pas d'autre onglet : elle devient l'onglet actif, mais le terminal ne s'ouvre pas tout seul.
      if (!active || !sessions.has(active) || sessions.get(active) === s) { active = s.id; for (const o of sessions.values()) o.host.hidden = o.id !== s.id; } else host.hidden = true;
      term.open(host); refresh();
    } else { dock.hidden = false; term.open(host); show(s.id); }
    reopen.hidden = false;
    if (s.notice) window.dispatchEvent(new Event('aios-model-reset'));
    term.onData(data => { if (s.running) window.aios.terminalInput(s.id, data).catch(() => { status.textContent = 'Saisie non transmise : session indisponible.'; }); });
    term.onResize(({ cols, rows }) => { if (s.running) window.aios.terminalResize(s.id, cols, rows).catch(() => {}); });
    try {
      const state = await window.aios.terminalState(s.id);
      if (sessions.get(s.id) !== s) return;
      if (!state.running) { closeSession(s.id); return; }
      s.notice = state.notice || s.notice; s.ending = state.ending; s.seq = state.seq; s.running = state.running; s.exitCode = state.exitCode;
      term.write(state.output); s.ready = true;
      for (const message of early.get(s.id) || []) deliver(s, message);
      early.delete(s.id); refresh(); fit();
    } catch { closeSession(s.id); }
  }
  new ResizeObserver(fit).observe(hosts);
  window.addEventListener('aios-theme-changed', () => { for (const s of sessions.values()) s.term.options.theme = window.aiosTheme.terminalColors(); });
  async function prepareDecision(delivery) {
    if (delivery.status !== 'prepared') throw Error('Message non préparé pour une session existante.');
    prepared.set(`${delivery.session.id}:${delivery.receipt.id}`, delivery);
    selectedPrepared = `${delivery.session.id}:${delivery.receipt.id}`;
    await open(delivery.session);
    if (!sessions.has(delivery.session.id)) throw Error('Cette session est terminée. Relancez la transmission depuis la décision.');
    renderComposer(); fit();
  }
  async function prepareReply(reply) {
    const key = `${reply.session.id}:reply:${reply.decisionKey}`;
    if (!prepared.has(key)) prepared.set(key, { ...reply, kind: 'reply', selection: reply.recommendationReply ? 'recommendation' : '' });
    selectedPrepared = key;
    await open(reply.session);
    if (!sessions.has(reply.session.id)) { prepared.delete(key); throw Error('La session est terminée. Préparez à nouveau la réponse.'); }
    renderComposer(); fit(); requestAnimationFrame(() => draft.focus());
  }
  function setDecisions(agents) {
    replyDecisions = agents.flatMap(agent => agent.items.filter(i => i.decisionKey && i.decisionIdentified && !i.acceptance).map(i => ({ ...i, directory: agent.path })));
    refreshReplyPicker();
  }
  function renameAgent(directory, name) {
    let changed = false;
    for (const s of sessions.values()) if (s.directory === directory && s.name !== name) { s.name = name; changed = true; }
    if (changed) refresh();
  }
  const runningSessions = () => [...sessions.values()].filter(s => s.running).map(s => ({ id: s.id, directory: s.directory, provider: s.provider, toolName: s.toolName, mode: s.mode, unattended: !!s.unattended, care: !!s.care }));
  window.aiosTerminal = Object.freeze({ open, prepareDecision, prepareReply, setDecisions, renameAgent, runningSessions, activeSession: () => active ? { id: active } : null });
})();
