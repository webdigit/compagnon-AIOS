import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDelegations, delegationPrompt } from './delegations.mjs';
import { parse } from './lib.mjs';

const capabilities = `# capabilities.md

## Délégations : ce que <OPÉRATEUR> accorde d'avance

| Délégation | Seuil | Ce que l'agent fait seul | État | Où en est |
|---|---|---|---|---|
| Intégration | 5 dépôts consécutifs intégrés sans correction, les autres conditions remplies | Ouvre la capacité | active | 3 sur 5 · 18/12/2026 |
| Tri de volume | Un fichier de mémoire à +100 % de son plafond | Sort ce qui sort sur accord | retirée |

## Registre

| Date | Capacité | Décision | Par | Rappels |
|---|---|---|---|---|
`;

test('les délégations se lisent avec leur état et le nombre du seuil', () => {
  const list = parseDelegations(capabilities);
  assert.deepEqual(list.map(d => [d.name, d.state, d.value, d.unit]), [['Intégration', 'active', 5, 'dépôts'], ['Tri de volume', 'retirée', 100, '%']]);
  assert.equal(parse({ 'capabilities.md': capabilities }).delegations.length, 2);
  assert.equal(list[0].noted, '3 sur 5 · 18/12/2026'); assert.equal(list[1].noted, '');
  assert.deepEqual(parseDelegations('# rien'), []);
});

test('la demande nomme la ligne, la valeur et ne touche à rien d’autre', () => {
  const list = parseDelegations(capabilities);
  const retire = delegationPrompt(list, { name: 'Intégration', action: 'retire' });
  assert.match(retire, /ligne « Intégration »/); assert.match(retire, /de « active » à « retirée »/); assert.match(retire, /Ne touche à rien d'autre/);
  assert.match(delegationPrompt(list, { name: 'Tri de volume', action: 'activate' }), /à « active »/);
  assert.match(delegationPrompt(list, { name: 'Tri de volume', action: 'threshold', value: 50 }), /remplace le nombre 100 par 50/);
});

test('une demande invalide est refusée', () => {
  const list = parseDelegations(capabilities);
  assert.throws(() => delegationPrompt(list, { name: 'Inconnue', action: 'retire' }), /introuvable/);
  assert.throws(() => delegationPrompt(list, { name: 'Intégration', action: 'activate' }), /déjà active/);
  assert.throws(() => delegationPrompt(list, { name: 'Intégration', action: 'threshold', value: 0 }), /entre 1 et 100/);
  assert.throws(() => delegationPrompt(list, { name: 'Intégration', action: 'threshold', value: '3; rm' }), /entier/);
  assert.throws(() => delegationPrompt(list, { name: 'Intégration', action: 'threshold', value: 5 }), /déjà en place/);
  assert.throws(() => delegationPrompt(list, { name: 'Intégration', action: 'efface' }), /non reconnue/);
});

test('le compteur lit le poids des fichiers et la file à intégrer', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const os = await import('node:os'); const path = await import('node:path');
  const { delegationProgress } = await import('./delegations.mjs');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'deleg-'));
  await mkdir(path.join(dir, 'ai-memory', '_a-integrer'), { recursive: true });
  await writeFile(path.join(dir, 'ai-memory', 'learned-rules.md'), 'x'.repeat(52000));
  await writeFile(path.join(dir, 'ai-memory', 'mistakes.md'), 'x'.repeat(1000));
  await writeFile(path.join(dir, 'ai-memory', '_a-integrer', 'depot-1.md'), 'd');
  await writeFile(path.join(dir, 'ai-memory', '_a-integrer', 'depot-2.md'), 'd');
  const progress = await delegationProgress(dir);
  assert.equal(progress.queue, 2);
  assert.deepEqual(progress.volumes[0], { file: 'learned-rules.md', size: 52000, ceiling: 40000, over: 30 });
});

test('0.47 : seuil à +0 %, découpe, fiche d’hôte comptée sur « Constaté ici », doublons', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const os = await import('node:os'); const path = await import('node:path');
  const { delegationProgress, delegationPrompt, parseDelegations, syncVariant } = await import('./delegations.mjs');
  const list = parseDelegations('## Délégations : x\n\n| Délégation | Seuil | Ce que l\'agent fait seul | État | Où en est |\n|---|---|---|---|---|\n| Tri de volume | Un fichier de mémoire à +100 % de son plafond | Trie | active | |\n| Doublons de synchro | 30 minutes sans écriture sur une variante de synchronisation d\'un fichier du dossier | Archive | active | |\n');
  assert.match(delegationPrompt(list, { name: 'Tri de volume', action: 'threshold', value: 0 }), /par 0/);
  assert.equal(list[1].value, 30);
  assert.ok(syncVariant('report (1).md')); assert.ok(syncVariant('mistakes (copie en conflit de PC).md')); assert.equal(syncVariant('report.md'), false);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'deleg47-'));
  await mkdir(path.join(dir, 'ai-memory', 'hotes'), { recursive: true });
  await writeFile(path.join(dir, 'ai-memory', 'noyau-local.md'), 'x'.repeat(37000));
  await writeFile(path.join(dir, 'ai-memory', 'report (1).md'), 'r');
  await writeFile(path.join(dir, 'ai-memory', 'hotes', 'claude.md'), '# Fiche\n## Du gabarit\n' + 'g'.repeat(14000) + '\n## Constaté ici\n' + 'c'.repeat(100) + '\n');
  const progress = await delegationProgress(dir);
  assert.equal(progress.cuts[0].file, 'noyau-local.md');
  const host = progress.cuts.find(c => c.file === 'hotes/claude.md');
  assert.ok(host.size < 200 && host.over < 0);
  assert.deepEqual(progress.duplicates, ['report (1).md']);
});
