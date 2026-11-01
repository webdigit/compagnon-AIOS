import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { auditAgent } from './health.mjs';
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
