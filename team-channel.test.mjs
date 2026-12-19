import test from 'node:test';
import assert from 'node:assert/strict';
import { teamChannelPrompt } from './team-channel.mjs';

const equipe = '# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n| Alice | Alice | report.md | non |\n| Bob | Bob | report.md | oui |\n| Carla | Carla | report.md | non |\n\n[fin de equipe.md]\n';

test('canal de décision : la demande nomme les membres fermés et rien d’autre', () => {
  const text = teamChannelPrompt(equipe, ['Alice', 'Carla', 'Alice']);
  assert.match(text, /passe la colonne « Décisions » à « oui » pour les membres « Alice », « Carla »/);
  assert.match(text, /ni « Consignes »/);
  assert.match(text, /Coordonné par/);
});

test('canal de décision : refus d’un membre inconnu, déjà ouvert, ou d’une liste vide', () => {
  assert.throws(() => teamChannelPrompt(equipe, ['Inconnu']), /introuvable/);
  assert.throws(() => teamChannelPrompt(equipe, ['Bob']), /déjà ouvert/);
  assert.throws(() => teamChannelPrompt(equipe, []), /Aucun membre/);
});
