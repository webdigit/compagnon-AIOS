import path from 'node:path';

// Installeurs officiels des CLI, lancés dans un terminal visible quand l'opérateur clique sur « Installer ».
// AIOS n'installe rien de lui-même : la commande affichée est celle qui s'exécute (hors Windows, le script est
// téléchargé dans un fichier temporaire avant d'être lancé, pour qu'un téléchargement raté se voie comme un échec).
// Sources : https://code.claude.com/docs/en/setup, https://github.com/openai/codex (README) et https://antigravity.google/download.
export const cliInstallers = {
  claude: { posix: 'curl -fsSL https://claude.ai/install.sh | bash', script: 'https://claude.ai/install.sh', interpreter: 'bash', windows: 'irm https://claude.ai/install.ps1 | iex', source: 'https://code.claude.com/docs/en/setup' },
  codex: { posix: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', script: 'https://chatgpt.com/codex/install.sh', interpreter: 'sh', windows: 'irm https://chatgpt.com/codex/install.ps1 | iex', source: 'https://github.com/openai/codex' },
  gemini: { posix: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', script: 'https://antigravity.google/cli/install.sh', interpreter: 'bash', windows: 'irm https://antigravity.google/cli/install.ps1 | iex', source: 'https://antigravity.google/download' }
};

export function installDisplay(id, platform) {
  const installer = cliInstallers[id];
  return installer ? { command: platform === 'win32' ? installer.windows : installer.posix, source: installer.source } : null;
}

// shell : shell POSIX à utiliser hors Windows (celui de l'utilisateur, compatible sh).
export function installCommand(id, { platform, env = {}, shell = '/bin/bash', cwd }) {
  const installer = cliInstallers[id];
  if (!installer) throw Error('Pas d’installation proposée pour ce CLI.');
  // Codex : pas de question « Start Codex now? » à la fin, AIOS redétecte puis ouvre lui-même les sessions.
  const options = { cwd, env: { ...env, CODEX_NON_INTERACTIVE: '1' } };
  if (platform === 'win32') {
    const powershell = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    return { executable: powershell, args: ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', installer.windows], options };
  }
  const script = `f=$(mktemp) || exit 1\ncurl -fsSL ${installer.script} -o "$f" && ${installer.interpreter} "$f"\ns=$?\nrm -f "$f"\nexit $s`;
  return { executable: shell, args: ['-l', '-c', script], options };
}
