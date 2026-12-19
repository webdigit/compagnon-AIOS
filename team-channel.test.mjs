import test from 'node:test';
import assert from 'node:assert/strict';
import { teamChannelPrompt, memberChannelPrompt, handoffPath, channelClosed } from './team-channel.mjs';

const equipe = "# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions | Ce qu'il m'adresse |\n|---|---|---|---|---|\n| Socrate | Socrate | report.md | non | |\n| Bob | Bob | report.md | oui | C:\\Claude\\Bob\\handoff\\Vincent\\ |\n| Carla | Carla | report.md | oui | aucun |\n\n[fin de equipe.md]\n";
const vincent = { name: 'Vincent', path: 'C:\\Claude\\Vincent' };
const group = { coordinatorPath: vincent.path, members: [
  { name: 'Socrate', status: 'resolved', targetPath: 'C:\\Claude\\Socrate' },
  { name: 'Bob', status: 'resolved', targetPath: 'C:\\Claude\\Bob' },
  { name: 'Carla', status: 'resolved', targetPath: 'C:\\Claude\\Carla' }] };

test('canal : l’adresse du sous-dossier d’échange garde le séparateur du dossier', () => {
  assert.equal(handoffPath('C:\\Claude\\Socrate\\', 'Vincent'), 'C:\\Claude\\Socrate\\handoff\\Vincent\\');
  assert.equal(handoffPath('/home/a/Socrate', 'Vincent'), '/home/a/Socrate/handoff/Vincent/');
});

test('canal : fermé si « Décisions » n’est pas oui ou si l’adresse manque', () => {
  assert.equal(channelClosed({ decisions: 'non', address: 'x' }), true);
  assert.equal(channelClosed({ decisions: 'oui', address: 'aucun' }), true);
  assert.equal(channelClosed({ decisions: 'oui', address: 'C:\\x' }), false);
});

test('canal, côté pilote : la demande dicte l’adresse exacte de chaque membre', () => {
  const text = teamChannelPrompt(equipe, vincent, group, ['Socrate', 'Carla']);
  assert.ok(text.includes("« Socrate » : « Décisions » à « oui », et « Ce qu'il m'adresse » à `C:\\Claude\\Socrate\\handoff\\Vincent\\`"));
  assert.ok(text.includes('`C:\\Claude\\Carla\\handoff\\Vincent\\`'));
  assert.match(text, /ni « Consignes »/);
  assert.throws(() => teamChannelPrompt(equipe, vincent, group, ['Bob']), /déjà ouvert/);
  assert.throws(() => teamChannelPrompt(equipe, vincent, group, ['Inconnu']), /introuvable/);
  assert.throws(() => teamChannelPrompt(equipe, vincent, { members: [] }, ['Socrate']), /pas identifié/);
  assert.throws(() => teamChannelPrompt(equipe, vincent, group, []), /Aucun membre/);
});

test('canal, côté membre : « Coordonné par » et l’adresse chez le pilote', () => {
  const text = memberChannelPrompt(vincent, 'Socrate');
  assert.ok(text.includes('« Coordonné par » : `Vincent`'));
  assert.ok(text.includes('« Son dossier d\'échange » : `C:\\Claude\\Vincent\\handoff\\Socrate\\`'));
  assert.ok(text.includes('../handoff/Vincent/'));
});
