import test from 'node:test';
import assert from 'node:assert/strict';
import { endArguments, endLevel, isOver, newEnd, operatorTyped, readEnd } from './session-end.mjs';

test('la ligne de fin se lit avec son numéro, même coupée par l’affichage', () => {
  assert.equal(endLevel('rien', '123456'), -1); assert.equal(endLevel('AIOS-FINI-123456\r\n2 lignes', '123456'), 0);
  assert.equal(endLevel('AIOS-FINI-123456-1-OK\r\nAIOS-FI\r\nNI-1234\x1b[0m56-2-OK 9', '123456'), 2); assert.equal(endLevel('AIOS-FINI-999999-1-OK', '123456'), -1); assert.equal(endLevel('AIOS-FINI-123456-1-OK', ''), -1);
});
test('finie seulement si rien n’a été tapé depuis, et un écran redessiné ne trompe pas', () => {
  const end = newEnd('123456'); let out = ''; const over = () => isOver(readEnd(end, out));
  operatorTyped(end, out); assert.equal(over(), false); out += 'fait\r\nAIOS-FINI-123456-1-OK'; assert.equal(over(), true);
  operatorTyped(end, out); assert.equal(over(), false); out += '\x1b[2JAIOS-FINI-123456-1-OK\r\nQuel client ?'; assert.equal(over(), false);
  operatorTyped(end, out); out += '\r\nAIOS-FINI-123456-2-OK'; assert.equal(over(), true);
});
test('une relève où l’opérateur a répondu avant la fin est finie avec sa ligne d’origine', () => {
  const end = newEnd('123456'); operatorTyped(end, 'Je peux ?'); assert.equal(isOver(readEnd(end, 'Je peux ? AIOS-FINI-123456')), true);
  assert.equal(isOver(readEnd(newEnd(''), 'AIOS-FINI-')), false);
});
test('la consigne ne part que chez Claude, sur une ligne, sans écrire la ligne attendue', () => {
  const [flag, text] = endArguments('claude', { mode: 'session', code: '123456' }); assert.equal(flag, '--append-system-prompt'); assert.doesNotMatch(text, /[\r\n"]/); assert.equal(endLevel(text, '123456'), -1);
  assert.match(endArguments('claude', { mode: 'pair', code: '123456', asked: true })[1], /sa propre ligne de fin/);
  for (const [p, o] of [['codex', { mode: 'session', code: '1' }], ['claude', { mode: 'quality', code: '1' }], ['claude', { mode: 'review', code: '1', quality: true }]]) assert.deepEqual(endArguments(p, o), []);
});
