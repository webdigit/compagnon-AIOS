// macOS et Linux : Electron d'AIOS ne vise que Windows (PowerShell). Dans l'app Claude, on lance le CLI
// par le shell de l'utilisateur, avec un PATH complet : celui du shell de connexion, celui du shell
// interactif (~/.zshrc, où l'installeur officiel de Claude ajoute ~/.local/bin) et les dossiers où les
// installeurs posent claude, codex et agy (Homebrew, npm, nvm, bun, volta...). Une app lancée depuis le Dock
// ne reçoit qu'un PATH minimal (/usr/bin:/bin:/usr/sbin:/sbin) : sans ce travail, rien n'est trouvé.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { host } from './host.js';
import { cliDefinitions, isSupportedCli, promptArguments, recognizedVersion } from '../../cli-tools.mjs';
import { qualityArguments } from '../../team-meeting.mjs';
import { modelArguments } from '../../agent-model.mjs';

const run = promisify(execFile);
const MARK = '__AIOS__';

// fish, nushell... n'acceptent pas la syntaxe sh des scripts ci-dessous : on prend alors le shell du système.
export function shell(env = host.env, platform = host.platform) {
  const s = env.SHELL;
  if (s && s.startsWith('/') && /\/(zsh|bash|sh|ksh|dash)$/.test(s)) return s;
  return platform === 'darwin' ? '/bin/zsh' : '/bin/bash';
}

// Dossiers ajoutés en fin de PATH s'ils existent. Les jokers (nvm) sont développés par le shell.
export const EXTRA_DIRS = [
  '"$HOME/.local/bin"', '"$HOME/.claude/local"', '/opt/homebrew/bin', '/usr/local/bin',
  '"$HOME/.npm-global/bin"', '"$HOME/.npm/bin"', '"$HOME/.bun/bin"', '"$HOME/.volta/bin"', '"$HOME/Library/pnpm"',
  '"$HOME/.local/share/pnpm"', '"$HOME/.local/share/fnm/aliases/default/bin"', '"$HOME/bin"', '"$HOME"/.nvm/versions/node/*/bin'
];
const extraDirsScript = `[ -n "$ZSH_VERSION" ] && setopt nullglob
for d in ${EXTRA_DIRS.join(' ')}; do [ -d "$d" ] && PATH="$PATH:$d"; done
export PATH`;

const markedValue = text => {
  const line = String(text || '').split(/\r?\n/).find(l => l.includes(MARK));
  return line ? line.slice(line.indexOf(MARK) + MARK.length) : '';
};

export function mergePaths(...lists) {
  const seen = new Set(), out = [];
  for (const list of lists) for (const dir of String(list || '').split(':')) if (dir.startsWith('/') && !seen.has(dir)) { seen.add(dir); out.push(dir); }
  return out.join(':');
}

// PATH complet de l'utilisateur. Le shell interactif est facultatif : il peut échouer ou être lent
// (thème, mise à jour d'oh-my-zsh), d'où l'entrée fermée et le délai court.
export async function resolvePath(env = host.env, platform = host.platform) {
  const sh = shell(env, platform);
  const print = `printf '\\n${MARK}%s\\n' "$PATH"`;
  const attempt = (args, timeout) => run(sh, args, { env, timeout, input: '' }).then(r => markedValue(r.stdout), e => markedValue(e.stdout));
  const [interactive, login] = await Promise.all([
    attempt(['-i', '-c', print], 8000),
    attempt(['-l', '-c', `${extraDirsScript}\n${print}`], 10000)
  ]);
  return mergePaths(interactive, login, env.PATH, '/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin');
}

let pathReady = null;
export function ensurePath(force = false) {
  if (!pathReady || force) pathReady = resolvePath().then(p => { if (p) host.env.PATH = p; return host.env.PATH; }, () => host.env.PATH);
  return pathReady;
}

// Variables qu'une app lancée depuis le Dock n'a pas toujours, et sans lesquelles l'interface du CLI
// s'affiche mal (couleurs) ou abîme les accents de la demande.
export function terminalEnv(env = host.env) {
  const lang = env.LANG || env.LC_ALL || 'en_US.UTF-8';
  return { ...env, TERM: env.TERM && env.TERM !== 'dumb' ? env.TERM : 'xterm-256color', COLORTERM: env.COLORTERM || 'truecolor', LANG: lang, LC_CTYPE: env.LC_CTYPE || lang };
}

const quoted = value => `'${String(value).replace(/'/g, `'\\''`)}'`;
export async function posixCommand({ agent, mode, prompt, provider, model = '', args = [] }) {
  if (!isSupportedCli(provider)) throw Error('CLI non pris en charge.');
  await ensurePath();
  // Le shell de connexion garde l'environnement habituel de l'utilisateur ; le PATH résolu est remis ensuite.
  // Arguments fixes, écrits par AIOS : des mots simples, sans caractère de shell. Le nom du modèle, lu chez l'agent, passe par une variable.
  const launch = ['exec "$AIOS_CLI"', ...qualityArguments(mode, provider), ...args.map(quoted), ...modelArguments(provider, model).map(a => a === model ? '"$AIOS_MODEL"' : a), ...promptArguments(provider, prompt), ...(prompt ? ['"$AIOS_PROMPT"'] : [])].join(' ');
  const script = `PATH="$AIOS_PATH"; export PATH\ncd "$AIOS_AGENT_DIRECTORY" || exit 1\nunset AIOS_PATH AIOS_AGENT_DIRECTORY\n${launch}`;
  return {
    executable: shell(),
    args: ['-l', '-c', script],
    options: { cwd: agent.path, env: { ...terminalEnv(), AIOS_PATH: host.env.PATH, AIOS_AGENT_DIRECTORY: agent.path, AIOS_CLI: cliDefinitions.find(t => t.id === provider).command, AIOS_PROMPT: prompt || '', ...(model ? { AIOS_MODEL: model } : {}) } }
  };
}

export const notFoundReason = ({ name, command }) => `${name} introuvable sur ce poste. AIOS a cherché dans le PATH de votre shell (connexion et ~/.zshrc), ~/.local/bin, /opt/homebrew/bin, /usr/local/bin et les dossiers npm, nvm, bun et volta. Dans un Terminal, « command -v ${command} » donne son emplacement.`;

export async function detectTool(tool, env = host.env, platform = host.platform) {
  if (!tool.supported) return { ...tool, detected: false, available: false, executable: null, reason: 'Intégration pas encore développée.' };
  const script = `PATH="$AIOS_PATH"; export PATH\nexe=$(command -v ${tool.command}) || exit 127\nprintf '${MARK}%s\\n' "$exe"\n"$exe" --version`;
  let stdout = '', stderr = '', error = null;
  try { ({ stdout, stderr } = await run(shell(env, platform), ['-c', script], { env: { ...env, AIOS_PATH: env.PATH || '' }, timeout: 20000, input: '' })); }
  catch (e) { error = e; stdout = e.stdout || ''; stderr = e.stderr || ''; }
  const executable = markedValue(stdout);
  if (!executable) return { ...tool, detected: false, available: false, executable: null, reason: error && error.code !== 127 && !/\(127\)/.test(error.message) ? `Détection de ${tool.name} impossible : ${error.message}` : notFoundReason(tool) };
  const after = stdout.slice(stdout.indexOf(MARK)).split(/\r?\n/).slice(1).join('\n');
  const version = (after.trim() || stderr.trim()).split(/\r?\n/)[0].slice(0, 150);
  if (error) return { ...tool, detected: true, available: false, executable, version, reason: error.code === 'ETIMEDOUT' ? 'Trouvé, mais la commande --version dépasse 20 secondes.' : 'Trouvé, mais la commande --version échoue.' };
  const recognized = recognizedVersion(tool.id, version);
  return { ...tool, detected: true, available: recognized, executable, version, ...(recognized ? {} : { reason: 'La réponse --version n’identifie pas un CLI compatible.' }) };
}

// La sortie d'une commande courte du CLI (liste de ses modèles). Arguments fixes, écrits par AIOS.
export async function posixRunCli(id, args) {
  await ensurePath();
  const { command } = cliDefinitions.find(t => t.id === id);
  if (args.some(a => !/^[a-z]+$/.test(a))) throw Error('Arguments de lancement invalides.');
  return (await run(shell(), ['-c', `PATH="$AIOS_PATH"; export PATH\nexec ${command} ${args.join(' ')} </dev/null`], { env: { ...terminalEnv(), AIOS_PATH: host.env.PATH || '' }, timeout: 15000, maxBuffer: 30_000_000 })).stdout;
}

export function posixToolDetector() {
  let cached, expires = 0, pending;
  return async (force = false) => {
    if (pending) return pending;
    if (!force && cached && Date.now() < expires) return cached;
    // « Actualiser » relit aussi le PATH : un CLI installé après le démarrage d'AIOS est trouvé sans relancer l'app.
    pending = ensurePath(force).then(() => Promise.all(cliDefinitions.map(tool => detectTool(tool)))).then(tools => { cached = tools; expires = Date.now() + 30000; return tools; });
    try { return await pending; } finally { pending = null; }
  };
}
