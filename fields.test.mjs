import test from 'node:test';
import assert from 'node:assert/strict';
import { keyLine, versionLine, gradeLines, formFindings, GRADE_KEYS } from './fields.mjs';
import { tables, parse, parseVersion } from './lib.mjs';
import { auditAgent } from './health.mjs';

const VERSION = '# Version du gabarit\n\nGabarit : compagnon\nVersion courante : 0.54.0\nAlignée sur : v0.54.0 au commit abc1234\n\n[fin de VERSION.md]\n';
const GRADES = '### Grades actuels\n\n> Une ligne par compétence.\n\nCompétence : C01 : revue de presse · Grade : junior · Depuis le : 30/10/2026 · Accordé par : JC\nCompétence : `<C02 : identifiant>` · Grade : stagiaire · Depuis le : `<jj/mm/aaaa>` · Accordé par : activation\n';
const findings = records => formFindings(Object.fromEntries(Object.entries(records).map(([f, text]) => [f, { text }])), tables);

test('forme fixe : une ligne « Clé : valeur · Clé : valeur », les clés suivantes après « · » seulement', () => {
  assert.deepEqual(keyLine('Compétence : C01 : revue · presse · Grade : junior · Depuis le : 01/12/2026 · Accordé par : JC', GRADE_KEYS), { 'Compétence': 'C01 : revue · presse', Grade: 'junior', 'Depuis le': '01/12/2026', 'Accordé par': 'JC' });
  assert.equal(keyLine('Le Grade : junior', GRADE_KEYS), null);
});
test('forme fixe : version et grades lus en ligne, les tableaux d’avant en repli', () => {
  assert.equal(versionLine(VERSION), '0.54.0'); assert.equal(parseVersion(VERSION), '0.54.0');
  assert.equal(parseVersion('| | |\n|---|---|\n| **Version courante** | **0.53.0** |'), '0.53.0');
  assert.equal(parseVersion('```\nVersion courante : 9.9.9\n```\n'), null);
  assert.deepEqual(gradeLines(GRADES).map(r => r.values['Compétence']), ['C01 : revue de presse', '<C02 : identifiant>']);
  assert.deepEqual(parse({ 'capabilities.md': GRADES }).competencies.map(c => [c.name, c.grade, c.since, c.decidedBy]), [['C01 : revue de presse', 'junior', '30/10/2026', 'JC']]);
  const old = '## Grades actuels\n| Compétence | Grade | Depuis le | Accordé par |\n|---|---|---|---|\n| C01 : recherche | **senior** | 01/11/2026 | JC |';
  assert.deepEqual(parse({ 'capabilities.md': old }).competencies.map(c => c.grade), ['senior']);
});
test('Docteur 0.54 : une forme juste ne donne aucun constat', () => {
  const capabilities = GRADES + '\n## Registre des ouvertures\n| Date | Capacité | Décision | Par | Rappels |\n|---|---|---|---|---|\n| 01/12/2026 | Envoi · C01 | en attente | | 02/12/2026 |\n| 01/11/2026 | Lecture | accordé, plus en attente | JC | |\n';
  const state = '## Points chauds : ce qui attend une décision\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 1 | Publier ? | JC | décision | 01/12/2026 | oui |\n';
  const mistakes = '## M001 : Délai\nStatut        : **corrigée** depuis le 01/12/2026\n';
  assert.deepEqual(findings({ 'VERSION.md': VERSION, 'capabilities.md': capabilities, 'operational-state.md': state, 'mistakes.md': mistakes }), []);
});
test('Docteur 0.54 : chaque dérive est vue, avec sa ligne', () => {
  const out = findings({
    'VERSION.md': '| | |\n|---|---|\n| **Version courante** | **0.54.0** |\n',
    'capabilities.md': '### Grades actuels\n| Compétence | Grade |\n|---|---|\n| C01 | junior |\nCompétence : C02 · Grade : confirmé · Depuis le : 01/12/2026 · Accordé par : JC\nCompétence : C03 · Grade : junior · Depuis : 01/12/2026\n\n## Registre\n| Date | Capacité | Décision prise | Par | Rappels |\n|---|---|---|---|---|\n',
    'operational-state.md': '## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 1 | Publier ? | JC | Décision urgente | 01/12/2026 | oui |\n',
    'mistakes.md': '## M001 : Délai\n**Statut** : ouverte\n## M002 : Autre\nStatut : en cours\n',
    'equipe.md': '## Les membres\n| Membre | Projet | Rapport | Tâche programmée | Passage attendu | Relançable | Décisions | Consignes | Ce qu\'il m\'adresse | Depuis le |\n|---|---|---|---|---|---|---|---|---|---|\n| Amandine | A | r | t | p | oui | oui (depuis lundi) | non | x | 01/12/2026 |\n'
  });
  const seen = out.map(f => `${f.file}:${f.line}`);
  assert.deepEqual(seen, ['VERSION.md:1', 'capabilities.md:2', 'capabilities.md:5', 'capabilities.md:6', 'capabilities.md:9', 'operational-state.md:4', 'equipe.md:4', 'mistakes.md:1', 'mistakes.md:3']);
  assert.match(out.find(f => f.file === 'capabilities.md' && f.line === 9).detail, /colonne 3 doit s’appeler « Décision »/);
});
test('Docteur 0.54 : « en attente » au milieu de la cellule est signalé, la forme exacte ne l’est pas', () => {
  const reg = rows => `## Registre\n| Date | Capacité | Décision | Par | Rappels |\n|---|---|---|---|---|\n${rows}`;
  assert.equal(findings({ 'capabilities.md': '### Grades actuels\n' + reg('| 01/12/2026 | X | en attente (relancé lundi) | | |\n') }).length, 1);
  assert.equal(findings({ 'capabilities.md': '### Grades actuels\n' + reg('| 01/12/2026 | X | toujours en attente | | |\n') }).length, 1);
  assert.equal(findings({ 'capabilities.md': '### Grades actuels\n' + reg('| 01/12/2026 | X | en attente | | |\n') }).length, 0);
});
test('Docteur : la forme fixe n’est contrôlée qu’à partir de la 0.54, en « À régler »', () => {
  const files = ['README.md', 'NOYAU-instructions-projet.md', 'noyau-local.md', 'principles.md', 'learned-rules.md', 'examples.md', 'mistakes.md', 'operational-state.md', 'objectives.md', 'capabilities.md', 'VERSION.md', 'noyau/recollage.md', 'noyau/delegations.md', 'noyau/maintenance-pilote.md', 'noyau/salon.md', 'noyau/reunion.md'];
  const records = Object.fromEntries(files.map(f => [f, { text: f === 'VERSION.md' ? '| | |\n|---|---|\n| Version courante | 0.54.0 |\n[fin de VERSION.md]\n' : f === 'capabilities.md' ? '### Grades actuels\n[fin de capabilities.md]\n' : `# x\n[fin de ${f.split('/').at(-1)}]\n` }]));
  const base = { path: '/a', delegations: [] };
  assert.deepEqual(auditAgent({ ...base, version: '0.53.0' }, records, tables).findings.filter(f => f.rule === 'FIELD_FORM'), []);
  const found = auditAgent({ ...base, version: '0.54.0' }, records, tables).findings.filter(f => f.rule === 'FIELD_FORM');
  assert.deepEqual(found.map(f => [f.file, f.severity]), [['VERSION.md', 'confirmed']]);
  assert.match(found[0].action, /Proposer un correctif avec l’IA/);
});
test('Docteur 0.54 : le premier mot fait foi, comme pour la lecture (virgule, parenthèse, gras)', () => {
  const mistakes = '## M016 : Onze décisions\nStatut : corrigée, depuis le 20/12/2026 (onze reçus ; PR012, non prouvée) ← journal/x.md\n## M017 : Autre\nStatut : **résolue** (le 21/12/2026)\n## M018 : Encore\nStatut : en cours\n';
  const grades = '### Grades actuels\nCompétence : C01 · Grade : **junior** (depuis la revue) · Depuis le : 01/12/2026 · Accordé par : JC\nCompétence : C02 · Grade : non évaluée, première évaluation due · Depuis le : 01/12/2026 · Accordé par : migration\n';
  const out = findings({ 'mistakes.md': mistakes, 'capabilities.md': grades });
  assert.deepEqual(out.map(f => `${f.file}:${f.line}`), ['mistakes.md:5']);
  assert.equal(parse({ 'mistakes.md': mistakes }).items.filter(i => i.file === 'mistakes.md').length, 1);
});

test('Docteur 0.54 : la note en italique du gabarit sous « Grades actuels » n’est pas un grade', () => {
  const grades = "### Grades actuels\n\nCompétence : C01 · Grade : stagiaire · Depuis le : 20/12/2026 · Accordé par : JC\n\n_Une compétence migrée porte le grade `non évaluée` jusqu'à\nsa première évaluation. Elle ne reçoit pas stagiaire d'office : ce serait\nrendre un jugement sans évaluation._\n\nstagiaire écrit en prose hors note\n";
  const out = findings({ 'capabilities.md': grades });
  assert.deepEqual(out.map(f => `${f.file}:${f.line}`), ['capabilities.md:9']);
});
