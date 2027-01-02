import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseChoices, plainlyReserved, undoChoicePrompt } from './everyday-choices.mjs';
import { attachPilotRecos, preparePilotRecos, trackRecos, recosDue, RECOS_WAIT_MS, RECOS_REV, SORTING_MS } from './pilot-recos.mjs';

const T = Date.parse('2027-01-02T12:00:00Z');
const choices = `# choix-courants.md\n\n## Choix réglés\n\n| # | Date | Choix | Ce qui a été fait | Pour revenir en arrière | Par | État |\n|---|---|---|---|---|---|---|\n| \`CC002\` | 02/01/2027 | Où ranger les comptes rendus ? | Un dossier par mois | Remettre le dossier unique | agent | appliqué |\n| CC001 | 31/12/2026 | Qui relit la liste ? | Alice | Rendre à Bruno | Vincent, D04 | annulé le 01/01/2027 |\n| \`CC001\` | \`<jj/mm/aaaa>\` | \`<la question>\` | x | x | x | appliqué |\n\n[fin de choix-courants.md]\n`;

test('choix courants : le fichier est lu, l’exemple du gabarit ignoré, et annuler passe par l’agent', () => {
  const list = parseChoices(choices); assert.deepEqual(list.map(c => [c.id, c.state]), [['CC002', 'applied'], ['CC001', 'undone']]);
  assert.equal(new Date(list[0].at).getDate(), 2); assert.deepEqual(parseChoices(''), []);
  const text = undoChoicePrompt(list, { id: 'CC002' }); assert.match(text, /Où ranger les comptes rendus/); assert.match(text, /annulé le/);
  assert.throws(() => undoChoicePrompt(list, { id: 'CC001' }), /plus appliqué/); assert.throws(() => undoChoicePrompt(list, { id: 'CC009' }), /introuvable/); assert.throws(() => undoChoicePrompt([list[0], list[0]], { id: 'CC002' }), /en double/);
});

test('choix courants : les sujets réservés évidents ne sont pas transmis, l’organisation interne si', () => {
  for (const title of ['Quel prix pour l’offre ?', 'Créer l’abonnement du domaine', 'Refacturer les domaines', 'Relancer le paiement', 'Passer junior : quel grade ?', 'Notifier l’incident', 'Ajouter 50 € de publicité']) assert.equal(plainlyReserved({ title }), true, title);
  for (const title of ['Qui cherche les factures d’achat manquantes ?', 'Comment noter un créneau fait ?', 'Ajouter le canal plus tard', 'Alléger le budget de lecture', 'Essayer un script témoin', 'Compléter les identifiants dans equipe.md']) assert.equal(plainlyReserved({ title }), false, title);
});

const delegated = [{ name: 'Choix courants', state: 'active', value: 1 }];
const item = (id, title) => ({ kind: 'Décision', file: 'operational-state.md', sourceId: id, title, recommendation: 'Oui', decisionKey: id });
function build({ recos = true, delegations = delegated, team = false, age = 0 } = {}) {
  const pilot = { path: path.resolve('/t/Vincent'), name: 'Vincent', team: {}, pilotRound: { recos }, items: team ? [item('1', 'Comment noter un créneau ?')] : [], texts: {}, delegations };
  const alice = { path: path.resolve('/t/Alice'), name: 'Alice', items: [item('1', 'Comment noter un créneau ?'), item('2', 'Quel prix annoncer ?')], texts: {}, delegations, pilotMaintenance: { asMember: { status: 'granted', recorded: true, pilotPath: pilot.path } } };
  const agents = [alice, pilot], data = { agents, coordination: { groups: [{ coordinatorPath: pilot.path, members: [{ status: 'resolved', targetPath: alice.path }] }] }, doctor: agents.map(a => ({ agentPath: a.path, autoRecos: trackRecos(undefined, a, T).tracked })), health: { agents: [] } };
  return attachPilotRecos(data, T + age).agents;
}
test('salle d’attente : un point que l’agent va trier n’attend pas encore l’opérateur, un prix si', () => {
  assert.deepEqual(build()[0].items.map(i => !!i.sorting), [true, false]);
  assert.deepEqual(build({ recos: false })[0].items.map(i => !!i.sorting), [false, false]);
  assert.equal(!!build({ age: SORTING_MS })[0].items[0].sorting, false); // jamais trié : il attend l'opérateur
  assert.deepEqual(build({ age: RECOS_WAIT_MS })[0].pilotRecos.keys, ['operational-state.md|1']);
});
test('choix courants : le pilote trie aussi ses propres points, seulement si la délégation est active', () => {
  assert.equal(build({ team: true, age: RECOS_WAIT_MS })[1].pilotRecos.pilot, 'Vincent');
  for (const no of [{ delegations: [] }, { delegations: [{ name: 'Choix courants', state: 'retirée' }] }, { recos: false }]) assert.equal(build({ team: true, age: RECOS_WAIT_MS, ...no })[1].pilotRecos, null);
});
test('choix courants : un point laissé comme hors entretien repart une fois la délégation active', () => {
  const agent = { items: [item('1', 'Comment noter un créneau ?')], texts: { 'operational-state.md': '' }, delegations: [] }, tracked = trackRecos(undefined, agent, T).tracked;
  Object.assign(Object.values(tracked)[0], { askedAt: new Date(T).toISOString(), rev: RECOS_REV });
  assert.deepEqual(recosDue({ autoRecos: trackRecos(tracked, agent, T).tracked }, T + RECOS_WAIT_MS), []);
  const wide = trackRecos(tracked, { ...agent, delegations: delegated }, T).tracked; assert.equal(recosDue({ autoRecos: wide }, T + RECOS_WAIT_MS).length, 1);
  Object.assign(Object.values(wide)[0], { askedAt: new Date(T).toISOString(), rev: RECOS_REV, wide: true });
  assert.ok(Object.values(trackRecos(wide, { ...agent, delegations: delegated }, T).tracked)[0].askedAt);
});
test('choix courants : la demande suit la délégation, et sans elle reste à l’entretien', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-choix-')), memory = path.join(root, 'Alice', 'ai-memory'); await mkdir(memory, { recursive: true });
  await writeFile(path.join(memory, 'operational-state.md'), '# État\n\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 1 | Comment noter un créneau ? | JC | décision | 01/01/2027 | Une coche |\n');
  const ask = async state => { await writeFile(path.join(memory, 'capabilities.md'), `# Capacités\n\n## Délégations\n\n| Délégation | Seuil | Ce que l'agent fait seul | État | Où en est |\n|---|---|---|---|---|\n| Choix courants | 1 choix | x | ${state} | |\n`); return preparePilotRecos([root], path.join(root, 'Alice'), ['operational-state.md|1'], 'Vincent', { now: T }); };
  const on = await ask('active'), off = await ask('retirée');
  assert.match(on.message, /^\[choix courants/); assert.match(on.message, /choix-courants\.md/); assert.match(on.receipt.scope, /Choix courants/); assert.equal(on.wide, true);
  assert.match(off.message, /^\[recommandations d'entretien/); assert.doesNotMatch(off.message, /choix-courants/); assert.equal(off.wide, false);
  for (const m of [on, off]) { assert.ok(m.message.length < 7800); assert.match(m.message, /un site en ligne/); }
  await rm(root, { recursive: true });
});
