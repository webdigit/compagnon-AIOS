import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, missionsGraph } from './lib.mjs';
const pair = (name, project, role) => parse({ 'paire.md': `## Mes paires\n| Collègue | Son projet | Mon rôle | Chantier |\n|---|---|---|---|\n| ${name} | ${project} | ${role} | aucun |` });
test('missions : rôle par paire, preuves réciproques et chemins Drive normalisés', () => {
  const pilot = { name: 'Pilote', path: 'C:/Mon\u00a0Drive/Pilote', ...pair('Léo', 'Exécutant, C:/Mon Drive/Exécutant', 'pilote') };
  const executor = { name: 'Exécutant', path: 'C:/Mon\u00a0Drive/Exécutant', ...pair('Pilote', 'Pilote', 'exécutant') };
  const graph = missionsGraph([pilot, executor]);
  assert.equal(graph.groups.length, 1);
  assert.equal(graph.groups[0].members[0].status, 'confirmed');
  assert.deepEqual(graph.groups[0].sourcePaths, [pilot.path, executor.path]);
  assert.equal(graph.groups[0].members[0].evidence.length, 2);
  assert.equal(missionsGraph([pilot, { ...executor, pairs: [] }]).groups[0].members[0].status, 'one-sided');
});
test('missions : contradictions, auto-relations et membres absents restent signalés', () => {
  const a = { name: 'A', path: 'C:/A', ...pair('B', 'B', 'pilote') }, b = { name: 'B', path: 'C:/B', ...pair('A', 'A', 'pilote') };
  assert.ok(missionsGraph([a, b]).groups.every(g => g.members[0].status === 'conflict'));
  assert.equal(missionsGraph([{ ...a, ...pair('A', 'A', 'pilote') }]).groups[0].members[0].status, 'self');
  const missing = missionsGraph([a]);
  assert.equal(missing.groups.length, 0); assert.equal(missing.unresolved[0].reason, 'Dossier non identifié');
  assert.equal(missionsGraph([{ ...a, pairs: [] }]).groups.length, 0);
});
