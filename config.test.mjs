import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, saveConfig, normalizeRoots, saveTheme, savePreferredTool } from './config.mjs';

test('thème : persistance et conservation des répertoires', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-theme-'));
  const file = path.join(temp, 'config.local.json');
  assert.equal((await loadConfig(file, [temp])).theme, 'dark');
  await saveTheme(file, 'light', [temp]);
  assert.equal((await loadConfig(file, [])).theme, 'light');
  assert.deepEqual((await loadConfig(file, [])).roots, [temp]);
  await saveConfig(file, []);
  assert.equal((await loadConfig(file, [])).theme, 'light');
  const before = await readFile(file, 'utf8');
  await assert.rejects(saveTheme(file, 'invalid'));
  assert.equal(await readFile(file, 'utf8'), before);
  await saveTheme(file, 'dark');
  assert.equal((await loadConfig(file, [])).theme, 'dark');
});

test('CLI choisi : persistance et conservation par les autres réglages', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-cli-config-'));
  const file = path.join(temp, 'config.local.json');
  await savePreferredTool(file, 'codex', [temp]);
  await saveTheme(file, 'light'); await saveConfig(file, []);
  const config = await loadConfig(file, []);
  assert.equal(config.preferredTool, 'codex'); assert.equal(config.theme, 'light'); assert.deepEqual(config.roots, []);
  await assert.rejects(savePreferredTool(file, 'arbitraire'));
  assert.equal((await loadConfig(file, [])).preferredTool, 'codex');
});

test('configuration : dédoublonnage et refus des chemins relatifs', () => {
  const root = os.tmpdir();
  assert.deepEqual(normalizeRoots([root, path.join(root, '.')]), [path.resolve(root)]);
  assert.throws(() => normalizeRoots(['../agent']));
  assert.throws(() => normalizeRoots('dossier'));
});
test('configuration : persistance, retrait et liste vide sans toucher aux agents', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-config-'));
  const root = path.join(temp, 'agent'); await mkdir(root);
  const memory = path.join(root, 'memoire.md'); await writeFile(memory, 'intact');
  const config = path.join(temp, 'aios', 'config.local.json');
  assert.deepEqual((await loadConfig(config, [root])).roots, [root]);
  await saveConfig(config, [root]);
  assert.deepEqual((await loadConfig(config, [])).roots, [root]);
  await saveConfig(config, []);
  assert.deepEqual((await loadConfig(config, [root])).roots, []);
  assert.equal(await readFile(memory, 'utf8'), 'intact');
});
test('configuration : échec de validation sans écraser les réglages existants', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-config-'));
  const config = path.join(temp, 'config.local.json');
  await writeFile(config, JSON.stringify({ roots: [temp], other: 'conservé' }));
  const before = await readFile(config, 'utf8');
  await assert.rejects(saveConfig(config, [path.join(temp, 'absent')]));
  assert.equal(await readFile(config, 'utf8'), before);
  await saveConfig(config, [temp]);
  assert.equal(JSON.parse(await readFile(config, 'utf8')).other, 'conservé');
});
