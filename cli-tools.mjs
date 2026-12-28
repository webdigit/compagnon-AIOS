import { stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
// command : le nom du programme. Gemini passe par Antigravity CLI (agy), qui a remplacé Gemini CLI le 18/06/2026
// pour les comptes gratuits et Google One : l'ancien programme « gemini » n'est donc pas cherché.
export const cliDefinitions = [
  { id: 'claude', command: 'claude', name: 'Claude CLI', supported: true },
  { id: 'codex', command: 'codex', name: 'Codex CLI', supported: true },
  { id: 'gemini', command: 'agy', name: 'Gemini (Antigravity)', supported: true }
];
export const isSupportedCli = id => cliDefinitions.some(t => t.id === id && t.supported);
// Ce que la réponse --version doit contenir pour que le programme trouvé soit bien ce CLI. agy répond
// par son seul numéro (vu en 1.6.4) : son nom de commande lui est propre, cela suffit.
export function recognizedVersion(id, version) {
  if (id === 'codex') return /^codex-cli\s+\d/i.test(version);
  if (id === 'gemini') return /^\d+\.\d+\.\d+/.test(version);
  return /Claude Code/i.test(version) && /\d/.test(version);
}
// Ce qui précède la demande de départ : claude et codex la prennent telle quelle, agy après -i (session interactive).
export const promptArguments = (id, prompt) => prompt && id === 'gemini' ? ['-i'] : [];

export async function findCli(id, env = process.env) {
  if (!cliDefinitions.some(t => t.id === id)) throw Error('CLI non reconnu.');
  const dirs = [...(env.PATH || env.Path || '').split(path.delimiter), env.USERPROFILE && path.join(env.USERPROFILE, '.local/bin'), env.APPDATA && path.join(env.APPDATA, 'npm'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs/OpenAI/Codex/bin'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'agy/bin')].filter(Boolean).map(d => d.replace(/^"|"$/g, ''));
  const { command } = cliDefinitions.find(t => t.id === id), candidates = [];
  for (const dir of dirs) {
    if (!path.isAbsolute(dir)) continue;
    candidates.push(path.join(dir, `${command}.exe`));
    if (id === 'codex') {
      const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
      candidates.push(path.join(dir, `node_modules/@openai/codex/node_modules/@openai/codex-win32-${process.arch}/vendor/${arch}-pc-windows-msvc/bin/codex.exe`));
    }
  }
  candidates.push(...dirs.filter(d => path.isAbsolute(d)).map(d => path.join(d, `${command}.cmd`)));
  for (const candidate of candidates) { try { if ((await stat(candidate)).isFile()) return candidate; } catch {} }
  throw Error(`${cliDefinitions.find(t => t.id === id).name} introuvable sur ce PC.`);
}

// Un lanceur .cmd ou .bat (installation npm, pnpm…) n'est jamais exécuté : AIOS y lit la cible et lance
// directement le programme, ou node et son script. Une forme inconnue est refusée.
const isFile = async location => { try { return (await stat(location)).isFile(); } catch { return false; } };
export async function cliLaunch(executable, env = process.env) {
  if (!path.isAbsolute(executable)) throw Error('Chemins absolus requis.');
  if (!/\.(?:cmd|bat)$/i.test(executable)) return { executable, args: [] };
  const dir = path.dirname(executable), refused = Error(`Le lanceur ${path.basename(executable)} n’est pas reconnu, AIOS ne l’exécute pas. Installez ce CLI avec son installeur officiel, puis cliquez sur Actualiser.`);
  if ((await stat(executable)).size > 20000) throw refused;
  const text = await readFile(executable, 'utf8');
  // Chaque ligne qui transmet les arguments (%*) doit être un appel simple, et toutes viser la même cible.
  const lines = text.split(/\r?\n/).filter(l => l.includes('%*'));
  const calls = lines.map(l => /^(?:.*&)?[ \t@]*(?:("%_prog%"|"%~dp0\\node\.exe"|node(?:\.exe)?)[ \t]+)?"%(?:~dp0|dp0%)\\([^"%&|<>^]+\.(exe|[cm]?js))"[ \t]+%\*[ \t]*$/i.exec(l));
  if (!calls.length || calls.some(c => !c || !!c[1] === /^exe$/i.test(c[3]) || c[2] !== calls[0][2])) throw refused;
  if (/%_prog%/.test(text) && !/SET "?_prog=node"?[ \t]*\r?$/im.test(text)) throw refused;
  const target = path.join(dir, ...calls[0][2].split('\\'));
  if (!await isFile(target)) throw refused;
  if (/\.exe$/i.test(target)) return { executable: target, args: [] };
  const dirs = [dir, ...(env.PATH || env.Path || '').split(path.delimiter).map(d => d.replace(/^"|"$/g, '')).filter(d => path.isAbsolute(d))];
  for (const d of dirs) if (await isFile(path.join(d, 'node.exe'))) return { executable: path.join(d, 'node.exe'), args: [target] };
  throw Error('Node.js (node.exe) est introuvable : ce CLI en a besoin. Installez-le, ou installez le CLI avec son installeur officiel.');
}

// La sortie d'une commande courte du CLI (liste de ses modèles). Arguments fixes, écrits par AIOS.
export async function runCli(id, args, env = process.env) {
  const command = await cliLaunch(await findCli(id, env), env);
  const running = run(command.executable, [...command.args, ...args], { env: { ...env, NoDefaultCurrentDirectoryInExePath: '1' }, windowsHide: true, timeout: 15000, maxBuffer: 30_000_000 });
  running.child?.stdin?.end(); // rien à lui dire : il ne doit pas attendre une saisie
  return (await running).stdout;
}

export function createToolDetector(env = process.env) {
  let cached, expires = 0, pending;
  return async (force = false) => {
    if (pending) return pending;
    if (!force && cached && Date.now() < expires) return cached;
    pending = Promise.all(cliDefinitions.map(async tool => {
      let executable;
      try {
        executable = await findCli(tool.id, env);
        if (!tool.supported) return { ...tool, detected: true, available: false, executable, reason: 'Détecté ; intégration pas encore développée.' };
        const options = { env: { ...env, NoDefaultCurrentDirectoryInExePath: '1' }, windowsHide: true, timeout: 15000, maxBuffer: 100000 };
        const command = await cliLaunch(executable, env);
        const result = await run(command.executable, [...command.args, '--version'], options);
        const version = (result.stdout || result.stderr).trim().split(/\r?\n/)[0].slice(0, 150);
        const recognized = recognizedVersion(tool.id, version);
        return { ...tool, detected: true, available: recognized, executable, version, ...(recognized ? {} : { reason: 'La réponse --version n’identifie pas un CLI compatible.' }) };
      } catch (e) { return { ...tool, detected: !!executable, available: false, executable: executable || null, reason: !executable || /lanceur|Node\.js/.test(e.message) ? e.message : 'Trouvé, mais la commande --version échoue ou dépasse 15 secondes.' }; }
    })).then(tools => { cached = tools; expires = Date.now() + 30000; return tools; });
    try { return await pending; } finally { pending = null; }
  };
}
