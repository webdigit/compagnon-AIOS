import pty from 'node-pty';
import { randomUUID } from 'node:crypto';
import { terminalCommand } from './terminal.mjs';
import { findCli, cliLaunch, cliDefinitions, isSupportedCli, promptArguments } from './cli-tools.mjs';
import { qualityArguments } from './team-meeting.mjs';

export class TerminalSessions {
  sessions = new Map();
  constructor(notify, buildCommand) { this.notify = notify; this.buildCommand = buildCommand; }
  async start(agent, mode, prompt, provider = 'claude') {
    if (!isSupportedCli(provider)) throw Error('CLI non pris en charge.');
    const existing = [...this.sessions.values()].find(s => s.directory === agent.path && s.running);
    if (existing) {
      if (existing.provider !== provider) throw Error('Une session utilise déjà un autre CLI pour cet agent. Arrêtez-la avant de changer de CLI.');
      if (mode === 'update' && existing.mode !== 'update') throw Error('Une session est déjà ouverte pour cet agent. Arrêtez-la avant de préparer la mise à jour.');
      return { ...this.info(existing), reused: true };
    }
    if (this.sessions.size >= 8) {
      const ended = [...this.sessions.values()].find(s => !s.running);
      if (ended) this.sessions.delete(ended.id); else throw Error('Huit sessions sont déjà ouvertes. Arrêtez une session avant de continuer.');
    }
    const command = this.buildCommand ? await this.buildCommand({ agent, mode, prompt, provider }) : await this.windowsCommand(agent.path, mode, prompt, provider);
    const args = command.args.filter(a => a !== '-NoExit');
    if (!this.buildCommand) {
      const script = Buffer.from(args.at(-1), 'base64').toString('utf16le') + '; exit $LASTEXITCODE';
      args[args.length - 1] = Buffer.from(script, 'utf16le').toString('base64');
    }
    return this.launch({ directory: agent.path, name: agent.name, mode, provider }, { ...command, args });
  }
  async windowsCommand(directory, mode, prompt, provider) {
    const cli = await cliLaunch(await findCli(provider));
    return terminalCommand(directory, cli.executable, process.env, prompt, [...cli.args, ...qualityArguments(mode, provider), ...promptArguments(provider, prompt)]);
  }
  // Installation d'un CLI absent : la commande de l'installeur officiel (cli-install.mjs), dans un terminal visible.
  async startInstall(provider, command, directory) {
    if (!isSupportedCli(provider)) throw Error('CLI non pris en charge.');
    const existing = [...this.sessions.values()].find(s => s.mode === 'install' && s.provider === provider && s.running);
    if (existing) return { ...this.info(existing), reused: true };
    if (this.sessions.size >= 8) {
      const ended = [...this.sessions.values()].find(s => !s.running);
      if (ended) this.sessions.delete(ended.id); else throw Error('Huit sessions sont déjà ouvertes. Arrêtez une session avant de continuer.');
    }
    return this.launch({ directory, name: 'Installation', mode: 'install', provider }, command);
  }
  launch({ directory, name, mode, provider }, command) {
    const ptyProcess = pty.spawn(command.executable, command.args, { name: 'xterm-256color', cols: 100, rows: 28, cwd: command.options.cwd, env: { ...command.options.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }, useConpty: true, useConptyDll: true });
    const s = { id: randomUUID(), directory, name, mode, provider, toolName: cliDefinitions.find(t => t.id === provider).name, process: ptyProcess, running: true, output: '', seq: 0, exitCode: null };
    this.sessions.set(s.id, s);
    ptyProcess.onData(data => {
      s.output = (s.output + data).slice(-1000000); s.seq++;
      this.notify({ id: s.id, type: 'data', data, seq: s.seq });
    });
    ptyProcess.onExit(({ exitCode }) => {
      s.running = false; s.exitCode = exitCode;
      this.notify({ id: s.id, type: 'exit', exitCode });
    });
    return this.info(s);
  }
  get(id) { const s = this.sessions.get(id); if (!s) throw Error('Session introuvable.'); return s; }
  findRunning(directory) { const s = [...this.sessions.values()].find(s => s.directory === directory && s.running); return s ? this.info(s) : null; }
  info(s) { return { id: s.id, directory: s.directory, name: s.name, mode: s.mode, provider: s.provider, toolName: s.toolName, running: s.running, exitCode: s.exitCode }; }
  state(id) { const s = this.get(id); return { ...this.info(s), output: s.output, seq: s.seq }; }
  write(id, data) {
    const s = this.get(id); if (!s.running) throw Error('La session est arrêtée.');
    if (typeof data !== 'string' || data.length > 65536) throw Error('Saisie invalide.'); s.process.write(data);
  }
  resize(id, cols, rows) {
    const s = this.get(id); if (!s.running) return;
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || cols > 500 || rows < 1 || rows > 300) throw Error('Dimensions invalides.');
    s.process.resize(cols, rows);
  }
  stop(id) { const s = this.get(id); if (s.running) { s.process.kill(); s.running = false; this.notify({ id, type: 'exit', exitCode: null }); } }
  dispose() { for (const s of this.sessions.values()) this.stop(s.id); }
  get running() { return [...this.sessions.values()].some(s => s.running); }
}
