import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const window = {};
vm.runInContext(await readFile(new URL('public/map-view.js', import.meta.url), 'utf8'), vm.createContext({ window }));
const map = window.aiosMap, plain = value => JSON.parse(JSON.stringify(value));
const agent = (name, department, more = {}) => ({ name, path: `${department}/${name}`, department, texts: {}, ...more });
const team = (pilot, members) => ({ coordinatorPath: pilot.path, members: members.map(m => ({ name: m.name, targetPath: m.path, status: 'resolved' })) });
const department = (path, agents, more = {}) => ({ path, name: path.slice(1), folderName: path.slice(1), agents, ...more });
const shot = (agents, departments, groups = []) => ({ agents, departments, coordination: { groups }, tools: [{ id: 'claude', name: 'Claude', supported: true, available: true }], preferredTool: 'claude', roots: departments.map(d => d.path) });

test('règles, principes et procédures : lus avec leur ligne, gabarit et exemples ignorés', () => {
  const rules = map.parseRules('# R\n## R001 : Écrire court\nOrigine : M001\nStatut : actif\n\n### R002 : Deux versions\n**Statut :** **provisoire** depuis le 01/12\n\n## R003 : Ancienne\nStatut : archivé\n\n## R004 : `<titre>`\nStatut : hypothèse\n\n```\n## R005 : Schéma\n```\n## R006 (exemple fictif)\n## R007 : Exemple (exemple fictif)\n');
  assert.deepEqual(plain(rules.map(r => [r.id, r.title, r.status, r.line])), [['R001', 'Écrire court', 'active', 2], ['R002', 'Deux versions', 'provisoire', 6]]);
  const principles = map.parsePrinciples('**P001 : Ne jamais envoyer.** Aucun message.\n**P006 : Ne jamais modifier ni supprimer quoi que ce soit dans `_archive/`.** Trace.\n**P008 : `<interdit>`**\n**P009 : Ne jamais citer un client.**');
  assert.deepEqual(plain(principles.map(p => [p.id, p.base])), [['P001', true], ['P006', true], ['P009', false]]);
  assert.deepEqual(plain(map.parseProcedures('| ID | Procédure | Déclencheur |\n|---|---|---|\n| PR001 | Publier | un article prêt |\n| PR002 | `<titre>` | |\n\n## PR001 : Publier\n## PR003 : Archiver\n').map(p => [p.id, p.title, p.trigger])), [['PR001', 'Publier', 'un article prêt'], ['PR003', 'Archiver', '']]);
});
test('un seul dossier habité : pas de département, même avec un dossier vide à côté', () => {
  const a = agent('Alice', '/Claude'), model = map.buildModel(shot([a], [department('/Claude', 1), department('/Codex', 0)]));
  assert.equal(model.departments.length, 0); assert.deepEqual(plain(model.resolve([]).map(n => n.title)), ['Mon équipe']); assert.deepEqual(plain(model.pathOf(a)), [`agent:${a.path}`]);
});
test('départements : le pilote du dossier est responsable, à défaut un pilote unique venu d’ailleurs, sinon personne', () => {
  const v = agent('Vincent', '/A'), a = agent('Alice', '/A'), b = agent('Bob', '/B'), c = agent('Chloe', '/C');
  const model = map.buildModel(shot([v, a, b, c], [department('/A', 2), department('/B', 1), department('/C', 1), department('/D', 0, { missing: true })], [team(v, [a, b])]));
  assert.deepEqual(plain(model.departments.map(d => [d.name, d.lead?.name || null])), [['A', 'Vincent'], ['B', 'Vincent'], ['C', null], ['D', null]]);
  assert.equal(model.deptState(model.departments[3]), 'dossier introuvable'); assert.equal(model.deptState(model.departments[2]), '1 agent · sans responsable');
  assert.deepEqual(plain(model.rowsOf([b]).map(r => [r.agent.name, r.depth])), [['Bob', 0]]);
});
test('le lieu ouvert survit à un dossier ajouté ou retiré, et un agent disparu ramène au plus proche', () => {
  const a = agent('Alice', '/A'), b = agent('Bob', '/B'), one = map.buildModel(shot([a], [department('/A', 1)])), two = map.buildModel(shot([a, b], [department('/A', 1), department('/B', 1)]));
  const titles = (model, path) => plain(model.resolve(path).map(n => n.title));
  assert.deepEqual(titles(two, [`agent:${a.path}`, 'memory']), ['Mon entreprise', 'A', 'Alice', 'Mémoire']);
  assert.deepEqual(titles(one, ['dept:/A', `agent:${a.path}`, 'memory', 'version']), ['Mon équipe', 'Alice', 'Mémoire', 'Version du gabarit']);
  assert.deepEqual(titles(one, ['dept:/B', `agent:${b.path}`]), ['Mon équipe']);
});
test('deux agents qui se pilotent l’un l’autre ne bloquent pas la carte', () => {
  const a = agent('Alice', '/A'), b = agent('Bob', '/A'), model = map.buildModel(shot([a, b], [department('/A', 2)], [team(a, [b]), team(b, [a])]));
  assert.equal(model.rows.length, 2);
});
test('recherche : sans accent ni ordre des mots, dans les deux langues', () => {
  const model = map.buildModel(shot([agent('Zoé', '/A')], [department('/A', 1)]));
  assert.equal(map.search(model, 'affiche zoe')[0].item.id, 'name');
  assert.equal(map.search(model, 'displayed zoe', t => t === 'Nom affiché' ? 'Displayed name' : t)[0].item.id, 'name');
});
