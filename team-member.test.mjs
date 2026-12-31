import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { coordinationGraph, missionsGraph, parse } from './lib.mjs';
import { addPilotPrompt, addMemberPrompt, prepareTeamMember } from './team-member.mjs';

const HEAD = "| Membre | Projet | Rapport | Tâche programmée | Passage attendu | Relançable | Décisions | Consignes | Ce qu'il m'adresse | Depuis le |\n|---|---|---|---|---|---|---|---|---|---|";
const pairs = (name, dir, role) => `## Mes paires\n| Collègue | Son projet | Mon rôle |\n|---|---|---|\n| ${name} | ${name}, ${dir} | ${role} |\n`;
async function office(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-equipe-')); t.after(() => rm(root, { recursive: true, force: true }));
  const at = n => path.join(root, n), equipe = `## Les membres\n${HEAD}\n| Alice | Alice, ${at('Alice')} | r | aucune | aucun | non | oui | non | x | 01/12/2026 |\n`;
  const make = (name, memory) => ({ name, path: at(name), ...parse(memory) });
  const agents = [make('Vincent', { 'equipe.md': equipe, 'paire.md': pairs('Alice', at('Alice'), 'pilote') }), make('Alice', { 'paire.md': pairs('Vincent', at('Vincent'), 'exécutant') }), make('Hugo', {}), make('Paula', { 'equipe.md': '## Les membres\n' })];
  const graph = { coordination: coordinationGraph(agents), missions: missionsGraph(agents) }, by = Object.fromEntries(agents.map(a => [a.name, a]));
  const ask = (who, action, member, pilot = 'Vincent', text = equipe) => prepareTeamMember(graph, p => agents.find(a => a.path === p), by[who], { action, pilot: at(pilot), member: at(member) }, async () => text);
  return { at, by, ask, equipe };
}

test('équipe : la ligne dictée au pilote est relue par AIOS comme un membre au canal ouvert', async t => {
  const { at, by, ask, equipe } = await office(t), text = await ask('Vincent', 'add', 'Hugo');
  const cells = [...text.matchAll(/^- « [^»]+ » : (.*)$/gm)].map(m => m[1]); assert.equal(cells.length, 10);
  const agents = [{ ...by.Vincent, ...parse({ 'equipe.md': `${equipe}| ${cells.join(' | ')} |\n` }) }, by.Alice, by.Hugo], hugo = coordinationGraph(agents).groups[0].members[1];
  assert.equal(hugo.status, 'resolved'); assert.equal(hugo.targetPath, at('Hugo')); assert.equal(hugo.decisions, 'oui'); assert.equal(hugo.address, `${at('Hugo')}/handoff/Vincent/`);
  const member = await ask('Hugo', 'add', 'Hugo'); assert.ok(member.includes('« Coordonné par » : `Vincent`') && member.includes(`\`${at('Vincent')}/handoff/Hugo/\``));
});

test('équipe : les chemins Windows gardent leur séparateur', () => {
  const v = { name: 'Vincent', path: 'C:\\Claude\\Vincent' }, h = { name: 'Hugo', path: 'C:\\Claude\\Hugo' };
  assert.ok(addPilotPrompt(v, h, 'Hugo').includes('`C:\\Claude\\Hugo\\ai-memory\\report.md`')); assert.ok(addMemberPrompt(v, h, 'Hugo').includes('`C:\\Claude\\Vincent\\handoff\\Hugo\\`'));
});

test('équipe : le retrait vide les deux côtés, paire comprise', async t => {
  const { ask } = await office(t), pilot = await ask('Vincent', 'remove', 'Alice'), member = await ask('Alice', 'remove', 'Alice');
  assert.match(pilot, /Retire sa ligne de ai-memory\/equipe\.md/); assert.match(pilot, /la ligne du collègue Alice/);
  assert.match(member, /« Coordonné par » : `aucun`/); assert.match(member, /la ligne du collègue Vincent/); assert.match(member, /Consignes du coordinateur/);
});

test('équipe : une paire dont une mission est ouverte reste en place', async t => {
  const { at, ask } = await office(t), dir = path.join(at('Vincent'), 'handoff', 'Alice'), file = '2026-12-30_100000_05-demande-lettre.md'; await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, file), `# 05 · Demande : lettre\nMission : 05\n\n[fin de ${file}]\n`);
  for (const who of ['Vincent', 'Alice']) assert.doesNotMatch(await ask(who, 'remove', 'Alice'), /la ligne du collègue/);
});

test('équipe : les demandes impossibles sont refusées', async t => {
  const { ask, equipe } = await office(t);
  await assert.rejects(ask('Vincent', 'add', 'Alice'), /déjà dans cette équipe/); await assert.rejects(ask('Alice', 'add', 'Alice', 'Paula'), /autre pilote/);
  await assert.rejects(ask('Vincent', 'add', 'Paula'), /coordonne déjà/); await assert.rejects(ask('Vincent', 'remove', 'Hugo'), /a changé/);
  await assert.rejects(ask('Hugo', 'add', 'Alice'), /a changé/); await assert.rejects(ask('Vincent', 'fusion', 'Hugo'), /non reconnue/);
  await assert.rejects(ask('Vincent', 'add', 'Hugo', 'Vincent', `${equipe}| Hugo | ailleurs | r | | | | | | | |\n`), /figure déjà/);
});
