// Ce que montre vraiment un terminal, tenu à jour à côté de la sortie brute. Un CLI en plein écran ne réécrit que les
// cases qui changent, parfois en deux colonnes : la ligne de fin peut alors s'afficher entière sans jamais passer
// d'un seul morceau dans la sortie (constaté chez JC le 29/12/2026). On lit donc l'écran, comme l'opérateur.
import headless from '@xterm/headless';

const READ_MS = 400;
export function createScreen({ cols, rows, onRead }) {
  const term = new headless.Terminal({ cols, rows, scrollback: 500, allowProposedApi: true, logLevel: 'off' });
  let timer = null, last = '', closed = false;
  function text() {
    const buffer = term.buffer.active, lines = [];
    for (let i = Math.max(0, buffer.length - rows - 500); i < buffer.length; i++) {
      const line = buffer.getLine(i); if (!line) continue;
      const value = line.translateToString(true); if (line.isWrapped && lines.length) lines[lines.length - 1] += value; else lines.push(value);
    }
    return lines.join('\n').trimEnd();
  }
  // changed : l'affichage a bougé. Un écran qui se redessine à l'identique ne compte pas.
  function read() { clearTimeout(timer); timer = null; if (closed) return; const now = text(), changed = now !== last; last = now; onRead(now, changed); }
  return {
    write(data) { if (!closed) term.write(data, () => { if (!closed && !timer) { timer = setTimeout(read, READ_MS); timer.unref?.(); } }); },
    resize(c, r) { if (!closed) { cols = c; rows = r; term.resize(c, r); } },
    read, dispose() { closed = true; clearTimeout(timer); term.dispose(); }
  };
}
