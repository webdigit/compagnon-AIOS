import pty from 'node-pty';
import { randomUUID } from 'node:crypto';
import { terminalCommand } from './terminal.mjs';
import { findCli, cliLaunch, cliDefinitions, isSupportedCli, promptArguments } from './cli-tools.mjs';
import { qualityArguments } from './team-meeting.mjs';
import { newEndCode } from './agent-tasks.mjs';
import { createScreen } from './terminal-screen.mjs';
import { closeDue, endArguments, isDone, moved, newEnd, noteInput, readEnd } from './session-end.mjs';
import { folderArguments } from './folder-names.mjs';
import { modelArguments, modelRefused } from './agent-model.mjs';

const RELAUNCH_MS = 120_000; // au-delà, l'agent a commencé à travailler : on signale, sans relancer

export class TerminalSessions {
  sessions = new Map();
  opening = new Set();
  // models (createAgentModels) : le modèle choisi chez l'agent. Sans lui, tout part en automatique.
  constructor(notify, buildCommand, models = null) { this.notify = notify; this.buildCommand = buildCommand; this.models = models; }
  // options.args : arguments fixes de plus, écrits par AIOS (pilot-care.mjs). options.unattended : réparation simple,
  // sans rien à répondre. options.care : soin lancé au nom du pilote, que l'interface clôture une fois l'agent guéri.
  // options.falseAlarm : le mot attendu si l'agent conclut à une fausse alerte (settleFalseAlarms, pilot-care.mjs).
  // options.endCode : le code de la ligne de fin demandée à l'agent ; state().finished dit s'il l'a écrite.
  // Sans lui, une consigne la demande quand même (session-end.mjs) ; state().over : finie, et rien de tapé depuis.
  async start(agent, mode, prompt, provider = 'claude', options = {}) {
    if (!isSupportedCli(provider)) throw Error('CLI non pris en charge.');
    const existing = [...this.sessions.values()].find(s => s.directory === agent.path && s.running);
    if (existing) {
      if (existing.provider !== provider) throw Error('Une session utilise déjà un autre CLI pour cet agent. Arrêtez-la avant de changer de CLI.');
      if (mode === 'update' && existing.mode !== 'update') throw Error('Une session est déjà ouverte pour cet agent. Arrêtez-la avant de préparer la mise à jour.');
      return { ...this.info(existing), reused: true };
    }
    if (this.sessions.size >= 8) {
      const ended = [...this.sessions.values()].find(s => !s.running);
      if (ended) this.forget(ended); else throw Error('Huit sessions sont déjà ouvertes. Arrêtez une session avant de continuer.');
    }
    if (this.opening.has(agent.path)) throw Error('Une session s’ouvre déjà pour cet agent. Attendez un instant.');
    this.opening.add(agent.path);
    try { return await this.open(agent, mode, prompt, provider, options); } finally { this.opening.delete(agent.path); }
  }
  async open(agent, mode, prompt, provider, { args: fixed = [], unattended = false, care = false, falseAlarm = null, endCode = '' } = {}) {
    const closing = endCode || newEndCode();
    const args = [...await folderArguments(provider, agent.path, fixed), ...endArguments(provider, { mode, code: closing, asked: !!endCode, quality: !!agent.quality })];
    const { model = '', notice = '' } = this.models ? await this.models.forLaunch(agent.path, provider) : {};
    const command = await this.agentCommand({ agent, mode, prompt, provider, model, args });
    return this.launch({ directory: agent.path, name: agent.name, mode, provider, model, notice, unattended, care, falseAlarm, endCode, closing, request: { agent, mode, prompt, provider, args } }, command);
  }
  async agentCommand(request) {
    const command = this.buildCommand ? await this.buildCommand(request) : await this.windowsCommand(request);
    const args = command.args.filter(a => a !== '-NoExit');
    if (!this.buildCommand) {
      const script = Buffer.from(args.at(-1), 'base64').toString('utf16le') + '; exit $LASTEXITCODE';
      args[args.length - 1] = Buffer.from(script, 'utf16le').toString('base64');
    }
    return { ...command, args };
  }
  async windowsCommand({ agent, mode, prompt, provider, model, args = [] }) {
    const cli = await cliLaunch(await findCli(provider));
    return terminalCommand(agent.path, cli.executable, process.env, prompt, [...cli.args, ...qualityArguments(mode, provider), ...args, ...modelArguments(provider, model), ...promptArguments(provider, prompt)]);
  }
  // Installation d'un CLI absent : la commande de l'installeur officiel (cli-install.mjs), dans un terminal visible.
  async startInstall(provider, command, directory) {
    if (!isSupportedCli(provider)) throw Error('CLI non pris en charge.');
    const existing = [...this.sessions.values()].find(s => s.mode === 'install' && s.provider === provider && s.running);
    if (existing) return { ...this.info(existing), reused: true };
    if (this.sessions.size >= 8) {
      const ended = [...this.sessions.values()].find(s => !s.running);
      if (ended) this.forget(ended); else throw Error('Huit sessions sont déjà ouvertes. Arrêtez une session avant de continuer.');
    }
    return this.launch({ directory, name: 'Installation', mode: 'install', provider }, command);
  }
  launch({ directory, name, mode, provider, model = '', notice = '', unattended = false, care = false, falseAlarm = null, endCode = '', closing = '', request = null }, command) {
    const s = { id: randomUUID(), directory, name, mode, provider, model, notice, unattended, care, falseAlarm, endCode, end: newEnd(closing), request, toolName: cliDefinitions.find(t => t.id === provider).name, process: null, running: true, output: '', seq: 0, exitCode: null, cols: 100, rows: 28, startedAt: Date.now(), changedAt: Date.now(), typed: false, recent: '' };
    s.stillSince = Date.now();
    s.screen = createScreen({ cols: s.cols, rows: s.rows, onRead: (text, changed) => { readEnd(s.end, text); if (changed) moved(s, Date.now()); this.watchEnd(s); } });
    this.attach(s, command);
    this.sessions.set(s.id, s);
    return this.info(s);
  }
  attach(s, command) {
    const ptyProcess = pty.spawn(command.executable, command.args, { name: 'xterm-256color', cols: s.cols, rows: s.rows, cwd: command.options.cwd, env: { ...command.options.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }, useConpty: true, useConptyDll: true });
    s.process = ptyProcess;
    ptyProcess.onData(data => {
      if (s.process !== ptyProcess) return; // remplacé par une relance en automatique
      this.emit(s, data);
      if (!s.model) return;
      s.recent = (s.recent + data).slice(-8000);
      const refusal = modelRefused(s.provider, s.model, s.recent); if (refusal) void this.modelFallback(s, refusal);
    });
    ptyProcess.onExit(({ exitCode }) => {
      if (s.process !== ptyProcess || !s.running) return;
      s.running = false; s.exitCode = exitCode;
      this.notify({ id: s.id, type: 'exit', exitCode });
    });
  }
  emit(s, data) {
    s.output = (s.output + data).slice(-1000000); s.seq++; s.changedAt = Date.now(); s.screen.write(data);
    this.notify({ id: s.id, type: 'data', data, seq: s.seq });
  }
  // L'IA a refusé le modèle choisi : le réglage de l'agent revient à automatique. Claude continue seul avec son
  // modèle par défaut (--fallback-model). Sinon AIOS relance la même demande, une seule fois (s.model est vidé),
  // et seulement si la session vient de s'ouvrir et que personne n'y a rien tapé.
  async modelFallback(s, refusal) {
    const model = s.model; s.model = ''; s.recent = '';
    const relaunch = refusal === 'arret' && !!s.request && !s.typed && Date.now() - s.startedAt < RELAUNCH_MS;
    const old = s.process; if (relaunch) { s.process = null; try { old.kill(); } catch { /* déjà terminé */ } }
    s.notice = this.models ? await this.models.refused(s.directory, s.provider, model) : '';
    if (relaunch && s.running) {
      this.emit(s, `\x1bc[AIOS] ${s.notice}\r\n[AIOS] La même demande repart en automatique.\r\n\r\n`);
      try { const command = await this.agentCommand({ ...s.request, model: '' }); if (s.running) this.attach(s, command); }
      catch (e) { if (s.running) { s.running = false; this.emit(s, `[AIOS] ${e.message}\r\n`); this.notify({ id: s.id, type: 'exit', exitCode: -1 }); } }
    }
    this.notify({ id: s.id, type: 'model', notice: s.notice, directory: s.directory });
  }
  // Un terminal fini se ferme seul (closeDue, session-end.mjs). L'interface est prévenue quand le compte à rebours
  // commence ou s'annule.
  watchEnd(s) {
    clearTimeout(s.endTimer); s.endTimer = null; const at = Date.now(), due = s.running ? closeDue(s, at) : 0;
    if (!!due !== !!s.ending) { s.ending = !!due; if (s.running) this.notify({ id: s.id, type: 'ending', ending: s.ending }); }
    if (due) { s.endTimer = setTimeout(() => this.closeEnded(s), Math.max(0, due - at)); s.endTimer.unref?.(); }
  }
  closeEnded(s) {
    if (!s.running) return; s.screen.read(); // relit l'écran, ce qui remet le compte à rebours à jour
    const due = closeDue(s, Date.now()); if (due && Date.now() >= due) this.stop(s.id, true);
  }
  forget(s) { s.screen.dispose(); this.sessions.delete(s.id); }
  get(id) { const s = this.sessions.get(id); if (!s) throw Error('Session introuvable.'); return s; }
  findRunning(directory) { const s = [...this.sessions.values()].find(s => s.directory === directory && s.running); return s ? this.info(s) : null; }
  info(s) { return { id: s.id, directory: s.directory, name: s.name, mode: s.mode, provider: s.provider, toolName: s.toolName, notice: s.notice, ending: !!s.ending, unattended: s.unattended, care: s.care, typed: s.typed, running: s.running, exitCode: s.exitCode }; }
  state(id) { const s = this.get(id); return { ...this.info(s), output: s.output, seq: s.seq, changedAt: s.changedAt, stillSince: s.stillSince, touchedAt: s.touchedAt || 0, finished: !!s.endCode && readEnd(s.end, s.output).level >= 0, over: (readEnd(s.end, s.output), isDone(s)), said: s.end.level >= 0 }; }
  write(id, data) {
    const s = this.get(id); if (!s.running) throw Error('La session est arrêtée.');
    if (typeof data !== 'string' || data.length > 65536) throw Error('Saisie invalide.'); noteInput(s, data, Date.now()); this.watchEnd(s); s.process?.write(data);
  }
  resize(id, cols, rows) {
    const s = this.get(id); if (!s.running) return;
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || cols > 500 || rows < 1 || rows > 300) throw Error('Dimensions invalides.');
    s.cols = cols; s.rows = rows; s.lookedAt = Date.now(); if (s.touch) s.touch.at = s.lookedAt; s.process?.resize(cols, rows); s.screen.resize(cols, rows);
  }
  // finished : fermé par AIOS, l'agent ayant dit avoir fini.
  stop(id, finished = false) { const s = this.get(id); if (s.running) { s.running = false; clearTimeout(s.endTimer); s.process?.kill(); this.notify({ id, type: 'exit', exitCode: null, finished }); } }
  dispose() { for (const s of this.sessions.values()) this.stop(s.id); }
  get running() { return [...this.sessions.values()].some(s => s.running); }
}
