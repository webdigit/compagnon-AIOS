import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { parse } from './lib.mjs';
import { acceptDecision } from './decision-receipts.mjs';
import { explicitOptions, prepareDecisionReply, validateReplyText } from './decision-replies.mjs';
const source = '## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation | Options |\n|---|---|---|---|---|---|---|\n| 1 | Quel canal ? | JC | décision | 01/11/2026 | Choisir B pour clarifier. | A : Email ; B : Appel ; C : Visite |';
async function fixture(text = source) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-reply-'));
  await mkdir(path.join(directory, 'ai-memory')); await writeFile(path.join(directory, 'ai-memory/operational-state.md'), text);
  return { directory, agent: { path: directory, name: 'Test' }, item: parse({ 'operational-state.md': text }).items[0] };
}
test('réponses : options explicites seulement, codes uniques et formats reconnus', () => {
  assert.deepEqual(explicitOptions('A : Email ; B : Appel ; C : Visite').map(o => o.code), ['A', 'B', 'C']);
  assert.equal(explicitOptions('1) Email<br>2) Appel<br/>3) Visite').length, 3);
  for (const text of ['', 'A : Seul', 'Email, appel ou visite', 'A : Email ; a : Appel', 'A : Email ; B : <à remplir>']) assert.deepEqual(explicitOptions(text), []);
});
test('réponses : recommandation préremplie, trois choix et aucune écriture', async () => {
  const f = await fixture(); const reply = await prepareDecisionReply(f.agent, f.item.decisionKey, f.item.revision);
  assert.match(reply.recommendationReply, /j’accepte la recommandation/);
  assert.equal(reply.options.length, 3); assert.match(reply.options[1].reply, /l’option B : Appel/);
  assert.match(reply.options[1].reply, /operational-state.md/);
  assert.deepEqual(await readdir(path.join(f.directory, 'ai-memory')), ['operational-state.md']);
  assert.equal(await readFile(path.join(f.directory, 'ai-memory/operational-state.md'), 'utf8'), source);
});
test('réponses : aucune recommandation ne génère pas une acceptation ; options non inventées', async () => {
  const f = await fixture(source.replace('Choisir B pour clarifier.', 'aucune, information manquante'));
  const reply = await prepareDecisionReply(f.agent, f.item.decisionKey, f.item.revision);
  assert.equal(reply.recommendationReply, ''); assert.match(reply.message, /voici ma réponse/); assert.doesNotMatch(reply.message, /j’accepte la recommandation/); assert.equal(reply.options.length, 3);
  const g = await fixture(source.replace('A : Email ; B : Appel ; C : Visite', ''));
  assert.deepEqual((await prepareDecisionReply(g.agent, g.item.decisionKey, g.item.revision)).options, []);
});
test('réponses : source changée ou accord déjà enregistré bloque une réponse concurrente', async () => {
  const f = await fixture(); await acceptDecision(f.directory, f.item.decisionKey, f.item.revision);
  await assert.rejects(prepareDecisionReply(f.agent, f.item.decisionKey, f.item.revision), /accord est déjà enregistré/);
  const g = await fixture(); await writeFile(path.join(g.directory, 'ai-memory/operational-state.md'), source.replace('Appel', 'Réunion'));
  await assert.rejects(prepareDecisionReply(g.agent, g.item.decisionKey, g.item.revision), /changé|disparu/);
});
test('réponses : texte personnalisé conservé, réponse vide ou séquences de contrôle refusées', () => {
  const text = 'Je choisis B.\nPréparer uniquement un brouillon.'; assert.equal(validateReplyText(text), text);
  for (const value of ['', '   ', '\x1b[31m', '\u009b31m', '\0', 'a'.repeat(8001)]) assert.throws(() => validateReplyText(value));
});
