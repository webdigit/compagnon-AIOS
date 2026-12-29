import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { competencyArguments, competencyPrompt } from './competency-change.mjs';

const list = [{ name: 'C01 : Rédaction', grade: 'junior' }, { name: 'C02 : Tri des e-mails', grade: 'stagiaire' }];

test('ajouter : la phrase part telle quelle, la compétence démarre stagiaire', () => {
  const p = competencyPrompt(list, { action: 'add', text: '  Relancer les devis.\r\nSans rien envoyer. ' });
  assert.match(p, /> Relancer les devis\.\n> Sans rien envoyer\./); assert.match(p, /stagiaire, date du jour, accordé par « activation »/); assert.match(p, /n’ouvre aucun droit de plus et ne change aucun autre grade/);
});
test('modifier : le grade reste, et ce qui était ouvert ne s’étend pas à la partie ajoutée', () => {
  const p = competencyPrompt(list, { action: 'edit', name: 'C01 : Rédaction', text: 'Aussi les pages du site.' });
  assert.match(p, /compétence « C01 : Rédaction »/); assert.match(p, /Garde son identifiant, son grade et sa date/); assert.match(p, /reste limité à ce qu’elle couvrait avant/);
});
test('retirer : la ligne s’en va, l’historique reste', () => {
  const p = competencyPrompt(list, { action: 'remove', name: 'C02 : Tri des e-mails' });
  assert.match(p, /tu ne l’exerces plus/); assert.match(p, /rien ne s’efface du journal/);
});
test('refus : phrase vide ou trop longue, compétence absente, en double ou seule, action inconnue', () => {
  for (const [competencies, change, error] of [
    [list, null, /invalide/], [list, { action: 'add', text: ' \n ' }, /en une phrase/], [list, { action: 'add', text: 'x'.repeat(1001) }, /1 000 caractères/], [list, { action: 'edit', name: 'C09', text: 'x' }, /introuvable/],
    [[list[0], list[0]], { action: 'remove', name: list[0].name }, /en double/], [[list[0]], { action: 'remove', name: list[0].name }, /seule compétence/], [list, { action: 'grade', name: list[0].name }, /non reconnue/]
  ]) assert.throws(() => competencyPrompt(competencies, change), error);
});
test('la plus longue demande tient dans un lancement, sans caractère de commande', () => {
  const p = competencyPrompt([...list, { name: 'n'.repeat(300) }], { action: 'edit', name: 'n'.repeat(300), text: `\x1b[201~${'x'.repeat(990)}` });
  assert.ok(p.length < 8000); assert.ok(!p.includes('\x1b'));
});
test('droits d’écriture : seulement là où une compétence se tient, et seulement pour Claude', () => {
  const { permissions } = JSON.parse(competencyArguments('claude')[1]);
  assert.deepEqual(permissions, { allow: ['Edit(ai-memory/capabilities.md)', 'Edit(ai-memory/operational-state.md)', 'Edit(ai-memory/journal/**)'] }); assert.deepEqual(competencyArguments('codex'), []);
});
test('la Carte : une compétence par nom, la nouvelle au bout, rien à régler sans le pont', async () => {
  const window = {}; vm.runInContext(await readFile(new URL('public/map-view.js', import.meta.url), 'utf8'), vm.createContext({ window }));
  const agent = { name: 'Alice', path: '/A/Alice', texts: {}, competencies: list }, at = (competencies, api, ...rest) => window.aiosMap.buildModel({ agents: [{ ...agent, competencies }], tools: [], departments: [] }, api).resolve(['agent:/A/Alice', 'skills', ...rest]).at(-1);
  assert.equal(at(list, { skills: true }, 's:C01 : Rédaction').control.kind, 'skill'); assert.equal(at([list[1]], { skills: true }, 's:C01 : Rédaction').title, 'Droits et grades');
  assert.equal(at(list, { skills: true }, 'new').title, 'Nouvelle compétence'); assert.equal(at(list, {}, 'new').title, 'Droits et grades'); assert.equal(at(list, {}, 's:C01 : Rédaction').set, false);
});
