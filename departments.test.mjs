import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { applyDepartments, departmentNames, saveDepartmentName } from './departments.mjs';
import { loadConfig, saveConfig, saveTheme } from './config.mjs';
import { discover } from './lib.mjs';

async function company() {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-dep-'));
  const agent = async (...parts) => { const dir = path.join(temp, ...parts); await mkdir(path.join(dir, 'ai-memory'), { recursive: true }); await writeFile(path.join(dir, 'ai-memory', 'operational-state.md'), '# État\n'); return dir; };
  return { temp, agent, at: (...parts) => path.join(temp, ...parts) };
}

test('chaque dossier parcouru est un département et ses agents suivent les dossiers déclarés', async () => {
  const { agent, at } = await company();
  await agent('Studio', 'Alice'); await agent('Studio', 'Bob'); await agent('Client', 'Chloe'); await mkdir(at('Vide'));
  const data = applyDepartments(await discover([at('Studio'), at('Client'), at('Vide'), at('Absent')]));
  assert.deepEqual(data.departments.map(d => [d.name, d.agents, d.missing]), [['Studio', 2, false], ['Client', 1, false], ['Vide', 0, false], ['Absent', 0, true]]);
  assert.equal(data.agents.find(a => a.name === 'Chloe').department, at('Client'));
  const one = applyDepartments(await discover([at('Client')]));
  assert.deepEqual(one.departments.map(d => d.name), ['Client']);
});

test('dossier contenu dans un autre : l’agent va au département le plus proche, sans doublon', async () => {
  const { agent, at } = await company();
  await agent('Groupe', 'Alice'); await agent('Groupe', 'Filiale', 'Bob'); await agent('Groupe', 'Filiale 2', 'Chloe');
  const data = applyDepartments(await discover([at('Groupe'), at('Groupe', 'Filiale')]));
  assert.equal(data.agents.length, 3);
  assert.deepEqual(data.departments.map(d => d.agents), [2, 1]);
  assert.equal(data.agents.find(a => a.name === 'Chloe').department, at('Groupe'));
});

test('deux dossiers du même nom se distinguent par leur parent', () => {
  const at = (...parts) => path.resolve(os.tmpdir(), ...parts);
  const { departments } = applyDepartments({ roots: [at('Local', 'Claude'), at('Drive', 'Claude')], agents: [], warnings: [] });
  assert.deepEqual(departments.map(d => d.name), ['Claude (Local)', 'Claude (Drive)']);
});

test('nom du département : enregistré dans AIOS, gardé par les autres réglages, rendu au dossier', async () => {
  const { agent, at } = await company(); const file = at('config.json'); await agent('Studio', 'Alice');
  await saveConfig(file, [at('Studio')]);
  await saveDepartmentName(file, at('Studio'), '  Studio créatif ');
  await saveTheme(file, 'light'); await saveConfig(file, [at('Studio')]);
  const names = departmentNames((await loadConfig(file, [])).departmentNames);
  assert.equal(applyDepartments({ roots: [at('Studio')], agents: [], warnings: [] }, names).departments[0].name, 'Studio créatif');
  const before = await readFile(file, 'utf8');
  for (const bad of ['a'.repeat(81), 'deux\nlignes', 42]) await assert.rejects(saveDepartmentName(file, at('Studio'), bad));
  await assert.rejects(saveDepartmentName(file, at('Ailleurs'), 'X'), /plus parcouru/);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.deepEqual(await saveDepartmentName(file, at('Studio'), ''), {});
  assert.deepEqual(departmentNames({ relatif: 'X', [at('Studio')]: 'deux\nlignes' }), {});
});
