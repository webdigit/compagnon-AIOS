import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function findClaude(env = process.env) {
  const dirs = [...(env.PATH || env.Path || '').split(path.delimiter), env.USERPROFILE && path.join(env.USERPROFILE, '.local', 'bin')].filter(Boolean);
  for (const name of ['claude.exe', 'claude.cmd']) {
    for (const dir of dirs) {
      const candidate = path.join(dir.replace(/^"|"$/g, ''), name);
      try { if ((await stat(candidate)).isFile()) return candidate; } catch { /* try next PATH entry */ }
    }
  }
  throw Error('Claude CLI est introuvable. Installez Claude Code, puis relancez AIOS pour actualiser son environnement.');
}

export function terminalCommand(directory, executable, env = process.env) {
  if (!path.isAbsolute(directory) || !path.isAbsolute(executable)) throw Error('Chemins absolus requis.');
  const shell = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // Paths are passed as data through the environment, never interpolated into shell code.
  const script = "$agentDirectory = $env:AIOS_AGENT_DIRECTORY; $claudeExecutable = $env:AIOS_CLAUDE_EXECUTABLE; Remove-Item Env:AIOS_AGENT_DIRECTORY, Env:AIOS_CLAUDE_EXECUTABLE; Set-Location -LiteralPath $agentDirectory -ErrorAction Stop; & $claudeExecutable";
  return {
    executable: shell,
    args: ['-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    options: { cwd: directory, env: { ...env, AIOS_AGENT_DIRECTORY: directory, AIOS_CLAUDE_EXECUTABLE: executable }, detached: true, stdio: 'ignore', windowsHide: false, shell: false }
  };
}

export async function openClaude(directory, { launch = spawn, env = process.env } = {}) {
  if (process.platform !== 'win32') throw Error('L’ouverture du terminal est disponible sur Windows dans ce prototype.');
  if (!(await stat(directory)).isDirectory()) throw Error('Le dossier de cet agent n’est plus accessible.');
  const executable = await findClaude(env);
  const command = terminalCommand(directory, executable, env);
  await access(command.executable);
  await new Promise((resolve, reject) => {
    const child = launch(command.executable, command.args, command.options);
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
