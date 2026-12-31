import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash as nodeHash } from 'node:crypto';
import { createHash } from '../src/shims/crypto.js';
import path from '../src/shims/path.js';
import { host, nodeError } from '../src/host.js';
import { fingerprint } from '../../decision-format.mjs';

test('empreinte SHA-256 identique à node:crypto (reçus d’accord)', () => {
  for (const text of ['', 'Décision é à ç — 🙂', 'x'.repeat(100000)]) {
    assert.equal(createHash('sha256').update(text).digest('hex'), nodeHash('sha256').update(text).digest('hex'));
    assert.equal(createHash('sha256').update(text).digest('hex'), fingerprint(text));
  }
});

test('chemins selon la plateforme de l’utilisateur', () => {
  host.platform = 'win32';
  assert.equal(path.join('C:\\Users\\JC', 'Claude', 'Alice'), 'C:\\Users\\JC\\Claude\\Alice');
  assert.equal(path.resolve('C:\\a\\b', '..', 'c'), 'C:\\a\\c');
  assert.equal(path.dirname('C:\\a\\b'), 'C:\\a'); assert.equal(path.sep, '\\'); assert.equal(path.delimiter, ';');
  assert.ok(path.isAbsolute('C:/a')); assert.ok(!path.isAbsolute('a\\b'));
  host.platform = 'darwin';
  assert.equal(path.join('/Users/jc', 'Claude'), '/Users/jc/Claude'); assert.equal(path.sep, '/');
});

test('chemin d’un autre système : résolu sans erreur, jamais pris pour celui d’ici', () => {
  Object.assign(host, { platform: 'darwin', homedir: '/Users/jc' });
  assert.equal(path.resolve('G:\\Mon Drive\\Alice'), '/Users/jc/G:\\Mon Drive\\Alice'); assert.equal(path.resolve('/a', '../b'), '/b');
  Object.assign(host, { platform: 'win32', homedir: 'C:\\Users\\JC' });
  assert.equal(path.resolve('/Users/jc/Alice'), 'C:\\Users\\jc\\Alice'); assert.equal(path.resolve('G:\\Mon Drive', 'Alice'), 'G:\\Mon Drive\\Alice');
});

test('erreurs de l’API desktop converties en codes Node', () => {
  assert.equal(nodeError(Error('ENOENT: no such file')).code, 'ENOENT');
  assert.equal(nodeError(Error('EEXIST: exists')).code, 'EEXIST');
  assert.equal(nodeError(Error('boom')).code, undefined);
});

test('macOS et Linux : claude et codex trouvés hors du PATH du shell de connexion', async () => {
  const { mkdtemp, mkdir, writeFile, chmod } = await import('node:fs/promises');
  const os = await import('node:os');
  const { posixToolDetector, posixCommand, posixRunCli, shell } = await import('../src/posix.js');
  const { execFileSync } = await import('node:child_process');
  const home = await mkdtemp(`${os.tmpdir()}/aios-mac-`);
  // Installeur officiel de Claude : ~/.local/bin, ajouté au PATH dans ~/.zshrc seulement. Codex par nvm.
  await mkdir(`${home}/.local/bin`, { recursive: true }); await mkdir(`${home}/.nvm/versions/node/v22.0.0/bin`, { recursive: true }); await mkdir(`${home}/agent`);
  await writeFile(`${home}/.local/bin/claude`, '#!/bin/sh\n[ "$1" = "--version" ] && echo "2.1.0 (Claude Code)" && exit 0\necho "dans $(pwd) : $1"\n');
  await writeFile(`${home}/.nvm/versions/node/v22.0.0/bin/codex`, '#!/bin/sh\n[ "$1" = "--version" ] && echo "codex-cli 0.50.0" && exit 0\necho "dans $(pwd) : $1"\n');
  await chmod(`${home}/.local/bin/claude`, 0o755); await chmod(`${home}/.nvm/versions/node/v22.0.0/bin/codex`, 0o755);
  Object.assign(host, { platform: 'linux', homedir: home, env: { HOME: home, PATH: '/usr/bin:/bin', SHELL: '/usr/bin/fish' } });
  assert.equal(shell(), '/bin/bash', 'fish remplacé par un shell compatible sh');
  const tools = await posixToolDetector()(true);
  assert.deepEqual(tools.map(t => [t.id, t.available]), [['claude', true], ['codex', true], ['gemini', false]]);
  assert.equal(tools[1].executable, `${home}/.nvm/versions/node/v22.0.0/bin/codex`);
  assert.ok(host.env.PATH.split(':').includes(`${home}/.local/bin`), '~/.local/bin ajouté au PATH');
  const c = await posixCommand({ agent: { path: `${home}/agent` }, prompt: 'Accord « é » "guillemets"', provider: 'codex' });
  assert.equal(execFileSync(c.executable, c.args, c.options).toString().trim(), `dans ${home}/agent : Accord « é » "guillemets"`);
  await writeFile(`${home}/.local/bin/agy`, '#!/bin/sh\n[ "$1" = "--version" ] && echo "1.6.4" && exit 0\necho "$# $1 $2"\n'); await chmod(`${home}/.local/bin/agy`, 0o755);
  assert.equal((await posixToolDetector()(true)).find(t => t.id === 'gemini').available, true);
  const g = await posixCommand({ agent: { path: `${home}/agent` }, prompt: 'Accord « é »', provider: 'gemini' });
  assert.equal(execFileSync(g.executable, g.args, g.options).toString().trim(), '2 -i Accord « é »');
  assert.equal(c.options.env.TERM, 'xterm-256color');
  // Le modèle choisi chez l'agent : un seul argument, jamais écrit dans le script du shell.
  const m = await posixCommand({ agent: { path: `${home}/agent` }, prompt: 'x', provider: 'gemini', model: 'g-1[a]' });
  assert.equal(execFileSync(m.executable, m.args, m.options).toString().trim(), '4 --model g-1[a]'); assert.ok(!m.args.at(-1).includes('g-1'));
  await writeFile(`${home}/.local/bin/agy`, '#!/bin/sh\n[ "$1" = "models" ] && cat && echo "g-1  G Un"\n');
  assert.equal((await posixRunCli('gemini', ['models'])).trim(), 'g-1  G Un'); await assert.rejects(posixRunCli('gemini', ['$(id)']), /invalides/);
});
