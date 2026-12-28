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

test('réglage pour tous : une délégation a une règle si plus de la moitié la suit, le reste fait exception', () => {
  const d = (value, state = 'active') => ({ delegations: [{ name: 'Intégration', state, value, unit: 'dépôts', threshold: `${value} dépôts` }] });
  const [a, b, c, e] = [agent('A', '/X', d(5)), agent('B', '/X', d(5)), agent('C', '/X', d(8)), agent('E', '/X')];
  const [t] = map.teamDelegations([a, b, c, e]); assert.equal(t.value, '5 dépôts'); assert.deepEqual(plain(t.exceptions.map(r => r.agent.name)), ['C']); assert.equal(t.rows.length, 3);
  const [split] = map.teamDelegations([a, c]); assert.equal(split.rule, null); assert.equal(split.value, 'valeurs différentes'); assert.equal(split.exceptions.length, 0);
  assert.equal(map.teamDelegations([a, b, agent('F', '/X', d(5, 'retirée'))])[0].exceptions[0].agent.name, 'F'); assert.equal(map.teamDelegations([a]).length, 0, 'un seul agent : rien de commun');
});
test('réglage pour tous : un accord repris est une exception, un membre sans reçu reste à régler', () => {
  const v = agent('V', '/X'), got = status => ({ pilotPractices: { asMember: { status, pilotPath: v.path } } });
  const list = [v, agent('A', '/X', got('granted')), agent('B', '/X', got('granted')), agent('C', '/X', got('withdrawn')), agent('D', '/X'), agent('E', '/X', { pilotPractices: { asMember: { status: 'granted', pilotPath: '/autre' } } })], names = l => plain(l.map(a => a.name));
  const t = map.teamAccord(shot(list, [], [team(v, list.slice(1))]), v, 'practices'); assert.equal(t.on, true); assert.equal(t.value, '2 sur 5'); assert.deepEqual(names(t.exceptions), ['C']); assert.deepEqual(names(t.pending), ['D', 'E']);
  const off = map.teamAccord(shot([v, list[3]], [], [team(v, [list[3]])]), v, 'practices'); assert.equal(off.on, false); assert.equal(off.exceptions.length, 0); assert.equal(off.value, 'non');
});
test('modèle : par agent selon son IA, règle de l’équipe à la majorité, exceptions, retour en automatique signalé', () => {
  const a = agent('Alice', '/A', { models: { claude: { model: 'opus', reset: null } } }), b = agent('Bob', '/A', { models: { claude: { model: 'opus', reset: null } } }), c = agent('Chloe', '/A', { models: { claude: { model: '', reset: { model: 'vieux-1', date: '27/12/2026' } } } }), d = agent('Dan', '/A', { tool: 'codex' });
  const snapshot = shot([a, b, c, d], [department('/A', 4)]); snapshot.tools.push({ id: 'codex', name: 'Codex', supported: true, available: true });
  const model = map.buildModel(snapshot, { agentTool: true, agentModel: true }), items = path => model.resolve(path).at(-1).items, own = x => items(model.pathOf(x)).find(i => i.id === 'model');
  assert.deepEqual(plain([a, c, d].map(x => [own(x).value, own(x).control.provider])), [['opus', 'claude'], ['automatique', 'claude'], ['automatique', 'codex']]);
  assert.match(own(c).extra, /vieux-1 n’était plus disponible : remis en automatique le 27\/12\/2026/); assert.equal(own(a).extra, '');
  assert.deepEqual(plain(items(['team']).filter(i => i.id.startsWith('model:')).map(i => [i.title, i.value])), [['Modèle avec Claude', 'opus · 1 exception'], ['Modèle avec Codex', 'automatique']]);
  assert.equal(map.buildModel(snapshot, { agentTool: true }).resolve(model.pathOf(a)).at(-1).items.some(i => i.id === 'model'), false);
});
test('nouvel agent : proposé dans l’équipe et dans chaque département lisible, seulement si la création est possible', () => {
  const a = agent('Alice', '/A'), b = agent('Bob', '/B'), snap = shot([a, b], [department('/A', 1), department('/B', 1), department('/C', 0, { missing: true })]);
  const model = map.buildModel(snap, { createAgent: true }), last = path => { const n = model.resolve(path).at(-1); return [n.title, n.control?.root]; };
  assert.deepEqual(plain(last(['new'])), ['Nouvel agent', '']); assert.deepEqual(plain(last(['dept:/B', 'new'])), ['Nouvel agent', '/B']);
  assert.equal(last(['dept:/C', 'new'])[0], 'C'); assert.equal(map.buildModel(snap).resolve(['new']).length, 1);
  assert.equal(map.search(model, 'nouvel agent').length, 1);
});

test('tâches planifiées : actives d’abord, état et horaire, tournée du pilote comprise, réglages non doublés dans la recherche', () => {
  const v = agent('Vincent', '/A', { pilotRound: { enabled: false, hours: 48 }, team: { members: [] } }), a = agent('Alice', '/A', { schedulesNote: 'Lecture incomplète : Codex.', schedules: [{ name: 'Bilan', host: 'Claude', schedule: 'Le 1er de chaque mois à 8 h', state: 'Désactivée' }, { name: 'Tri', host: 'Claude', schedule: 'Tous les jours à 8 h', state: 'Active' }, { name: 'Veille', host: 'Claude', schedule: 'Chaque lundi à 9 h', state: 'Partie dans le cloud', detail: 'Copie locale arrêtée.' }] });
  const model = map.buildModel(shot([v, a], [department('/A', 2)], [team(v, [a])]), { every: { round: { 48: 'tous les 2 jours' }, meeting: {} }, canMeet: () => false }), rhythm = x => model.themesOf(x).find(t => t.id === 'rhythm');
  assert.equal(rhythm(a).title, 'Tâches planifiées'); assert.equal(rhythm(a).summary, '1 activée sur 3 · 1 dans le cloud'); assert.equal(rhythm(a).warning, 'Lecture incomplète : Codex.');
  assert.deepEqual(plain(rhythm(a).items.map(i => [i.title, i.value, i.tag])), [['Tri', 'Tous les jours à 8 h', 'activée'], ['Bilan', 'Le 1er de chaque mois à 8 h', 'désactivée'], ['Veille', 'Chaque lundi à 9 h', 'dans le cloud']]);
  assert.deepEqual(plain(rhythm(v).items.map(i => [i.title, i.value, i.tag])), [['Tournée du pilote', 'tous les 2 jours', 'désactivée']]);
  assert.equal(map.search(model, 'tournée du pilote').length, 1); assert.deepEqual(plain(model.themesOf(a).map(t => t.id).slice(-2)), ['memory', 'rhythm']);
  assert.equal(model.resolve(['all:rhythm']).at(-1).title, 'Tâches planifiées');
});
