import { stat } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
export const cliDefinitions = [{ id: 'claude', name: 'Claude CLI', supported: true }, { id: 'codex', name: 'Codex CLI', supported: true }, { id: 'gemini', name: 'Gemini CLI', supported: false }];

export async function findCli(id, env = process.env) {
  if (!cliDefinitions.some(t => t.id === id)) throw Error('CLI non reconnu.');
  const dirs = [...(env.PATH || env.Path || '').split(path.delimiter), env.USERPROFILE && path.join(env.USERPROFILE, '.local/bin'), env.APPDATA && path.join(env.APPDATA, 'npm'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs/OpenAI/Codex/bin')].filter(Boolean).map(d => d.replace(/^"|"$/g, ''));
  const candidates = [];
  for (const dir of dirs) {
    if (!path.isAbsolute(dir)) continue;
    candidates.push(path.join(dir, `${id}.exe`));
    if (id === 'codex') {
      const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
      candidates.push(path.join(dir, `node_modules/@openai/codex/node_modules/@openai/codex-win32-${process.arch}/vendor/${arch}-pc-windows-msvc/bin/codex.exe`));
    }
  }
  candidates.push(...dirs.filter(d => path.isAbsolute(d)).map(d => path.join(d, `${id}.cmd`)));
  for (const candidate of candidates) { try { if ((await stat(candidate)).isFile()) return candidate; } catch {} }
  throw Error(`${cliDefinitions.find(t => t.id === id).name} introuvable sur ce PC.`);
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
        const options = { env, windowsHide: true, timeout: 5000, maxBuffer: 100000 };
        let result;
        if (executable.endsWith('.exe')) result = await run(executable, ['--version'], options);
        else {
          const script = "& $env:AIOS_PROBE_TOOL '--version'; exit $LASTEXITCODE";
          result = await run(path.join(env.SystemRoot || 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { ...options, env: { ...env, AIOS_PROBE_TOOL: executable } });
        }
        const version = (result.stdout || result.stderr).trim().split(/\r?\n/)[0].slice(0, 150);
        const recognized = tool.id === 'codex' ? /^codex-cli\s+\d/i.test(version) : /Claude Code/i.test(version) && /\d/.test(version);
        return { ...tool, detected: true, available: recognized, executable, version, ...(recognized ? {} : { reason: 'La réponse --version n’identifie pas un CLI compatible.' }) };
      } catch (e) { return { ...tool, detected: !!executable, available: false, executable: executable || null, reason: executable ? 'Trouvé, mais la commande --version échoue ou dépasse 5 secondes.' : e.message }; }
    })).then(tools => { cached = tools; expires = Date.now() + 30000; return tools; });
    try { return await pending; } finally { pending = null; }
  };
}
