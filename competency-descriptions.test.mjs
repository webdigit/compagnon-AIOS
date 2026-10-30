import { test } from 'node:test';
import assert from 'node:assert/strict';
import { competencyDescription } from './competency-descriptions.mjs';

test('description : périmètre manuel, continuations et source exacte', () => {
  const memory = { 'principles.md': '## Compétence 01 : Relancer un lead\n\n- **Périmètre** : relire les échanges\n  et préparer une relance adaptée.\n- **Hors périmètre** : envoyer.', 'operational-state.md': '## Identité\n- **Compétence 01** : une ancienne description.' };
  assert.deepEqual(competencyDescription(memory, 'C01 : relance', {}, 5), { excerpt: 'relire les échanges et préparer une relance adaptée.', file: 'principles.md', line: 3 });
});
test('description : identité par code ou slug, pas par simple mention ailleurs', () => {
  const memory = { 'operational-state.md': '## Identité et niveau\n- **Compétence 02 `outils.tenue`** : tenir les outils\n  et les échéances à jour.\n\n## Historique\n- **Compétence 03** : ancien texte.' };
  assert.equal(competencyDescription(memory, 'C02', {}, 1).excerpt, 'tenir les outils et les échéances à jour.');
  assert.equal(competencyDescription(memory, 'outils.tenue', {}, 1).file, 'operational-state.md');
  assert.equal(competencyDescription(memory, 'C03', {}, 1), null);
});
test('description : pas de texte inventé depuis un slug ou la mission globale', () => {
  assert.equal(competencyDescription({ 'principles.md': '## Mission\nGérer les clients et leurs projets.' }, 'C01-support-client', {}, 1), null);
  assert.equal(competencyDescription({ 'principles.md': '```\n## Compétence 01 : Exemple de compétence\n```' }, 'C01', {}, 1), null);
  assert.equal(competencyDescription({}, 'C01 : préparer des offres commerciales', {}, 8).file, 'capabilities.md');
});
test('description : conflit signalé par absence et extrait borné', () => {
  assert.equal(competencyDescription({ 'principles.md': '## Compétence 01 : premier texte\n## Compétence 01 : deuxième texte' }, 'C01', {}, 1), null);
  const description = competencyDescription({}, 'C01', { Description: 'un long texte '.repeat(100) }, 9);
  assert.ok(description.excerpt.length <= 230); assert.ok(description.excerpt.endsWith('…'));
});
