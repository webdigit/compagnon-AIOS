import test from 'node:test';
import assert from 'node:assert/strict';
import { announced } from './agent-tasks.mjs';
import { typedByUser } from './agent-model.mjs';
import { endLevel } from './session-end.mjs';
import { createScreen } from './terminal-screen.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
test('ligne de fin dessinée par morceaux, à côté d’un panneau : illisible dans la sortie, lue à l’écran', async () => {
  let shown = '', moves = 0; const screen = createScreen({ cols: 100, rows: 28, onRead: (text, changed) => { shown = text; if (changed) moves++; } });
  const raw = '\x1b[?1049h\x1b[2J\x1b[5;1HAIOS-FI\x1b[5;50H│ Suivre ta reco\x1b[1;1Htitre\x1b[5;8HNI-859527\x1b[20;1H> ';
  assert.equal(announced(raw, '859527'), false); screen.write(raw); await wait(600);
  assert.equal(endLevel(shown, '859527'), 0); assert.match(shown, /AIOS-FINI-859527 +│/); assert.equal(moves, 1);
  screen.write('\x1b[1;1Htitre\x1b[20;3H'); await wait(600); assert.equal(moves, 1); // redessiné à l'identique
  screen.dispose(); screen.write('x');
});
test('regarder n’est pas écrire : souris, clic, copie et collage vide ne comptent pas, une touche ou un texte collé si', () => {
  for (const d of ['\x1b[<64;10;5M', '\x1b[<65;10;5M\x1b[<65;10;5M', '\x1b[<35;4;4M', '\x1b[I', '\x1b[<0;10;5M', '\x1b[<0;10;5m', '\x1b[<0;1;1M\x1b[<32;5;1M\x1b[<0;5;1m', '\x03', '\x1b[200~\x1b[201~']) assert.equal(typedByUser(d), false, JSON.stringify(d));
  for (const d of ['a', '\r', '\x1b[200~bonjour\x1b[201~', '\x1b']) assert.equal(typedByUser(d), true, JSON.stringify(d));
});
