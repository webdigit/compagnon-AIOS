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

export function terminalCommand(directory, executable, env = process.env, prompt = '') {
  if (!path.isAbsolute(directory) || !path.isAbsolute(executable)) throw Error('Chemins absolus requis.');
  const shell = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // Paths are passed as data through the environment, never interpolated into shell code.
  if (typeof prompt !== 'string' || prompt.length > 8000) throw Error('Demande de lancement invalide.');
  const script = "$agentDirectory = $env:AIOS_AGENT_DIRECTORY; $claudeExecutable = $env:AIOS_CLAUDE_EXECUTABLE; $claudePrompt = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:AIOS_CLAUDE_PROMPT)); Remove-Item Env:AIOS_AGENT_DIRECTORY, Env:AIOS_CLAUDE_EXECUTABLE, Env:AIOS_TERMINAL_SHELL, Env:AIOS_TERMINAL_SCRIPT, Env:AIOS_CLAUDE_PROMPT -ErrorAction SilentlyContinue; Set-Location -LiteralPath $agentDirectory -ErrorAction Stop; if ($claudePrompt) { & $claudeExecutable $claudePrompt } else { & $claudeExecutable }";
  return {
    executable: shell,
    args: ['-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    options: { cwd: directory, env: { ...env, AIOS_AGENT_DIRECTORY: directory, AIOS_CLAUDE_EXECUTABLE: executable, AIOS_CLAUDE_PROMPT: Buffer.from(prompt, 'utf8').toString('base64') }, detached: true, stdio: 'ignore', windowsHide: false, shell: false }
  };
}

export async function openClaude(directory, { launch = spawn, env = process.env, prompt = '' } = {}) {
  if (process.platform !== 'win32') throw Error('L’ouverture du terminal est disponible sur Windows dans ce prototype.');
  if (!(await stat(directory)).isDirectory()) throw Error('Le dossier de cet agent n’est plus accessible.');
  const executable = await findClaude(env);
  const command = terminalCommand(directory, executable, env, prompt);
  await access(command.executable);
  const launcher = terminalLauncher(command);
  await new Promise((resolve, reject) => {
    const child = launch(launcher.executable, launcher.args, launcher.options);
    let error = '';
    child.stderr?.on('data', chunk => { error = (error + chunk.toString()).slice(-4000); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(Error(error.trim() || `Ouverture du terminal refusée (code ${code}).`)));
  });
}

export function terminalLauncher(command) {
  // Start-Process creates a visible console with its own interactive handles.
  const script = "$ErrorActionPreference = 'Stop'; try { $process = Start-Process -FilePath $env:AIOS_TERMINAL_SHELL -ArgumentList @('-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', $env:AIOS_TERMINAL_SCRIPT) -WorkingDirectory $env:AIOS_AGENT_DIRECTORY -WindowStyle Normal -PassThru; Start-Sleep -Milliseconds 300; $process.Refresh(); if ($process.HasExited) { throw 'La fenetre du terminal a quitte au demarrage.' }; exit 0 } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }";
  return {
    executable: command.executable,
    args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    options: { cwd: command.options.cwd, env: { ...command.options.env, AIOS_TERMINAL_SHELL: command.executable, AIOS_TERMINAL_SCRIPT: command.args.at(-1) }, windowsHide: true, shell: false, stdio: ['ignore', 'ignore', 'pipe'] }
  };
}
