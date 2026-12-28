import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { companionFolderName, companionProfile, creationDestination, creationPrompt, installCompanion, installPublishedCompanion, selectedCreationRoot, tarExecutable } from './companion-create.mjs';

const run = promisify(execFile);

async function gabarit(root) {
  await mkdir(path.join(root, 'template'), { recursive: true });
  await mkdir(path.join(root, 'entrees'), { recursive: true });
  await mkdir(path.join(root, '.git'), { recursive: true });
  await writeFile(path.join(root, 'template', 'VERSION.md'), '| Version courante | <à remplir> |\n\n[fin de VERSION.md]\n');
  await writeFile(path.join(root, 'template', 'NOYAU-instructions-projet.md'), 'noyau\n');
  await writeFile(path.join(root, 'template', 'equipe.md'), 'coordination\n');
  await writeFile(path.join(root, 'template', 'paire.md'), 'paire\n');
  await writeFile(path.join(root, '.git', 'config'), 'secret\n');
  for (const file of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', 'README.md']) await writeFile(path.join(root, 'entrees', file), file);
}

test('le nom et l’emplacement d’un nouveau compagnon sont explicites', () => {
  const first = path.join(os.tmpdir(), 'aios-racine-une');
  const second = path.join(os.tmpdir(), 'aios-racine-deux');
  assert.equal(selectedCreationRoot([first]), path.resolve(first));
  assert.equal(selectedCreationRoot([first, second]), '');
  assert.throws(() => creationDestination([first, second], '', 'Neuf'), /Choisissez l’emplacement/);
  assert.throws(() => creationDestination([first], second, 'Neuf'), /dossiers suivis/);
  assert.equal(creationDestination([first, second], second, ' Neuf ').destination, path.resolve(second, 'Neuf'));
  assert.throws(() => companionFolderName('CON'), /pas utilisable/);
  assert.throws(() => companionFolderName('ai-memory'), /réservé/);
  assert.throws(() => companionFolderName('../Neuf'), /pas utilisable/);
  assert.match(creationPrompt('0.43.0'), /0\.43\.0/);
  assert.match(creationPrompt('0.43.0'), /accord explicite/);
});

test('la fiche remplie sur la Carte part dans la première demande, avec l’accord limité à elle', () => {
  const prompt = creationPrompt({ version: '0.55.0', profile: { name: ' Camille ', role: 'Rédiger\nles publications', mission: 'Pour l’agence.\r\n\r\nDeux par semaine.', limits: 'Citer un client\u0007', habits: '' } });
  assert.match(prompt, /- Nom de l’agent : Camille\n- Première compétence : Rédiger les publications\n- Mission : Pour l’agence\.\n  Deux par semaine\.\n- Ne fait jamais : Citer un client\n/);
  assert.ok(!prompt.includes('- Façon de travailler')); assert.match(prompt, /sans me redemander/); assert.match(prompt, /n’est pas dans la fiche, propose, puis attends mon accord explicite/); assert.match(prompt, /0\.55\.0 comme version courante/);
  assert.equal(creationPrompt({ version: '0.55.0' }), creationPrompt('0.55.0')); assert.equal(companionProfile(null), null);
  assert.throws(() => companionProfile({ name: 'Camille' }), /un nom et un rôle/); assert.throws(() => companionProfile({ name: 'C', role: 'R', mission: 'x'.repeat(1501) }), /Mission/);
  // La demande la plus longue tient dans la limite du terminal (terminalCommand).
  assert.ok(creationPrompt({ version: '0.55.0', profile: { name: 'x'.repeat(80), role: 'x'.repeat(160), mission: 'x'.repeat(1500), limits: 'x'.repeat(1000), habits: 'x'.repeat(1000) } }).length < 8000);
});

test('la copie pose le gabarit sans équipe, paire ni dépôt git', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-gabarit-'));
  const source = path.join(root, 'repo');
  const destination = path.join(root, 'parc', 'Neuf');
  await gabarit(source);
  await mkdir(path.join(root, 'parc'));
  await installCompanion(source, destination);
  assert.match(await readFile(path.join(destination, 'ai-memory', 'VERSION.md'), 'utf8'), /\[fin de VERSION.md\]/);
  assert.equal(await readFile(path.join(destination, 'CLAUDE.md'), 'utf8'), 'CLAUDE.md');
  await assert.rejects(stat(path.join(destination, 'ai-memory', 'equipe.md')));
  await assert.rejects(stat(path.join(destination, 'ai-memory', 'paire.md')));
  await assert.rejects(stat(path.join(destination, '.git')));
  await assert.rejects(stat(path.join(destination, 'README.md')));
  await assert.rejects(installCompanion(source, destination), /déjà ce nom/);
  await rm(root, { recursive: true, force: true });
});

test('une archive publiée est installée et une version absente ne crée rien', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-archive-'));
  const packed = path.join(root, 'repo');
  const archive = path.join(root, 'gabarit.tar.gz');
  const destination = path.join(root, 'parc', 'Neuf');
  await gabarit(packed);
  await mkdir(path.join(root, 'parc'));
  await run(tarExecutable(), ['-czf', archive, '-C', root, 'repo']);
  const bytes = await readFile(archive);
  const fetcher = async url => url.endsWith('/v0.43.0') ? new Response(bytes) : new Response('', { status: 404 });
  assert.equal(await installPublishedCompanion(destination, '0.43.0', { fetcher, temporaryDirectory: root }), '0.43.0');
  assert.equal(await readFile(path.join(destination, 'AGENTS.md'), 'utf8'), 'AGENTS.md');
  const missing = path.join(root, 'parc', 'Absent');
  await assert.rejects(installPublishedCompanion(missing, '9.9.9', { fetcher, temporaryDirectory: root }), /n’est pas publiée/);
  await assert.rejects(stat(missing));
  await rm(root, { recursive: true, force: true });
});
