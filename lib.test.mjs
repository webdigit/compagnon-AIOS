import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, tables, discover, parseVersion, coordinationGraph } from './lib.mjs';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('erreurs : seules les recommandations explicites et uniques peuvent être acceptées', () => {
  const make = recommendation => `## M065 : Faux urgent\nStatut : ouverte\nRègle générée : R159.\n${recommendation}\n`;
  const read = text => parse({ 'mistakes.md': text }).items[0];
  assert.equal(read(make('')).decisionKey, undefined);
  const text = make('**Recommandation :** Vérifier les preuves avant de qualifier.');
  const item = read(text);
  assert.equal(item.sourceId, 'M065'); assert.equal(item.file, 'mistakes.md'); assert.equal(item.line, 1);
  assert.equal(item.recommendation, 'Vérifier les preuves avant de qualifier.'); assert.equal(item.acceptanceReason, '');
  assert.notEqual(read(text.replace('Vérifier les preuves', 'Croiser les preuves')).decisionKey, item.decisionKey);
  for (const value of ['aucune, il manque le contexte', 'sans objet']) assert.ok(read(make(`Recommandation : ${value}`)).acceptanceReason);
  assert.ok(read(text + text).acceptanceReason);
  assert.ok(read(make('Recommandation : Choisir A\nRecommandation : Choisir B')).acceptanceReason);
  assert.equal(read(make('```markdown\nRecommandation : Exemple seulement\n```')).decisionKey, undefined);
});

test('décisions 0.42 : points chauds avec recommandation facultative et source repérable', () => {
  const legacy = '## Points chauds\n| # | Sujet | Attente | Type | Depuis |\n|---|---|---|---|---|\n| 7 | Quelle option ? | Opérateur | décision | 01/11/2026 |';
  const old = parse({ 'operational-state.md': legacy }).items[0];
  assert.equal(old.kind, 'Décision'); assert.equal(old.recommendation, null); assert.ok(old.acceptanceReason);
  assert.equal(old.sourceId, '7'); assert.equal(old.file, 'operational-state.md'); assert.equal(old.line, 4);
  const current = '## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 7 | Quelle option ? | Opérateur | décision | 01/11/2026 | Choisir A : délai plus court. |';
  const decision = parse({ 'operational-state.md': current }).items[0];
  assert.equal(decision.recommendation, 'Choisir A : délai plus court.');
  assert.equal(decision.acceptanceReason, ''); assert.equal(decision.agreementScope, null);
  assert.equal(decision.sourceId, '7'); assert.equal(decision.line, 4);
});

test('décisions 0.42 : aucune et sans objet restent visibles mais non acceptables', () => {
  for (const value of ['sans objet', 'SANS OBJET', 'aucune', 'AUCUNE', 'aucune, il me manque X', 'Aucune : cette décision n’appartient qu’à toi', 'aucune il me manque X', 'aucune—il me manque X']) {
    const text = `## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 2 | Quel choix ? | Opérateur | décision | 01/11/2026 | ${value} |`;
    const item = parse({ 'operational-state.md': text }).items[0];
    assert.equal(item.recommendation, value); assert.ok(item.acceptanceReason, value);
    const report = `## En attente d'une décision\n| # | Sujet | Recommandation |\n|---|---|---|\n| 2 | Quel choix ? | ${value} |`;
    const reportItem = parse({ 'report.md': report }).items[0];
    assert.equal(reportItem.recommendation, value); assert.ok(reportItem.acceptanceReason, value);
  }
  const waiting = parse({ 'operational-state.md': '## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 3 | Attendre le devis | Fournisseur | attente | 01/11/2026 | sans objet |' }).items[0];
  assert.equal(waiting.kind, 'Attente'); assert.equal(waiting.decisionKey, undefined);
});

test('décisions 0.42 : lecture par nom de colonne et extension de portée facultative', () => {
  const text = '## Points chauds\n| Recommandation | Depuis | Sujet | # | Type | Attente |\n|---|---|---|---|---|---|\n| Choisir B. | 01/11/2026 | Quel choix ? | 8 | décision | Opérateur |';
  const item = parse({ 'operational-state.md': text }).items[0];
  assert.equal(item.recommendation, 'Choisir B.'); assert.equal(item.sourceId, '8'); assert.equal(item.acceptanceReason, '');
  const extended = text.replace('| Attente |', "| Attente | Portée de l'accord |").replace('|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|').replace('| Opérateur |', '| Opérateur | Préparer le brouillon seulement. |');
  assert.equal(parse({ 'operational-state.md': extended }).items[0].agreementScope, 'Préparer le brouillon seulement.');
  assert.equal(parse({ 'operational-state.md': extended.replace('Préparer le brouillon seulement.', 'Aucune action externe autorisée.') }).items[0].agreementScope, 'Aucune action externe autorisée.');
});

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
