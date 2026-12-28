import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, saveConfig, normalizeRoots, saveTheme, saveLanguage, savePreferredTool, saveAgentDisplayName, applyAgentDisplayNames, agentDisplayKey, saveAgentTool, agentTool, applyAgentTools } from './config.mjs';

test('nom du compagnon : persistance, affichage, restauration et fichiers de l’agent intacts', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-name-')), agent = path.join(temp, 'Triage Email Siftbox'), config = path.join(temp, 'config.json');
  await mkdir(agent); const instructions = path.join(agent, 'CLAUDE.md'); await writeFile(instructions, 'Instructions intactes');
  await saveAgentDisplayName(config, agent, ' Amandine ', [temp]);
  await saveTheme(config, 'light'); await savePreferredTool(config, 'codex'); await saveConfig(config, [temp]);
  const reloaded = await loadConfig(config, []);
  assert.equal(reloaded.agentDisplayNames[agentDisplayKey(agent)], 'Amandine'); assert.equal(reloaded.theme, 'light'); assert.equal(reloaded.preferredTool, 'codex');
  const snapshot = { agents: [{ name: 'Triage Email Siftbox', path: agent }] };
  applyAgentDisplayNames(snapshot, reloaded.agentDisplayNames);
  assert.equal(snapshot.agents[0].name, 'Amandine'); assert.equal(snapshot.agents[0].folderName, 'Triage Email Siftbox'); assert.equal(snapshot.agents[0].path, agent);
  const names = await saveAgentDisplayName(config, agent, ''); applyAgentDisplayNames(snapshot, names);
  assert.equal(snapshot.agents[0].name, 'Triage Email Siftbox');
  assert.equal(await readFile(instructions, 'utf8'), 'Instructions intactes');
});

test('nom du compagnon : validation sans écrasement et clé de chemin stable', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-name-')), config = path.join(temp, 'config.json');
  await saveAgentDisplayName(config, temp, 'Amandine', [temp]); const before = await readFile(config, 'utf8');
  for (const name of ['a'.repeat(81), 'deux\nlignes', '\0', 42]) await assert.rejects(saveAgentDisplayName(config, temp, name));
  await assert.rejects(saveAgentDisplayName(config, 'relatif', 'Amandine'));
  assert.equal(await readFile(config, 'utf8'), before);
  if (process.platform === 'win32') assert.equal(agentDisplayKey(temp), agentDisplayKey(temp.toUpperCase()));
});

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

test('langue : français par défaut, anglais persisté, valeur inconnue refusée', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-language-'));
  const file = path.join(temp, 'config.local.json');
  assert.equal((await loadConfig(file, [temp])).language, 'fr');
  await saveLanguage(file, 'en', [temp]);
  assert.equal((await loadConfig(file, [])).language, 'en');
  assert.deepEqual((await loadConfig(file, [])).roots, [temp]);
  await assert.rejects(saveLanguage(file, 'de'));
  assert.equal((await loadConfig(file, [])).language, 'en');
});

test('IA par compagnon : choix gardé à part, retirable, illisible ignoré', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-config-')), config = path.join(temp, 'config.json'), agent = path.join(temp, 'Atlas');
  await savePreferredTool(config, 'claude', [temp]);
  let tools = await saveAgentTool(config, agent, 'gemini', [temp]);
  assert.equal(agentTool(tools, agent), 'gemini'); assert.equal(agentTool(tools, temp), '');
  const reloaded = await loadConfig(config, [temp]); assert.equal(reloaded.preferredTool, 'claude');
  assert.equal(applyAgentTools({ agents: [{ path: agent }] }, reloaded.agentTools).agents[0].tool, 'gemini');
  for (const bad of ['autre', null, 42]) await assert.rejects(saveAgentTool(config, agent, bad, [temp]));
  await assert.rejects(saveAgentTool(config, 'relatif', 'claude', [temp]));
  tools = await saveAgentTool(config, agent, '', [temp]); assert.deepEqual(tools, {});
  await writeFile(config, JSON.stringify({ roots: [temp], agentTools: { [agent]: 'autre', relatif: 'claude' } }));
  assert.deepEqual((await loadConfig(config, [temp])).agentTools, {});
});
