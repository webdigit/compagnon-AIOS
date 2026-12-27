import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findCli, createToolDetector, recognizedVersion, promptArguments } from './cli-tools.mjs';

test('CLI : chemins absolus, .cmd admis et scripts PowerShell exclus', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-tools-'));
  await writeFile(path.join(root, 'claude.ps1'), '');
  const env = { PATH: root };
  await assert.rejects(findCli('claude', env), /introuvable/);
  await writeFile(path.join(root, 'claude.cmd'), '');
  assert.equal(await findCli('claude', env), path.join(root, 'claude.cmd'));
  await assert.rejects(findCli('injection;cmd', env), /non reconnu/);
});

test('CLI : installation npm Codex native et ancien Gemini CLI ignoré', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-tools-'));
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  const native = path.join(root, `node_modules/@openai/codex/node_modules/@openai/codex-win32-${process.arch}/vendor/${arch}-pc-windows-msvc/bin/codex.exe`);
  await mkdir(path.dirname(native), { recursive: true }); await writeFile(native, '');
  assert.equal(await findCli('codex', { PATH: root }), native);
  await writeFile(path.join(root, 'gemini.cmd'), '');
  const detect = createToolDetector({ PATH: root });
  const tools = await detect();
  assert.equal(tools.find(t => t.id === 'codex').available, false); // fichier invalide : détecté ne signifie pas exécutable
  assert.equal(tools.find(t => t.id === 'gemini').detected, false); // « gemini » n'est plus le programme de Google pour les abonnements
  assert.equal(tools.find(t => t.id === 'gemini').available, false);
  assert.equal(await detect(), tools);
});

test('CLI : Gemini passe par agy, là où son installeur le pose, et reçoit la demande après -i', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-tools-'));
  await mkdir(path.join(root, 'agy/bin'), { recursive: true }); await writeFile(path.join(root, 'agy/bin/agy.exe'), '');
  assert.equal(await findCli('gemini', { PATH: '', LOCALAPPDATA: root }), path.join(root, 'agy/bin/agy.exe'));
  assert.equal(recognizedVersion('gemini', '1.6.4'), true); assert.equal(recognizedVersion('gemini', 'erreur 1.6.4'), false);
  assert.deepEqual(promptArguments('gemini', 'Bonjour'), ['-i']); assert.deepEqual(promptArguments('gemini', ''), []);
  assert.deepEqual(promptArguments('claude', 'Bonjour'), []);
});
