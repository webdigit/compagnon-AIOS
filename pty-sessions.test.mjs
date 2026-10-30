import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TerminalSessions } from './pty-sessions.mjs';

test('terminal intégré : échanges réels, réutilisation, dimensions et arrêt', { skip: process.platform !== 'win32', timeout: 20000 }, async () => {
  // Isolate the native ConPTY worker, whose handles live until its host exits.
  const script = `
  import assert from 'node:assert/strict';
  import { mkdtemp } from 'node:fs/promises';
  import os from 'node:os'; import path from 'node:path';
  import { TerminalSessions } from ${JSON.stringify(new URL('./pty-sessions.mjs', import.meta.url).href)};
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'aios-pty-test-'));
  const events = [];
  const manager = new TerminalSessions(e => events.push(e), async () => ({ executable: path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), args: ['-NoProfile', '-NoExit'], options: { cwd, env: process.env } }));
  try {
    const agent = { path: cwd, name: 'Test PTY' };
    const session = await manager.start(agent, 'session', '');
    assert.equal((await manager.start(agent, 'session', '')).id, session.id);
    await assert.rejects(manager.start(agent, 'update', 'migration'), /session est déjà ouverte/);
    manager.resize(session.id, 90, 20);
    assert.throws(() => manager.resize(session.id, 0, 0), /Dimensions/);
    assert.throws(() => manager.write('inconnu', 'test'), /introuvable/);
    manager.write(session.id, "Write-Output ('AIOS_TEST_' + 'RETOUR')\\r");
    for (let i = 0; i < 100 && !manager.state(session.id).output.includes('AIOS_TEST_RETOUR'); i++) await new Promise(r => setTimeout(r, 50));
    assert.match(manager.state(session.id).output, /AIOS_TEST_RETOUR/);
    assert.ok(events.some(e => e.type === 'data'));
    const shellPid = manager.get(session.id).process.pid;
    manager.stop(session.id);
    let alive = true;
    for (let i = 0; i < 100; i++) {
      try { process.kill(shellPid, 0); } catch { alive = false; break; }
      await new Promise(r => setTimeout(r, 50));
    }
    assert.equal(alive, false, 'Le processus du terminal doit être arrêté');
    assert.equal(manager.state(session.id).running, false);
    assert.throws(() => manager.write(session.id, 'test'), /arrêtée/);
    manager.dispose();
  } finally { manager.dispose(); }
  process.exit(0);
  `;
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { windowsHide: true, timeout: 15000, stdio: ['ignore', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk; });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(code) : reject(Error(error || `Sortie ${code}`)));
  });
  assert.equal(code, 0);
});

test('ouverture réelle : process.env reste lisible avant le lancement', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-claude-lookup-'));
  const bin = path.join(root, 'bin');
  const profile = path.join(root, 'profile');
  await mkdir(bin);
  await mkdir(profile);
  await writeFile(path.join(bin, 'claude.cmd'), '@echo off\r\n');
  const savedPath = process.env.PATH;
  const savedProfile = process.env.USERPROFILE;
  process.env.PATH = bin;
  process.env.USERPROFILE = profile;
  try {
    const manager = new TerminalSessions(() => {});
    await assert.rejects(manager.start({ path: 'relatif', name: 'Test' }, 'session', ''), /Chemins absolus requis/);
  } finally {
    process.env.PATH = savedPath;
    process.env.USERPROFILE = savedProfile;
  }
});
