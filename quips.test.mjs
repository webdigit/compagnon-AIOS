import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuips } from './quips.mjs';

test('répliques : lignes de liste seulement, sans gabarit, nettoyées et plafonnées', () => {
  const text = `# repliques.md\n\n> - une note dans l'en-tête\n\n**Écrites le** : 20/12/2026\n\n- 1396 lignes, et pas une bière **fraîche**.\n* Je range, donc je suis.\n- <réplique, huit mots au plus>\n- ${'x'.repeat(81)}\n- Je range, donc je suis.\n\n[fin de repliques.md]`;
  assert.deepEqual(parseQuips(text), ['1396 lignes, et pas une bière fraîche.', 'Je range, donc je suis.']);
  assert.deepEqual(parseQuips(undefined), []);
  assert.equal(parseQuips(Array.from({ length: 30 }, (_, i) => `- réplique ${i}`).join('\n')).length, 12);
});
