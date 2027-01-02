import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { auditAgent, buildHealthReport } from './health.mjs';
import { tables, discover } from './lib.mjs';
const files = ['README.md', 'NOYAU-instructions-projet.md', 'noyau-local.md', 'principles.md', 'learned-rules.md', 'examples.md', 'mistakes.md', 'operational-state.md', 'objectives.md', 'capabilities.md', 'VERSION.md'];
const records = () => Object.fromEntries(files.map(file => [file, { text: `# Exemple\n[fin de ${file}]\n` }]));
const agent = { path: 'C:/agent', version: '0.42.0' };
test('santé : marqueurs de fin réels, fichiers facultatifs et version non couverte', () => {
  assert.deepEqual(auditAgent(agent, records(), tables).findings, []);
  const data = records(); data['NOYAU-instructions-projet.md'].text = '[fin de NOYAU-instructions-projet.md]\nDu texte après le marqueur.';
  const bad = auditAgent(agent, data, tables).findings;
  assert.equal(bad.length, 1); assert.equal(bad[0].rule, 'END_MARKER'); assert.equal(bad[0].line, 2);
  const old = auditAgent({ ...agent, version: '0.9.0' }, {}, tables).findings;
  assert.deepEqual(old.map(f => f.rule), ['VERSION_PROFILE']); assert.equal(old[0].severity, 'review');
});
test('santé : absence attendue et lecture impossible restent des diagnostics différents', () => {
  const data = records(); data['capabilities.md'] = { error: 'ENOENT' }; data['examples.md'] = { error: 'EACCES' };
  const findings = auditAgent(agent, data, tables).findings;
  assert.equal(findings.find(f => f.rule === 'FILE_MISSING').severity, 'confirmed');
  assert.equal(findings.find(f => f.rule === 'FILE_UNREADABLE').severity, 'review');
});
test('santé : aucune et attentes ne sont pas des recommandations manquantes ; doublons sourcés', () => {
  const data = records();
  data['operational-state.md'].text = '## Points chauds\n| # | Sujet | Type | Recommandation |\n|---|---|---|---|\n| 1 | Choisir ? | décision | aucune, il manque X |\n| 2 | Attendre | attente | sans objet |\n| 3 | Autre choix ? | décision | |\n| 3 | Doublon ? | décision | Choisir A. |\n[fin de operational-state.md]';
  const findings = auditAgent(agent, data, tables).findings;
  assert.equal(findings.filter(f => f.rule === 'RECOMMENDATION_MISSING').length, 1);
  assert.equal(findings.find(f => f.rule === 'RECOMMENDATION_MISSING').line, 6);
  assert.equal(findings.find(f => f.rule === 'DUPLICATE_ID').line, 7);
  data['operational-state.md'].text = '## Points chauds\n| # | Sujet | Type | Depuis |\n|---|---|---|---|\n| 1 | Choisir ? | décision | hier |\n[fin de operational-state.md]';
  assert.ok(!auditAgent({ ...agent, version: '0.41.0' }, data, tables).findings.some(f => f.rule === 'RECOMMENDATION_MISSING'));
});
test('santé : la version déclarée 0.43 a son profil, dont le recollage', () => {
  const current = { ...agent, version: '0.43.0' };
  const missing = auditAgent(current, { ...records(), 'noyau/recollage.md': { error: 'ENOENT' } }, tables).findings;
  assert.deepEqual(missing.map(f => [f.rule, f.file]), [['FILE_MISSING', 'noyau/recollage.md']]);
  const data = records();
  data['noyau/recollage.md'] = { text: '# Recollage\n[fin de recollage.md]\n' };
  assert.deepEqual(auditAgent(current, data, tables).findings, []);
  data['noyau/recollage.md'].text = '# Recollage\n[fin de noyau/recollage.md]\n';
  assert.equal(auditAgent(current, data, tables).findings[0].rule, 'END_MARKER');
  assert.equal(auditAgent(agent, records(), tables).findings.some(f => f.file === 'noyau/recollage.md'), false);
});
test('santé : un fichier à la racine du compagnon n’est pas une absence', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-health-outside-'));
  const agentDir = path.join(root, 'agent'), memory = path.join(agentDir, 'ai-memory');
  await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const file of files) {
    const text = file === 'VERSION.md' ? '| | |\n|---|---|\n| Version courante | 0.43.0 |\n[fin de VERSION.md]\n' : `# Exemple\n[fin de ${file}]\n`;
    await writeFile(path.join(file === 'README.md' ? agentDir : memory, file), text);
  }
  await writeFile(path.join(memory, 'noyau', 'recollage.md'), '# Recollage\n[fin de recollage.md]\n');
  const report = await buildHealthReport({ scannedAt: new Date().toISOString(), agents: [{ path: agentDir, version: '0.43.0', texts: {} }], coordination: { groups: [] }, missions: { groups: [], unresolved: [] } }, tables);
  const findings = report.agents[0].findings;
  assert.equal(findings.some(f => f.rule === 'FILE_MISSING'), false);
  assert.deepEqual(findings.filter(f => f.file === 'README.md').map(f => [f.rule, f.severity]), [['FILE_OUTSIDE', 'review']]);
});
test('santé : récidences groupées par agent distinct et découverte sans écriture', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-health-'));
  for (const name of ['A', 'B']) {
    const memory = path.join(root, name, 'ai-memory'); await mkdir(memory, { recursive: true });
    for (const [file, record] of Object.entries(records())) await writeFile(path.join(memory, file), file === 'VERSION.md' ? '| | |\n|---|---|\n| Version courante | 0.42.0 |\n[fin de VERSION.md]' : record.text);
    await writeFile(path.join(memory, 'examples.md'), 'Sans marqueur');
  }
  const before = await readFile(path.join(root, 'A/ai-memory/examples.md'), 'utf8');
  const data = await discover([root]);
  const repeated = data.health.recurring.find(g => g.rule === 'END_MARKER');
  assert.equal(repeated.agents.length, 2); assert.equal(repeated.occurrences, 2);
  assert.equal(await readFile(path.join(root, 'A/ai-memory/examples.md'), 'utf8'), before);
  assert.equal((await readdir(path.join(root, 'A/ai-memory'))).length, files.length);
});
test('santé : 0.44 et 0.45 gardent le profil 0.43 ; chaque constat dit quoi faire', () => {
  for (const version of ['0.44.0', '0.45.0', '0.45.1']) {
    const findings = auditAgent({ ...agent, version }, { ...records(), 'noyau/recollage.md': { error: 'ENOENT' } }, tables).findings;
    assert.deepEqual(findings.map(f => [f.rule, f.file]), [['FILE_MISSING', 'noyau/recollage.md']]);
    assert.match(findings[0].action, /Proposer un correctif/);
  }
  const unknown = auditAgent({ ...agent, version: '0.61.0' }, records(), tables).findings;
  assert.equal(unknown[0].rule, 'VERSION_PROFILE'); assert.match(unknown[0].action, /Rien à faire/);
});
test('santé : un fichier renommé par un écart assumé de VERSION.md est lu sous son nom', async () => {
  const { declaredRenames } = await import('./health.mjs');
  const version = '# Version\n\n## Historique\n\noperational-state.md s’appelle x.md (hors section : ignoré)\n\n## Écarts assumés par rapport au gabarit\n\n- **E1** : `operational-state.md` s\'appelle `business-state.md`, et l\'écran le reçoit sous le nom operational-state.md.\n- E2 : `README.md` devient `../hors.md`.\n\n## Rotations\n\n_Aucune._\n[fin de VERSION.md]\n';
  assert.deepEqual(declaredRenames(version), { 'operational-state.md': 'business-state.md' });
  assert.deepEqual(declaredRenames('# Version\n\n## Écarts assumés par rapport au gabarit\n\nAucun à ce jour.\n'), {});
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-ecart-')), memory = path.join(root, 'ai-memory');
  await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const file of files.filter(f => f !== 'operational-state.md' && f !== 'VERSION.md')) await writeFile(path.join(memory, file), `# x\n[fin de ${file}]\n`);
  await writeFile(path.join(memory, 'noyau', 'recollage.md'), '# x\n[fin de recollage.md]\n');
  await writeFile(path.join(memory, 'business-state.md'), '# État\n[fin de business-state.md]\n');
  const texts = { 'VERSION.md': version };
  await writeFile(path.join(memory, 'VERSION.md'), version);
  const report = await buildHealthReport({ agents: [{ path: root, version: '0.45.1', texts }] }, tables);
  assert.deepEqual(report.agents[0].findings, []);
  await writeFile(path.join(memory, 'business-state.md'), '# État\n[fin de operational-state.md]\n');
  const cut = (await buildHealthReport({ agents: [{ path: root, version: '0.45.1', texts }] }, tables)).agents[0].findings;
  assert.deepEqual(cut.map(f => [f.rule, f.file]), [['END_MARKER', 'business-state.md']]);
});
test('santé : profils 0.46 et 0.47, module des délégations et lignes attendues', async () => {
  const { healthProfile } = await import('./health.mjs');
  assert.ok(healthProfile('0.46.0').required.includes('noyau/delegations.md'));
  assert.equal(healthProfile('0.47.0').delegations.length, 6);
  assert.equal(healthProfile('0.45.1').required.includes('noyau/delegations.md'), false);
  const data = records(); data['noyau/recollage.md'] = { text: '[fin de recollage.md]\n' }; data['noyau/delegations.md'] = { text: '[fin de delegations.md]\n' };
  const agent47 = { path: 'C:/a', version: '0.47.0', delegations: [{ name: 'Tri de volume', state: 'active' }], delegationProgress: { volumes: [], cuts: [], duplicates: [], queue: 0, queueReadable: true } };
  const findings = auditAgent(agent47, data, tables).findings;
  assert.deepEqual(findings.map(f => f.rule), ['DELEGATIONS_INCOMPLETE']);
  assert.match(findings[0].detail, /Doublons de synchro/);
});
test('santé : la maintenance de base reste à regarder, et dit quand l’agent s’en charge seul', () => {
  const facts = { volumes: [{ file: 'mistakes.md', size: 105800, ceiling: 24000, over: 341 }], cuts: [{ file: 'hotes/claude.md', size: 24000, ceiling: 12000, over: 100, part: 'Constaté ici' }], duplicates: ['report (1).md'], queue: 26, queueReadable: true };
  const without = auditAgent({ ...agent, delegationProgress: facts }, records(), tables).findings;
  assert.deepEqual(without.map(f => f.rule).sort(), ['QUEUE_PENDING', 'SYNC_DUPLICATE', 'VOLUME_OVER', 'VOLUME_OVER']);
  assert.ok(without.every(f => f.severity === 'review'));
  assert.match(without.find(f => f.file === 'hotes/claude.md').detail, /Constaté ici/);
  const delegations = ['Tri de volume', 'Découpe préparée', 'Intégration de la file', 'Doublons de synchro'].map(name => ({ name, state: 'active', value: 0, threshold: '+0 %' }));
  const withDelegations = auditAgent({ ...agent, delegations, delegationProgress: facts }, records(), tables).findings;
  for (const f of withDelegations) assert.match(f.action, /délégation/);
  const below = auditAgent({ ...agent, delegations: [{ name: 'Tri de volume', state: 'active', value: 400, threshold: '+400 %' }], delegationProgress: { ...facts, cuts: [], duplicates: [], queue: 0 } }, records(), tables).findings;
  assert.match(below[0].action, /Sous le seuil/);
});
test('santé : chaque fichier exigé par un profil est lu, dont les modules 0.46 et 0.48', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-health-048-'));
  const agentDir = path.join(root, 'agent'), memory = path.join(agentDir, 'ai-memory');
  await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const file of files) {
    const text = file === 'VERSION.md' ? '| | |\n|---|---|\n| Version courante | 0.48.0 |\n[fin de VERSION.md]\n' : `# Exemple\n[fin de ${file}]\n`;
    await writeFile(path.join(file === 'README.md' ? agentDir : memory, file), text);
  }
  for (const name of ['recollage', 'delegations', 'maintenance-pilote']) await writeFile(path.join(memory, 'noyau', `${name}.md`), `# Module\n[fin de ${name}.md]\n`);
  const report = await buildHealthReport({ scannedAt: new Date().toISOString(), agents: [{ path: agentDir, version: '0.48.0', texts: {} }], coordination: { groups: [] }, missions: { groups: [], unresolved: [] } }, tables);
  assert.deepEqual(report.agents[0].findings.filter(f => f.rule === 'FILE_MISSING').map(f => f.file), []);
});

test('Docteur : les profils 0.50 et 0.51 gardent les fichiers de la 0.48', async () => {
  const { healthProfile } = await import('./health.mjs');
  assert.deepEqual(healthProfile('0.50.0').required, healthProfile('0.48.0').required);
  assert.deepEqual(healthProfile('0.51.0').required, healthProfile('0.48.0').required);
  assert.deepEqual(healthProfile('0.52.0').required, [...healthProfile('0.48.0').required, 'noyau/salon.md']);
  assert.ok(healthProfile('0.52.0').optional.includes('repliques.md'));
  assert.deepEqual(healthProfile('0.53.0').required, [...healthProfile('0.52.0').required, 'noyau/reunion.md']);
  assert.ok(healthProfile('0.53.0').optional.includes('bonnes-pratiques.md'));
  assert.deepEqual(healthProfile('0.54.0').required, healthProfile('0.53.0').required);
  assert.equal(healthProfile('0.54.0').fixedFields, true); assert.equal(healthProfile('0.53.0').fixedFields, false);
  assert.deepEqual(healthProfile('0.57.0').required, healthProfile('0.54.0').required); assert.ok(healthProfile('0.57.0').optional.includes('modele.md'));
  assert.deepEqual(healthProfile('0.58.0').required, [...healthProfile('0.57.0').required, 'noyau/capacites.md']);
  assert.deepEqual(healthProfile('0.59.0').required, healthProfile('0.58.0').required);
  assert.deepEqual(healthProfile('0.60.0').required, healthProfile('0.59.0').required); assert.ok(healthProfile('0.60.0').optional.includes('choix-courants.md')); assert.ok(healthProfile('0.60.0').delegations.includes('Choix courants')); assert.ok(!healthProfile('0.59.0').delegations.includes('Choix courants'));
  assert.equal(healthProfile('0.61.0'), null);
});

// 29/12/2026 : le profil 0.58 exigeait noyau/capacites.md, absent de la liste des fichiers lus. Tous les compagnons 0.58 étaient dits malades.
test('santé : dans chaque version contrôlée, un compagnon complet n’a aucun fichier absent, et un module retiré se voit', async () => {
  const { healthProfile } = await import('./health.mjs'); let versions = 0;
  for (let minor = 0; minor < 100; minor++) {
    const version = `0.${minor}.0`, profile = healthProfile(version); if (!profile) continue; versions++;
    const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-profil-')), memory = path.join(directory, 'ai-memory'); await mkdir(path.join(memory, 'noyau'), { recursive: true });
    for (const file of profile.required) await writeFile(path.join(memory, file), `# x\n[fin de ${file.split('/').at(-1)}]\n`);
    const read = async () => (await buildHealthReport({ agents: [{ path: directory, version, texts: {} }] }, tables)).agents[0].findings.filter(f => f.rule.startsWith('FILE_')).map(f => [f.rule, f.file]);
    assert.deepEqual(await read(), [], version);
    const last = profile.required.at(-1); await rm(path.join(memory, last)); assert.deepEqual(await read(), [['FILE_MISSING', last]], version);
  }
  assert.ok(versions >= 18);
});
test('santé : un fichier que le contrôle n’a pas lu n’est pas dit absent', () => {
  const { 'examples.md': _, ...partial } = records(), findings = auditAgent(agent, partial, tables).findings;
  assert.deepEqual(findings.map(f => [f.rule, f.severity]), [['FILE_UNREADABLE', 'review']]);
});
