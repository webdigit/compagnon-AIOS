// macOS et Linux : Electron d'AIOS ne vise que Windows (PowerShell). Dans l'app Claude, on lance le CLI
// via le shell de connexion de l'utilisateur, qui connaît son PATH (Homebrew, npm, ~/.local/bin).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { host } from './host.js';
import { cliDefinitions } from '../../cli-tools.mjs';

const run = promisify(execFile);
const shell = () => host.env.SHELL && host.env.SHELL.startsWith('/') ? host.env.SHELL : host.platform === 'darwin' ? '/bin/zsh' : '/bin/bash';

export async function posixCommand({ agent, prompt, provider }) {
  const script = prompt ? 'cd "$AIOS_AGENT_DIRECTORY" && exec "$AIOS_CLI" "$AIOS_PROMPT"' : 'cd "$AIOS_AGENT_DIRECTORY" && exec "$AIOS_CLI"';
  return {
    executable: shell(),
    args: ['-l', '-c', script],
    options: { cwd: agent.path, env: { ...host.env, AIOS_AGENT_DIRECTORY: agent.path, AIOS_CLI: provider, AIOS_PROMPT: prompt || '' } }
  };
}

export function posixToolDetector() {
  let cached, expires = 0;
  return async (force = false) => {
    if (!force && cached && Date.now() < expires) return cached;
    cached = await Promise.all(cliDefinitions.map(async tool => {
      if (!tool.supported) return { ...tool, detected: false, available: false, executable: null, reason: 'Intégration pas encore développée.' };
      try {
        const { stdout } = await run(shell(), ['-l', '-c', `command -v ${tool.id} && ${tool.id} --version`], { timeout: 8000, env: host.env });
        const [executable, version = ''] = stdout.trim().split(/\r?\n/);
        const recognized = tool.id === 'codex' ? /^codex-cli\s+\d/i.test(version) : /Claude Code/i.test(version) && /\d/.test(version);
        return { ...tool, detected: true, available: recognized, executable, version: version.slice(0, 150), ...(recognized ? {} : { reason: 'La réponse --version n’identifie pas un CLI compatible.' }) };
      } catch { return { ...tool, detected: false, available: false, executable: null, reason: `${tool.name} introuvable sur ce poste.` }; }
    }));
    expires = Date.now() + 30000;
    return cached;
  };
}
