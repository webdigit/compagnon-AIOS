import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, tables, discover, parseVersion, coordinationGraph } from './lib.mjs';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('coordination : membres déclarés, chemins Drive normalisés et liens non inventés', () => {
  const coord = { name: 'Vincent', path: 'C:/Mon\u00a0Drive/Claude/Vincent', ...parse({ 'equipe.md': '## Les membres\n| Membre | Projet | Rapport |\n|---|---|---|\n| Amandine | Triage, C:/Mon Drive/Claude/Triage | report.md |\n| Inconnu | Autre projet | |\n| <nom> | <projet> | |' }) };
  const agent = { name: 'Triage', path: 'C:/Mon\u00a0Drive/Claude/Triage', team: null };
  const unlinked = { name: 'Isolé', path: 'C:/Mon\u00a0Drive/Claude/Isole', team: null };
  const graph = coordinationGraph([coord, agent, unlinked]);
  assert.equal(graph.groups[0].members.length, 2);
  assert.equal(graph.groups[0].members[0].targetPath, agent.path);
  assert.equal(graph.groups[0].members[1].status, 'unresolved');
  assert.deepEqual(graph.unlinked, [unlinked.path]);
  assert.deepEqual(coordinationGraph([agent]).groups, []);
});
test('coordination : homonymes, auto-coordination et coordinateur membre restent signalés', () => {
  const coord = { name: 'Chef', path: 'C:/Chef', team: { members: [{ name: 'Chef', project: 'Chef' }, { name: 'Sous-chef', project: 'Second' }, { name: 'Double', project: 'Double' }] } };
  const graph = coordinationGraph([coord, { name: 'Second', path: 'C:/Second', team: { members: [] } }, { name: 'Double', path: 'C:/Un/Double' }, { name: 'Double', path: 'C:/Deux/Double' }]);
  assert.deepEqual(graph.groups[0].members.map(m=>m.status), ['self', 'coordinator-member', 'ambiguous']);
});

test('compétences : grades par compétence, gabarits exclus et absence de grade global', () => {
  const memory = { 'capabilities.md': '## Grades actuels\n| Compétence | Grade | Depuis le | Accordé par |\n|---|---|---|---|\n| C01 : recherche | **junior** | 30/10/2026 | JC |\n| C02 : rédaction | stagiaire | 30/10/2026 | activation |\n| C03 : suivi | inconnu | | |\n| <C04> | stagiaire | | |' };
  const data = parse(memory);
  assert.equal(data.competencies.length, 3);
  assert.deepEqual(data.competencies.map(c => c.grade), ['junior', 'stagiaire', null]);
  assert.equal('grade' in data, false);
  assert.deepEqual(parse({}).competencies, []);
});

test('version : lire uniquement la version courante, sans confondre écran et historique', () => {
  const text = '| | |\n|---|---|\n| **Version courante** | **0.28.1** |\n| Écran | 0.32.0 |\n\n## Historique\n| Date | De vers |\n|---|---|\n| hier | 0.1.0 |';
  assert.equal(parseVersion(text), '0.28.1');
  assert.equal(parseVersion(text.replace('**0.28.1**', "<VERSION D’ORIGINE, ex. 0.3.0>")), null);
  assert.equal(parseVersion('| | |\n|---|---|\n| Écran | 0.32.0 |'), null);
  assert.equal(parseVersion(), null);
});

test('les exemples et statuts résolus ne deviennent pas des incidents ouverts', () => {
  const result = parse({ 'mistakes.md': '```\n## M### : modèle\nStatut : ouverte\n```\n## M001 : incident\nStatut : **corrigée** depuis hier\n## M002 : terminé\nStatut : **résolue**\n' });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].kind, 'Prévention à prouver');
});
test('une capacité verrouillée ne constitue pas une demande en attente', () => {
  const result = parse({ 'capabilities.md': '## Niveau 2\n| Capacité | Statut |\n|---|---|\n| Écrire | VERROUILLÉ |\n\n## Registre\n| Date | Capacité | Décision |\n|---|---|---|\n| 01/10/2026 | Écrire | **en attente** |\n| 02/10/2026 | Lire | accordé |' });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, 'Écrire');
});
test('les exemples fictifs et les constats ne sont pas des demandes réelles', () => {
  const result = parse({
    'mistakes.md': '## M001 : incident (exemple fictif)\nStatut : corrigée\n',
    'capabilities.md': '## Registre\n| Capacité | Décision |\n|---|---|\n| Constat, pas une demande | en attente |'
  });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].kind, 'Point à examiner');
});
test('les attentes et les anciens points sans type restent distincts', () => {
  const result = parse({ 'operational-state.md': '## Points chauds\n| # | Sujet | Attente | Type | Depuis |\n|---|---|---|---|---|\n| 1 | Réponse client | client | attente | hier |\n| 2 | Choisir ? | JC | décision | hier |\n| 3 | Ancien point | JC | | hier |' });
  assert.deepEqual(result.items.map(i => i.kind), ['Attente', 'Décision', 'Point à examiner']);
});
test('tableaux : séparateur échappé et exemple clôturé', () => {
  assert.equal(tables('```\n| A |\n|---|\n| exemple |\n```').length, 0);
  assert.equal(tables('| A | B |\n|---|---|\n| un \\| deux | trois |')[0].cells.length, 2);
});
test('découverte : exclusion des graines, racines en double et lecture sans modification', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-test-'));
  for (const p of ['agent/ai-memory', 'template/ai-memory']) {
    await mkdir(path.join(root, p), { recursive: true });
    await writeFile(path.join(root, p, 'operational-state.md'), '# état\n');
  }
  const before = await readFile(path.join(root, 'agent/ai-memory/operational-state.md'));
  const result = await discover([root, path.join(root, 'agent')]);
  assert.equal(result.agents.length, 1);
  assert.equal(result.agents[0].issues.length, 5);
  assert.deepEqual(await readFile(path.join(root, 'agent/ai-memory/operational-state.md')), before);
});
