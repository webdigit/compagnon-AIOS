import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installCommand, installDisplay } from './cli-install.mjs';

test('installeurs officiels selon le système', () => {
  const mac = installCommand('claude', { platform: 'darwin', env: { HOME: '/Users/jc' }, shell: '/bin/zsh', cwd: '/Users/jc' });
  assert.equal(mac.executable, '/bin/zsh');
  assert.deepEqual(mac.args.slice(0, 2), ['-l', '-c']);
  assert.match(mac.args[2], /curl -fsSL https:\/\/claude\.ai\/install\.sh -o "\$f" && bash "\$f"/);
  assert.match(mac.args[2], /exit \$s$/);
  assert.equal(mac.options.cwd, '/Users/jc');
  const win = installCommand('codex', { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
  assert.equal(win.executable, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(win.args.at(-1), 'irm https://chatgpt.com/codex/install.ps1 | iex');
  assert.equal(win.options.env.CODEX_NON_INTERACTIVE, '1');
  assert.equal(installDisplay('codex', 'linux').command, 'curl -fsSL https://chatgpt.com/codex/install.sh | sh');
  assert.equal(installDisplay('gemini', 'win32').command, 'irm https://antigravity.google/cli/install.ps1 | iex');
  assert.match(installCommand('gemini', { platform: 'darwin' }).args[2], /antigravity\.google\/cli\/install\.sh/);
  assert.equal(installDisplay('inconnu', 'linux'), null);
  assert.throws(() => installCommand('inconnu', { platform: 'darwin' }), /Pas d’installation/);
});
