(() => {
  if (!window.aios?.terminalState) return;
  const main = document.querySelector('main');
  const dock = document.createElement('section'); dock.id = 'terminalDock'; dock.hidden = true;
  dock.setAttribute('aria-label', 'Terminal IA');
  const header = document.createElement('div'); header.className = 'terminal-header';
  const title = document.createElement('strong'); title.textContent = 'TERMINAL IA';
  const tabs = document.createElement('div'); tabs.id = 'terminalTabs';
  const status = document.createElement('span'); status.id = 'terminalStatus'; status.setAttribute('role', 'status');
  const control = (text, id, action) => { const b = document.createElement('button'); b.textContent = text; b.id = id; b.onclick = action; return b; };
  const sessions = new Map(), early = new Map(); let active = null;
  const fit = () => {
    if (dock.hidden || !active) return;
    const s = sessions.get(active); if (!s) return;
    try { s.fit.fit(); } catch { /* waiting for a visible layout */ }
  };
  const stop = control('Arrêter la session', 'terminalStop', async () => {
    const s = sessions.get(active); if (!s?.running) return;
    stop.disabled = true;
    try { await window.aios.terminalStop(s.id); s.running = false; refresh(); }
    catch { status.textContent = 'Impossible d’arrêter la session.'; stop.disabled = false; }
  });
  const expand = control('Agrandir', 'terminalExpand', () => { main.classList.toggle('terminal-max'); expand.textContent = main.classList.contains('terminal-max') ? 'Réduire' : 'Agrandir'; fit(); });
  const hide = control('Masquer', 'terminalHide', () => { dock.hidden = true; main.classList.remove('terminal-max'); expand.textContent = 'Agrandir'; });
  header.append(title, status, stop, expand, hide);
  const hosts = document.createElement('div'); hosts.className = 'terminal-hosts';
  dock.append(header, tabs, hosts); main.append(dock);
  const reopen = control('Terminal', 'terminalReopen', () => { if (active) show(active); });
  reopen.hidden = true; document.querySelector('.commandbar').append(reopen);
  function refresh() {
    tabs.replaceChildren();
    for (const s of sessions.values()) {
      const b = control(`${s.name} · ${s.toolName || 'CLI'}${s.mode === 'update' ? ' · Mise à jour' : ''}${s.running ? '' : ' · Arrêtée'}`, '', () => show(s.id));
      b.className = s.id === active ? 'active' : ''; b.setAttribute('aria-pressed', String(s.id === active)); tabs.append(b);
    }
    const s = sessions.get(active);
    title.textContent = s ? `TERMINAL · ${s.toolName || 'CLI'}` : 'TERMINAL IA';
    status.textContent = s ? s.running ? 'Session en cours' : `Session terminée${s.exitCode == null ? '' : ` · code ${s.exitCode}`}` : '';
    stop.disabled = !s?.running;
  }
  function show(id) {
    active = id; dock.hidden = false;
    for (const s of sessions.values()) s.host.hidden = s.id !== id;
    refresh(); requestAnimationFrame(() => { fit(); sessions.get(id)?.term.focus(); });
  }
  function deliver(s, message) {
    if (message.type === 'data' && message.seq > s.seq) { s.seq = message.seq; s.term.write(message.data); }
    if (message.type === 'exit') { s.running = false; s.exitCode = message.exitCode; refresh(); }
  }
  window.aios.onTerminalEvent(message => {
    const s = sessions.get(message.id);
    if (s?.ready) deliver(s, message);
    else {
      const queue = early.get(message.id) || []; queue.push(message);
      while (queue.length > 1000) queue.shift(); early.set(message.id, queue);
    }
  });
  async function open(info) {
    if (sessions.has(info.id)) { show(info.id); return; }
    if (sessions.size >= 8) {
      const ended = [...sessions.values()].find(s => !s.running);
      if (ended) { ended.term.dispose(); ended.host.remove(); sessions.delete(ended.id); }
    }
    const host = document.createElement('div'); host.className = 'terminal-host'; hosts.append(host);
    const term = new Terminal({ cursorBlink: true, fontSize: 13, fontFamily: 'Cascadia Mono, Consolas, monospace', scrollback: 5000, allowProposedApi: false, theme: window.aiosTheme.terminalColors() });
    const addon = new FitAddon.FitAddon(); term.loadAddon(addon);
    term.parser.registerOscHandler(52, () => true);
    const s = { ...info, host, term, fit: addon, ready: false, seq: 0 }; sessions.set(s.id, s);
    dock.hidden = false; term.open(host); show(s.id); reopen.hidden = false;
    term.onData(data => { if (s.running) window.aios.terminalInput(s.id, data).catch(() => { status.textContent = 'Saisie non transmise : session indisponible.'; }); });
    term.onResize(({ cols, rows }) => { if (s.running) window.aios.terminalResize(s.id, cols, rows).catch(() => {}); });
    try {
      const state = await window.aios.terminalState(s.id);
      s.seq = state.seq; s.running = state.running; s.exitCode = state.exitCode;
      term.write(state.output); s.ready = true;
      for (const message of early.get(s.id) || []) deliver(s, message);
      early.delete(s.id); refresh(); fit();
    } catch { s.running = false; status.textContent = 'Impossible de récupérer le terminal.'; }
  }
  new ResizeObserver(fit).observe(hosts);
  window.addEventListener('aios-theme-changed', () => { for (const s of sessions.values()) s.term.options.theme = window.aiosTheme.terminalColors(); });
  window.aiosTerminal = Object.freeze({ open, activeSession: () => active ? { id: active } : null });
})();
