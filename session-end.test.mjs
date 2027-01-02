import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE_MS, closeDue, draftAfter, endArguments, endLevel, isOver, moved, newEnd, noteInput, operatorTyped, readEnd } from './session-end.mjs';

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
test('un clic ou une copie ne retient pas l’agent, sauf si le clic le remet au travail', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const click = '\x1b[<0;10;5M', wheel = '\x1b[<65;10;5M', tick = ms => t.mock.timers.tick(ms);
  const bench = output => ({ end: newEnd('123456'), output, typed: false, stillSince: Date.now(), screen: { read() {} } });
  const over = s => isOver(readEnd(s.end, s.output)) && !s.typed, done = 'AIOS-FINI-123456-1-OK';
  let s = bench(done); tick(60_000); noteInput(s, click, Date.now()); noteInput(s, '\x03', Date.now()); tick(1000); moved(s, Date.now()); tick(3000); moved(s, Date.now()); assert.equal(over(s), true); // sélection, puis « copié »
  tick(60_000); moved(s, Date.now()); assert.equal(over(s), true); assert.equal(s.touch, null); // bien plus tard : pas à cause du clic
  tick(60_000); noteInput(s, click, Date.now()); tick(9000); noteInput(s, wheel, Date.now()); tick(2000); moved(s, Date.now()); assert.equal(over(s), true); // il fait défiler
  tick(60_000); noteInput(s, click, Date.now()); for (let i = 0; i < 12; i++) { tick(1000); moved(s, Date.now()); } assert.equal(over(s), false); assert.equal(s.typed, true); // l'agent a repris
  s.typed = false; s.output += '\nAIOS-FINI-123456-2-OK'; assert.equal(over(s), true);
  s = bench(''); tick(500); noteInput(s, click, Date.now()); for (let i = 0; i < 12; i++) { tick(1000); moved(s, Date.now()); } s.output = done; assert.equal(over(s), true); // clic pendant qu'il travaillait
  tick(60_000); noteInput(s, 'a', Date.now()); assert.equal(over(s), false);
});
test('un terminal fini se ferme 30 secondes après sa ligne, et le moindre signe de vie repousse ou annule', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const tick = ms => t.mock.timers.tick(ms), now = () => Date.now(), line = n => `AIOS-FINI-123456-${n}-OK`;
  const bench = () => ({ end: newEnd('123456'), output: '', stillSince: now(), screen: { read() {} } });
  const show = (s, text) => { s.output += text; readEnd(s.end, s.output); moved(s, now()); return closeDue(s, now()); };
  let s = bench(); assert.equal(show(s, 'Quel client ?'), 0);
  assert.equal(show(s, line(1)), now() + CLOSE_MS); const due = closeDue(s, now()); tick(20_000); assert.equal(closeDue(s, now()), due);
  noteInput(s, '\x1b[<0;10;5M', now()); assert.equal(closeDue(s, now()), now() + CLOSE_MS); // un clic : 30 s de plus
  tick(5000); for (let i = 0; i < 12; i++) { tick(1000); noteInput(s, '\x1b[<65;10;5M', now()); show(s, ''); } assert.ok(closeDue(s, now())); // il fait défiler pour lire
  noteInput(s, 'o', now()); assert.equal(closeDue(s, now()), 0); noteInput(s, 'ui\r', now()); tick(4000); assert.equal(show(s, line(2)), now() + CLOSE_MS);
  // Un message en attente repart juste après la ligne, puis l'agent pose une question : la ligne ne vaut plus rien.
  s = bench(); noteInput(s, 'et le client B ?\r', now()); show(s, line(1)); for (let i = 0; i < 7; i++) { tick(1000); show(s, ''); } assert.equal(show(s, 'Lequel ?'), 0); tick(60_000); assert.equal(closeDue(s, now()), 0);
  assert.equal(show(s, line(2)), now() + CLOSE_MS);
  // Un écran qui change une fois de temps en temps ne retient rien.
  s = bench(); show(s, line(1)); for (let i = 0; i < 4; i++) { tick(10_000); show(s, ''); } assert.ok(closeDue(s, now()));
  // Un brouillon pas encore envoyé garde le terminal ouvert ; une touche de menu, non.
  s = bench(); noteInput(s, 'attends', now()); assert.equal(show(s, line(1)), 0);
  s = bench(); noteInput(s, '1', now()); assert.ok(show(s, line(1)));
});
test('le brouillon se compte en caractères pas encore envoyés', () => {
  assert.equal(draftAfter(0, 'bonjour\r'), 0); assert.equal(draftAfter(0, 'ab\x7f\x1b[D'), 1); assert.equal(draftAfter(0, '\x1b[200~a\rb\x1b[201~'), 3); assert.equal(draftAfter(3, '\x03'), 0); assert.equal(draftAfter(0, '\x1b[<0;10;5M'), 0);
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
