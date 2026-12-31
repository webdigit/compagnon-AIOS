import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, missionsGraph, coordinationGraph } from './lib.mjs';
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

const WIN = 'C:\\Users\\JC\\Mon Drive (jc@exemple.be)\\Claude', MAC = '/Users/jc/Library/CloudStorage/GoogleDrive-jc@exemple.be/Mon Drive/Claude';
const status = agents => missionsGraph(agents).groups[0]?.members[0].status;
test('missions : un chemin écrit sur Windows se reconnaît sur Mac, et l’inverse', () => {
  const duo = (root, sep, text, textSep) => [
    { name: 'Vincent', path: `${root}${sep}Vincent`, ...pair('Damien', `Damien, \`${text}${textSep}Damien\` (Drive : ai-memory \`1qaS\`)`, 'pilote') },
    { name: 'Damien', path: `${root}${sep}Damien`, ...pair('Vincent', `\`${text}${textSep}Vincent\` (Drive 1qAJ)`, 'exécutant') }
  ];
  for (const args of [[WIN, '\\', WIN, '\\'], [MAC, '/', WIN, '\\'], [WIN, '\\', MAC, '/'], [MAC, '/', MAC, '/']]) assert.equal(status(duo(...args)), 'confirmed', args.join(' '));
});
test('missions : un chemin d’un autre système ne devine pas entre homonymes ni sur un bout de nom', () => {
  const agent = p => ({ name: p.split('/').at(-1), path: p });
  const seek = (text, ...paths) => { const r = missionsGraph([{ ...agent('/m/Damien'), ...pair('X', text, 'exécutant') }, ...paths.map(agent)]); return r.groups[0]?.coordinatorPath || r.unresolved[0].reason; };
  assert.equal(seek('C:\\Claude\\Vincent', '/m/A/Vincent', '/m/B/Vincent'), 'Association ambiguë');
  assert.equal(seek('C:\\Claude\\A\\Vincent', '/m/A/Vincent', '/m/B/Vincent'), '/m/A/Vincent');
  assert.equal(seek('C:\\Claude\\GESTION PLANNING (Drive)', '/m/GESTION', '/m/GESTION PLANNING'), '/m/GESTION PLANNING');
  for (const text of ['C:\\Claude\\GESTION PLANNING', 'C:\\GESTION\\Autre', 'C:\\GESTION (client)\\Autre', 'C:\\Claude\\GESTION-2']) assert.equal(seek(text, '/m/GESTION'), 'Dossier non identifié', text);
  assert.equal(seek('/autre/Mac/Vincent', '/m/A/Vincent'), 'Dossier non identifié', 'même système : le chemin doit être exact');
  assert.equal(seek('https://exemple.be/Vincent', '/m/A/Vincent'), 'Dossier non identifié');
});
test('coordination : le membre déclaré par un chemin Windows se retrouve sur Mac', () => {
  const team = parse({ 'equipe.md': `## Les membres\n| Membre | Projet |\n|---|---|\n| Copeau | CASIERS (casier.com), \`${WIN}\\CASIERS\` (Drive : 13kJ) |` });
  const member = coordinationGraph([{ name: 'Vincent', path: `${MAC}/Vincent`, ...team }, { name: 'CASIERS', path: `${MAC}/CASIERS` }]).groups[0].members[0];
  assert.equal(member.status, 'resolved'); assert.equal(member.matchedBy, 'foreign-path');
});
