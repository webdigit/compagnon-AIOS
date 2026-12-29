// Vue « Plateau » : les compagnons dessinés en perspective isométrique.
// Lecture seule : elle affiche l'état qu'AIOS connaît déjà (session de terminal ouverte,
// décision en attente) et n'écrit nulle part. Les noms passent toujours par textContent.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const OX = 400, OY = 196, WALL = 150;
  const COLUMNS = [1.2, 4.4, 7.6];
  const PALETTE = ['#c1d990', '#dfbd80', '#8fc1bd', '#e0a98a', '#9db4d8', '#d6a0b6', '#e2cf8a', '#9fcfc4', '#a9c1e0', '#d9b3c6', '#b5c98f', '#e3b994', '#c2b2dc', '#9ccfd9', '#e3a8a3'];
  const BOOKS = ['#c1d990', '#dfbd80', '#8fb3b0', '#c9a38a', '#8da2c0', '#c493a8', '#a9b98c', '#b8a6cf'];
  const LABELS = { work: 'Au travail', rest: 'Au repos', dec: 'Attend ta décision', sick: 'Signalé par le Docteur', meet: 'En réunion d’équipe' };
  const labelOf = a => a.label || LABELS[a.state];
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Géométrie isométrique : gx vers la droite-bas, gy vers la gauche-bas, h vers le haut.
  const p = (gx, gy, h = 0) => [+(OX + (gx - gy) * 32).toFixed(1), +(OY + (gx + gy) * 16 - h).toFixed(1)];
  const pts = list => list.map(q => q.join(',')).join(' ');
  const poly = (list, fill, extra = '') => `<polygon points="${pts(list)}" fill="${fill}" ${extra}/>`;
  const box = (g0, y0, g1, y1, h, top, left, right, base = 0, extra = '') =>
    poly([p(g0, y1, base), p(g1, y1, base), p(g1, y1, h), p(g0, y1, h)], left, extra) +
    poly([p(g1, y0, base), p(g1, y1, base), p(g1, y1, h), p(g1, y0, h)], right, extra) +
    poly([p(g0, y0, h), p(g1, y0, h), p(g1, y1, h), p(g0, y1, h)], top, extra);
  const panelGy = (gy, a, b, h0, h1, fill, extra = '') => poly([p(a, gy, h0), p(b, gy, h0), p(b, gy, h1), p(a, gy, h1)], fill, extra);
  const panelGx = (gx, a, b, h0, h1, fill, extra = '') => poly([p(gx, a, h0), p(gx, b, h0), p(gx, b, h1), p(gx, a, h1)], fill, extra);
  const line = (a, b, stroke, width = 1, extra = '') => `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="${stroke}" stroke-width="${width}" fill="none" ${extra}/>`;
  const textOn = (q, txt, size, fill, cls = '', slope = 0.447) => `<text transform="matrix(0.894 ${slope} 0 1 ${q[0]} ${q[1]})" font-size="${size}" fill="${fill}" class="${cls}">${txt}</text>`;

  const rowsFor = count => Math.max(2, Math.ceil(count / 3));
  // Au moins 13,4 de profondeur : la place du coin fatboys, entre le baby-foot et le salon, même avec
  // deux rangées de bureaux seulement.
  // Et au moins 16,2 : la porte de la salle de réunion, dans la cloison du plateau, s'ouvre jusqu'à 15,9.
  const depthFor = rows => Math.max(16.2, Math.round((3.4 + 3.8 * rows) * 10) / 10);
  const deskOf = i => [COLUMNS[i % 3], 2.2 + 3.8 * Math.floor(i / 3)];
  const seatOf = i => { const [gx, gy] = deskOf(i); return [gx + 1.15, gy + 1.75]; };
  // Salle d'attente, collée au bureau du pilote : trois bancs de cinq places, face à nous. On remplit
  // un rang des trois bancs avant le suivant, pour que les premiers arrivés ne s'entassent pas.
  const WAIT_X = [17.3, 18.8, 20.3], WAIT_Y = [1.0, 2.6, 4.2, 5.8, 7.4], WAIT_END = [21.8, 8.4];
  // Assez d'écart entre deux places pour que les étiquettes de nom ne se chevauchent pas.
  // Au-delà de quinze, on attend debout dans l'allée et le long du mur, toujours derrière la cloison
  // de l'infirmerie (gy < 8,4) : jamais chez les malades.
  const WAIT_MORE = [[16.55, 4.9], [16.55, 6.3], [16.55, 7.7], [21.45, 1.6], [21.45, 3.0], [21.45, 4.4], [21.45, 5.8], [21.45, 7.2]];
  const waitSpot = k => {
    if (k < 15) return [WAIT_X[k % 3] + 0.35, WAIT_Y[Math.floor(k / 3)]];
    const [gx, gy] = WAIT_MORE[(k - 15) % WAIT_MORE.length], round = Math.floor((k - 15) / WAIT_MORE.length);
    return [gx, Math.min(8.0, gy + 0.5 * round)];
  };
  // Le visiteur du pilote : debout à l'angle de son bureau, de dos, derrière la paroi vitrée.
  const VISIT = [12.0, 3.1];
  // Infirmerie, devant la salle d'attente du pilote : deux bancs de trois places, puis la salle de soins.
  const SICK_X = [16.8, 18.0], SICK_Y = [9.6, 11.2, 12.8], CARE_END = [21.8, 14.4];
  // Au-delà de six, debout dans l'allée de devant, entre les bancs et la salle de réunion.
  const sickSpot = k => k < 6 ? [SICK_X[k % 2] + 0.35, SICK_Y[Math.floor(k / 2)]] : [16.5 + ((k - 6) % 3) * 0.95, Math.max(9.0, 13.95 - Math.floor((k - 6) / 3) * 0.6)];
  const CARE = [20.75, 10.05], DOCTOR = [21.6, 8.65];
  // Quand un compagnon est couché : le Docteur se tient contre le lit, côté bancs, penché sur lui.
  const OPERATE = [19.6, 9.7];
  // La lampe d'opération, au bout de son bras fixé à la cloison : aucun pied au sol, on circule dessous.
  const LAMP = [20.95, 9.45, 92];
  // La porte de l'infirmerie, dans la cloison basse qui la sépare du plateau.
  const INF_DOOR = [8.4, 9.2];
  // Salle de réunion (gabarit 0.53.0), devant l'infirmerie : une table, six chaises, la place attitrée
  // du Responsable qualité au bout de la table, et une porte dans la cloison du plateau.
  const MEET_END = [21.8, 19.4], MEET_DOOR = [14.7, 15.9], TABLE = [17.3, 16.3, 20.3, 17.5];
  const MEET_SEATS = [[17.85, 15.7], [18.8, 15.7], [19.75, 15.7], [17.85, 18.15], [18.8, 18.15], [19.75, 18.15]];
  const MEET_HEAD = [16.75, 16.9], QUALITY = [20.95, 16.9];
  // Un pilote qui fait relire son plan s'assoit derrière la table, là où le Responsable qualité ne le cache pas.
  const headOf = meeting => meeting?.stage === 'plan' ? MEET_SEATS[0] : MEET_HEAD;
  // Au-delà de six, debout le long des murs de la salle.
  const MEET_MORE = [[17.1, 14.95], [20.55, 14.95], [21.4, 18.6], [18.3, 18.95], [19.3, 18.95], [21.4, 15.2], [17.3, 18.95], [20.3, 18.95]];
  const meetSpot = k => k < 6 ? MEET_SEATS[k] : MEET_MORE[(k - 6) % MEET_MORE.length].map((v, n) => n ? v - 0.45 * Math.floor((k - 6) / MEET_MORE.length) : v);
  // Places 11 et 12 : de part et d'autre du baby-foot, côté poignées, réservées aux joueurs.
  const FOOS = [11, 12];
  // Places 0 et 1 : le bout du canapé, à côté de la télé, réservé aux deux joueurs de la console.
  const GAME = [0, 1];
  // Le coin fatboys : trois poufs géants, chacun une place au repos (15, 16, 17).
  const FATBOYS = [[11.75, 7.25], [13.0, 7.75], [14.25, 7.2]], FATBOY_COLORS = [['#c1d990', '#9fb874'], ['#e0a98a', '#c4876a'], ['#8fc1bd', '#6fa29e']];
  function fatboys() {
    let s = poly([p(11.0, 6.45), p(15.0, 6.45), p(15.0, 8.55), p(11.0, 8.55)], '#232a2f', 'opacity=".9"');
    s += poly([p(11.25, 6.7), p(14.75, 6.7), p(14.75, 8.3), p(11.25, 8.3)], 'none', 'stroke="#8fc1bd" stroke-opacity=".25" stroke-dasharray="5 5"');
    return s + textOn(p(11.1, 8.6, 2), 'FATBOYS', 10, '#8fc1bd', 'office-title');
  }
  const spotsFor = D => {
    const L = D - 11;
    const spots = [[12.1, 7.85 + L], [13.25, 7.85 + L], [14.4, 7.85 + L], [14.4, 4.95], [11.0, 10.0 + L], [15.4, 9.1 + L], [13.6, 5.9], [15.2, 10.3 + L], [12.2, 10.5 + L], [13.4, 10.5 + L], [14.6, 10.5 + L], [12.35, 4.2], [11.65, 6.3], [15.5, 7.6 + L], [13.85, 5.1]];
    // Places 15 à 17 : les fatboys, entre le baby-foot et le canapé.
    spots.push(...FATBOYS);
    // Au-delà de 18 compagnons au repos, ils se tiennent en grappe devant le salon.
    for (let k = 0; spots.length < 60; k++) spots.push([10.9 + (k % 5) * 1.0, 5.2 + Math.floor(k / 5) * 0.9 + (k % 2) * 0.3]);
    return spots;
  };

  // Les déplacements suivent un chemin : une grille au dixième de case, où meubles et parois sont
  // bloqués (avec une marge pour le corps), une recherche A*, puis des lignes droites tant que la vue
  // est dégagée. On entre dans le bureau du pilote par sa porte, dans la salle d'attente par la porte du
  // pilote, à l'infirmerie par la porte de la cloison basse. Une place assise (chaise, canapé, banc, lit,
  // pouf) est dans son meuble : on la rejoint depuis la case libre la plus proche.
  const STEP = 0.1;
  function obstacles(D, count, coffins) {
    const L = D - 11, list = [];
    const r = (g0, y0, g1, y1, c = 0.3) => list.push([g0 - c, y0 - c, g1 + c, y1 + c]);
    const wallX = (gx, a, b) => r(gx - 0.02, a, gx + 0.02, b, 0.15), wallY = (gy, a, b) => r(a, gy - 0.02, b, gy + 0.02, 0.15);
    for (let i = 0; i < count; i++) { const [gx, gy] = deskOf(i), [sx, sy] = seatOf(i); r(gx, gy, gx + 2, gy + 1); r(sx - 0.32, sy - 0.32, sx + 0.32, sy + 0.32, 0.15); }
    r(9.6, 0.4, 10.2, 1.0, 0.15); r(0.35, 0.35, 1.05, 1.05, 0.15); r(9.87, 8.67 + L, 10.53, 9.33 + L, 0.15); r(0, 7.2, 0.7, 10.4, 0.2);
    // Bureau du pilote : paroi latérale, vitre avant (la porte est entre les deux), étagère, bureau.
    wallX(11, 0, 4); wallY(4, 12.3, 16); r(11.6, 0, 15.6, 0.35, 0.15); r(12.4, 1.65, 14.9, 2.5, 0.25);
    r(15.0, 4.6, 16.0, 6.0, 0.25); r(13.6, 4.08, 14.1, 4.58, 0.25);
    // La cloison du plateau : porte du pilote vers la salle d'attente, porte de l'infirmerie.
    wallX(16, 0, 1.6); wallX(16, 2.8, INF_DOOR[0]); wallX(16, INF_DOOR[1], CARE_END[1]);
    // La salle de réunion : fermée côté infirmerie, porte côté plateau ; la table et ses chaises.
    wallY(CARE_END[1], 16, MEET_END[0]); wallX(16, CARE_END[1], MEET_DOOR[0]); wallX(16, MEET_DOOR[1], MEET_END[1]);
    r(TABLE[0], TABLE[1], TABLE[2], TABLE[3], 0.2);
    for (const [x, y] of [...MEET_SEATS, MEET_HEAD, QUALITY]) r(x - 0.28, y - 0.28, x + 0.28, y + 0.28, 0.1);
    r(16.28, 0.28, 16.92, 0.92, 0.15);
    for (const g of WAIT_X) r(g - 0.2, 0.4, g + 0.32, 8.0, 0.12);
    wallY(WAIT_END[1], 16, WAIT_END[0]);
    for (const g of SICK_X) r(g - 0.2, 9.0, g + 0.32, 13.6, 0.12);
    wallX(19.2, WAIT_END[1], 10.9); wallX(19.2, 12.1, CARE_END[1]); r(19.9, 9.0, 21.5, 10.7, 0.15); r(20.2, 13.3, 21.5, 14.1, 0.2);
    // Le coin détente : baby-foot, poufs, canapé, table basse, télé.
    r(11.0, 4.75, 13.0, 5.75); for (const [x, y] of FATBOYS) r(x - 0.4, y - 0.3, x + 0.4, y + 0.3, 0.1);
    r(11.3, 6.75 + L, 15.1, 7.9 + L, 0.2); r(12, 9 + L, 14.4, 9.8 + L, 0.2); r(10.7, 7.5 + L, 11.05, 9.8 + L, 0.2);
    for (const { gx, gy } of coffins) r(gx - 0.3, gy - 0.2, gx + 2.2, gy + 1.0, 0.15);
    return list;
  }
  function grid() {
    const D = depthFor(rowsFor(scene.count)), coffins = [...(scene.farewells?.values() || [])];
    const key = `${scene.count}|${coffins.map(c => `${c.gx},${c.gy}`).join(';')}`;
    if (scene.grid?.key === key) return scene.grid;
    const W = Math.ceil(CARE_END[0] / STEP), H = Math.ceil(Math.max(D, MEET_END[1]) / STEP), blocked = new Uint8Array(W * H), list = obstacles(D, scene.count, coffins);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const gx = (i + 0.5) * STEP, gy = (j + 0.5) * STEP;
      const inside = gx > 0.1 && gy > 0.1 && (gx < 16 ? gy < D - 0.1 : gx < CARE_END[0] - 0.1 && gy < MEET_END[1] - 0.1);
      blocked[j * W + i] = !inside || list.some(([a, b, c, d]) => gx > a && gx < c && gy > b && gy < d) ? 1 : 0;
    }
    return (scene.grid = { key, W, H, blocked });
  }
  const cellOf = (g, [gx, gy]) => { const i = Math.floor(gx / STEP), j = Math.floor(gy / STEP); return i >= 0 && j >= 0 && i < g.W && j < g.H ? j * g.W + i : -1; };
  const isFree = (g, q) => { const c = cellOf(g, q); return c >= 0 && !g.blocked[c]; };
  const centre = (g, c) => [(c % g.W + 0.5) * STEP, (Math.floor(c / g.W) + 0.5) * STEP];
  function nearestFree(g, q) {
    if (isFree(g, q)) return cellOf(g, q);
    const i0 = Math.floor(q[0] / STEP), j0 = Math.floor(q[1] / STEP);
    let best = -1, bd = Infinity;
    for (let j = j0 - 30; j <= j0 + 30; j++) for (let i = i0 - 30; i <= i0 + 30; i++) {
      if (i < 0 || j < 0 || i >= g.W || j >= g.H || g.blocked[j * g.W + i]) continue;
      const d = (i - i0) ** 2 + (j - j0) ** 2; if (d < bd) { bd = d; best = j * g.W + i; }
    }
    return best;
  }
  function astar(g, s, t) {
    const { W, blocked } = g, N = blocked.length, cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const tx = t % W, ty = Math.floor(t / W), h = c => { const dx = Math.abs(c % W - tx), dy = Math.abs(Math.floor(c / W) - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const heap = [], push = (f, c) => { heap.push([f, c]); let k = heap.length - 1; while (k) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    cost[s] = 0; push(h(s), s);
    while (heap.length) {
      const [, c] = pop(); if (done[c]) continue; done[c] = 1;
      if (c === t) { const out = [c]; for (let k = c; from[k] >= 0; k = from[k]) out.push(from[k]); return out.reverse(); }
      const x = c % W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if ((x === 0 && dx < 0) || (x === W - 1 && dx > 0)) continue;
        const n = c + dy * W + dx; if (n < 0 || n >= N || blocked[n]) continue;
        // En diagonale, pas d'angle rogné : les deux cases voisines doivent être libres.
        if (dx && dy && (blocked[c + dx] || blocked[c + dy * W])) continue;
        const v = cost[c] + (dx && dy ? 1.414 : 1);
        if (v < cost[n]) { cost[n] = v; from[n] = c; push(v + h(n), n); }
      }
    }
    return null;
  }
  const clear = (g, a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (STEP / 2)); for (let k = 1; k < n; k++) if (!isFree(g, [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])) return false; return true; };
  function route(a, b) {
    const g = grid(), s = nearestFree(g, a), t = nearestFree(g, b);
    const cells = s >= 0 && t >= 0 ? astar(g, s, t) : null;
    if (!cells) return [a, b];
    const chain = cells.map(c => centre(g, c));
    if (isFree(g, a)) chain[0] = a; else chain.unshift(a);
    if (isFree(g, b)) chain[chain.length - 1] = b; else chain.push(b);
    // Lignes droites tant que la vue est dégagée. Le premier et le dernier pas (se lever d'un siège,
    // s'y asseoir) restent tels quels.
    const n = chain.length - 1, hi = isFree(g, b) ? n : n - 1, out = [chain[0]];
    let k = 0;
    if (!isFree(g, a)) { out.push(chain[1]); k = 1; }
    while (k < hi) { let m = hi; while (m > k + 1 && !clear(g, chain[k], chain[m])) m--; out.push(chain[m]); k = m; }
    if (hi < n) out.push(chain[n]);
    return out;
  }

  function plant(gx, gy, s = 1) {
    const [x, y] = p(gx, gy, 22 * s);
    return box(gx - 0.3, gy - 0.3, gx + 0.3, gy + 0.3, 22 * s, '#30363e', '#24292f', '#2a2f36') +
      `<ellipse cx="${x}" cy="${y - 18 * s}" rx="${14 * s}" ry="${22 * s}" fill="#4f6b44"/><ellipse cx="${x - 9 * s}" cy="${y - 8 * s}" rx="${10 * s}" ry="${14 * s}" fill="#5d7d50"/><ellipse cx="${x + 9 * s}" cy="${y - 12 * s}" rx="${9 * s}" ry="${15 * s}" fill="#6b8c5c"/>`;
  }
  function windowAt(g0, g1) {
    let s = panelGx(0.01, g0, g1, 50, 128, '#141a24', 'class="office-sky"') + panelGx(0.012, g0, g1, 50, 80, '#1b2130', 'class="office-horizon"');
    // Soleil et lune : placés par tick() le long de la fenêtre, d'après l'heure.
    s += `<g class="office-sun" data-g0="${g0}" data-g1="${g1}"><circle r="6" fill="#f1e3b0"/></g><g class="office-moon" data-g0="${g0}" data-g1="${g1}"><circle r="4.5" fill="#d9dde3"/><circle r="4" cx="2" cy="-1.2" class="office-moon-shade" fill="#141a24"/></g>`;
    for (const [u, hh] of [[0.5, 118], [1.3, 112], [1.8, 121], [0.2, 106]]) { const [x, y] = p(0, g0 + u, hh); s += `<circle cx="${x}" cy="${y}" r="1.2" fill="#e4e8eb" class="office-star"/>`; }
    [[0.3, 0.5], [0.7, 0.8], [1.1, 0.4], [1.5, 0.65], [1.9, 0.55]].forEach(([u, hh], k) => {
      s += panelGx(0.02, g0 + u - 0.12, g0 + u + 0.12, 50, 50 + 60 * hh, '#222a36', 'class="office-city"');
      for (let r = 0; r < 3; r++) if ((k + r) % 2 === 0) s += panelGx(0.021, g0 + u - 0.06, g0 + u - 0.01, 58 + r * 12, 63 + r * 12, '#e9c98a', 'class="office-citylight"');
    });
    // La météo du jour, découpée à la forme de la vitre : remplie par sky().
    const id = `office-clip-${String(g0).replace('.', '_')}`;
    s += `<clipPath id="${id}">${poly([p(0.01, g0, 50), p(0.01, g1, 50), p(0.01, g1, 128), p(0.01, g0, 128)], '#000')}</clipPath><g class="office-weather" data-g0="${g0}" data-g1="${g1}" clip-path="url(#${id})"></g>`;
    return s + panelGx(0.03, g0 + 1.08, g0 + 1.12, 50, 128, '#30363e') + line(p(0.03, g0, 50), p(0.03, g1, 50), '#30363e', 5);
  }
  function desk(i) {
    const [gx, gy] = deskOf(i), [sx, sy] = seatOf(i);
    // La lumière de la lampe est peinte avec le bureau : la flaque au sol sous la chaise et le bureau,
    // celle du plateau sous l'écran, le clavier et la tasse. Rien de ce qui est devant n'est éclairé par-dessus.
    const [fx, fy] = p(gx + 1.2, gy + 1.3), [dx, dy] = p(gx + 1.0, gy + 0.5, 33);
    let s = `<ellipse cx="${fx}" cy="${fy}" rx="46" ry="20" fill="#e9c98a" class="office-pool" opacity="0" data-lamp="${i}" display="none"/>`;
    s += box(gx, gy, gx + 2, gy + 1, 30, '#3b4149', '#24292f', '#2b3037') + box(gx, gy, gx + 2, gy + 1, 33, '#454c55', '#32383f', '#3a4048', 30);
    s += `<ellipse cx="${dx}" cy="${dy}" rx="30" ry="13" fill="#e9c98a" class="office-pool" opacity="0" data-lamp="${i}" display="none"/>`;
    s += box(gx + 0.75, gy + 0.3, gx + 0.95, gy + 0.42, 46, '#1a1e23', '#15181d', '#1a1e23', 33);
    s += box(gx + 0.25, gy + 0.22, gx + 1.45, gy + 0.32, 74, '#121519', '#0D1117', '#1c2026', 40);
    s += panelGy(gy + 0.325, gx + 0.31, gx + 1.39, 44, 70, '#101317', 'class="office-screen"');
    [[0.38, 1.05], [0.38, 1.25], [0.5, 0.95], [0.38, 1.15]].forEach(([u0, u1], k) => { s += panelGy(gy + 0.33, gx + u0, gx + u1, 64 - k * 5.5, 66 - k * 5.5, '#30363e', `class="office-code c${k}" opacity="0"`); });
    s += box(gx + 0.95, gy + 0.55, gx + 1.6, gy + 0.78, 35, '#1a1e23', '#15181d', '#1a1e23', 33);
    s += box(gx + 1.7, gy + 0.3, gx + 1.85, gy + 0.45, 44, '#e4e8eb', '#C9D1D9', '#AEB7C2', 33);
    // Lampe de bureau, allumée par tick() une fois le soleil couché.
    s += box(gx + 0.08, gy + 0.12, gx + 0.18, gy + 0.22, 70, '#3b4149', '#2b3037', '#32383f', 33);
    const [lx, ly] = p(gx + 0.13, gy + 0.17, 72);
    s += `<path d="M${lx - 9} ${ly + 8}L${lx - 4} ${ly - 4}L${lx + 4} ${ly - 4}L${lx + 9} ${ly + 8}Z" fill="#45494f"/>`;
    // Le siège, devant le bureau : dessiné après lui, pour ne pas passer dessous.
    s += box(sx - 0.32, sy - 0.32, sx + 0.32, sy + 0.32, 18, '#30363e', '#202429', '#262b31');
    return `<g data-desk="${i}">${s}</g>`;
  }
  // L'ampoule, posée au-dessus du voile de nuit (la lumière projetée est peinte avec le bureau).
  function lampLight(i) {
    const [gx, gy] = deskOf(i), [lx, ly] = p(gx + 0.13, gy + 0.17, 72);
    return `<ellipse cx="${lx}" cy="${ly + 8}" rx="9" ry="3" fill="#e9c98a" class="office-bulb" data-lamp="${i}" display="none"/>`;
  }
  // Salle d'attente : une annexe du plateau, à droite du bureau du pilote, séparée par une vitre.
  // Infirmerie : bancs à gauche, salle de soins vitrée à droite (lit, bureau du Docteur, croix).
  function infirmary() {
    const [X1, Y1] = CARE_END, Y0 = WAIT_END[1];
    let s = poly([p(19.2, Y0), p(X1, Y0), p(X1, Y1), p(19.2, Y1)], '#232022');
    // Lit, bureau du Docteur et paroi de la salle de soins : des calques à leur profondeur (props()).
    s += textOn(p(16.4, Y1 - 0.1, 2), 'INFIRMERIE', 12, '#e07a6f', 'office-title');
    return s;
  }
  // Le sol de la salle de réunion, ses faces avant, et son titre. Table, chaises, parois : props().
  function meetingRoom() {
    const [X1, Y1] = MEET_END, Y0 = CARE_END[1];
    let s = poly([p(16, Y1), p(X1, Y1), p(X1, Y1, -14), p(16, Y1, -14)], '#0A0E13') + poly([p(X1, Y0), p(X1, Y1), p(X1, Y1, -14), p(X1, Y0, -14)], '#080B10');
    s += poly([p(16, Y0), p(X1, Y0), p(X1, Y1), p(16, Y1)], '#1b1f26');
    let grid = '';
    for (let i = 17; i < X1; i++) { const a = p(i, Y0), b = p(i, Y1); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    for (let j = Math.ceil(Y0 + 0.01); j < Y1; j++) { const a = p(16, j), b = p(X1, j); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    s += `<path d="${grid}" stroke="#252a33" fill="none"/>`;
    s += `<path d="M${p(16, Y1)}L${p(X1, Y1)}L${p(X1, Y0)}" stroke="#9db4d8" stroke-opacity=".35" stroke-width="1.5" fill="none"/>`.replace(/(\d),(\d)/g, '$1 $2');
    // Un tapis sous la table.
    s += poly([p(TABLE[0] - 0.6, TABLE[1] - 0.95), p(TABLE[2] + 0.6, TABLE[1] - 0.95), p(TABLE[2] + 0.6, TABLE[3] + 0.95), p(TABLE[0] - 0.6, TABLE[3] + 0.95)], '#222a36', 'opacity=".9"');
    s += textOn(p(16.4, Y1 - 0.1, 2), 'SALLE DE RÉUNION', 12, '#9db4d8', 'office-title');
    return s;
  }
  function waitingRoom() {
    const X1 = WAIT_END[0], Y1 = CARE_END[1];
    let s = poly([p(16, Y1), p(X1, Y1), p(X1, Y1, -14), p(16, Y1, -14)], '#0A0E13') + poly([p(X1, 0), p(X1, Y1), p(X1, Y1, -14), p(X1, 0, -14)], '#080B10');
    s += poly([p(16, 0), p(X1, 0), p(X1, WAIT_END[1]), p(16, WAIT_END[1])], '#201e1c') + poly([p(16, WAIT_END[1]), p(X1, WAIT_END[1]), p(X1, Y1), p(16, Y1)], '#1c2022');
    let grid = '';
    for (let i = 17; i < X1; i++) { const a = p(i, 0), b = p(i, Y1); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    for (let j = 1; j < Y1; j++) { const a = p(16, j), b = p(X1, j); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    s += `<path d="${grid}" stroke="#29262a" fill="none"/>`;
    s += `<path d="M${p(16, Y1)}L${p(X1, Y1)}L${p(X1, 0)}" stroke="#dfbd80" stroke-opacity=".35" stroke-width="1.5" fill="none"/>`.replace(/(\d),(\d)/g, '$1 $2');
    s += poly([p(16, 0), p(X1, 0), p(X1, 0, WALL), p(16, 0, WALL)], '#1f242b') + poly([p(16, 0, WALL), p(X1, 0, WALL), p(X1, -0.25, WALL), p(16, -0.25, WALL)], '#30363e');
    s += panelGx(X1, -0.25, 0, 0, WALL, '#262b31') + line(p(16, 0, 2), p(X1, 0, 2), '#30363e', 3);
    s += textOn(p(16.4, 0, 120), 'SALLE D’ATTENTE', 12, '#dfbd80', 'office-title');
    // Une affiche et une plante au fond, puis les bancs, du fond vers l'avant.
    s += panelGy(0.01, 19.9, 21.4, 44, 88, '#2a2f36', 'stroke="#30363e" stroke-width="2"') + textOn(p(20.1, 0, 70), 'MERCI DE', 10, '#97a2ae', 'office-title') + textOn(p(20.1, 0, 56), 'PATIENTER', 10, '#97a2ae', 'office-title');
    s += infirmary() + meetingRoom();
    // Les vitres et la paroi côté plateau sont des calques à leur profondeur : voir props().
    return s;
  }
  function background(count) {
    const D = depthFor(rowsFor(count)), L = D - 11;
    let s = poly([p(0, D), p(16, D), p(16, D, -14), p(0, D, -14)], '#0A0E13') + poly([p(16, 0), p(16, D), p(16, D, -14), p(16, 0, -14)], '#080B10') + poly([p(0, 0), p(16, 0), p(16, D), p(0, D)], '#1c2026');
    let grid = '';
    for (let i = 1; i < 16; i++) { const a = p(i, 0), b = p(i, D); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    for (let j = 1; j < D; j++) { const a = p(0, j), b = p(16, j); grid += `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    s += `<path d="${grid}" stroke="#252a31" fill="none"/>`;
    s += `<path d="M${p(0, D)}L${p(16, D)}L${p(16, 0)}" stroke="#c1d990" stroke-opacity=".35" stroke-width="1.5" fill="none"/>`.replace(/(\d),(\d)/g, '$1 $2');
    s += poly([p(0, 0), p(0, D), p(0, D, WALL), p(0, 0, WALL)], '#191d22') + poly([p(0, 0), p(16, 0), p(16, 0, WALL), p(0, 0, WALL)], '#1f242b');
    s += poly([p(0, 0, WALL), p(0, D, WALL), p(-0.25, D, WALL), p(-0.25, 0, WALL)], '#30363e') + poly([p(0, 0, WALL), p(16, 0, WALL), p(16, -0.25, WALL), p(0, -0.25, WALL)], '#30363e');
    s += line(p(0, D, 2), p(0, 0, 2), '#30363e', 3) + line(p(0, 0, 2), p(16, 0, 2), '#30363e', 3);
    s += windowAt(1.0, 3.2) + windowAt(4.0, 6.2);
    for (let w = 12; w + 2.2 < D - 0.5; w += 4) s += windowAt(w, w + 2.2);
    // Les mémoires des compagnons, rangées contre le mur.
    s += box(0, 7.2, 0.7, 10.4, 96, '#30363e', '#202429', '#262b31');
    [12, 40, 68].forEach((hb, row) => { for (let k = 0; k < 8; k++) { const g = 7.45 + k * 0.36; s += panelGx(0.71, g, g + 0.26, hb, hb + 20 + (k * 7 % 6), BOOKS[(k + row) % 8], 'opacity=".85"'); } });
    s += textOn(p(0.72, 10.2, 100), 'AI-MEMORY', 11, '#97a2ae', 'office-title', -0.447);
    // Écran de coordination : les trois compteurs sont remplis par update().
    s += panelGy(0.01, 2.0, 8.6, 38, 134, '#101317', 'stroke="#30363e" stroke-width="2"');
    s += textOn(p(2.4, 0, 114), 'COORDINATION', 13, '#c1d990', 'office-title');
    s += textOn(p(2.4, 0, 94), '', 14, '#e4e8eb', 'office-line1') + textOn(p(2.4, 0, 74), '', 14, '#dfbd80', 'office-line2') + textOn(p(2.4, 0, 54), '', 14, '#97a2ae', 'office-line3');
    // Horloge posée contre le mur, à l'heure de l'ordinateur.
    const [cx, cy] = p(9.7, 0.02, 100);
    let ticks = '';
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; ticks += `<path d="M${(11 * Math.sin(a)).toFixed(2)} ${(-11 * Math.cos(a)).toFixed(2)}L${(13 * Math.sin(a)).toFixed(2)} ${(-13 * Math.cos(a)).toFixed(2)}" stroke="#0D1117" stroke-width="1.4"/>`; }
    s += `<g transform="matrix(0.894 0.447 0 1 ${cx} ${cy})"><circle r="17" fill="#30363e"/><circle r="15" fill="#e4e8eb"/>${ticks}<path class="office-hand-h" d="M0 0L0 -7" stroke="#0D1117" stroke-width="2.6" stroke-linecap="round"/><path class="office-hand-m" d="M0 0L0 -11" stroke="#0D1117" stroke-width="1.6" stroke-linecap="round"/><path class="office-hand-s" d="M0 0L0 -12" stroke="#dfbd80" stroke-linecap="round"/><circle r="1.8" fill="#c1d990"/></g>`;
    // Bureau du pilote : sol, étagère, paroi vitrée arrière.
    s += poly([p(11, 0), p(16, 0), p(16, 4), p(11, 4)], '#211f1b') + box(11.6, 0, 15.6, 0.35, 84, '#30363e', '#24292f', '#2a2f36', 80);
    for (let k = 0; k < 9; k++) { const g = 11.8 + k * 0.38; s += panelGy(0.36, g, g + 0.26, 84, 84 + 18 + (k * 5 % 7), BOOKS[(k * 3) % 8], 'opacity=".8"'); }
    s += textOn(p(12, 0, 132), 'DÉCISIONS', 11, '#dfbd80', 'office-title');
    s += waitingRoom();
    s += fatboys();
    // Puis le salon, toujours à l'avant de la pièce.
    s += poly([p(10.6, 6.4 + L), p(15.8, 6.4 + L), p(15.8, 10.6 + L), p(10.6, 10.6 + L)], '#1d211b');
    s += poly([p(11, 6.8 + L), p(15.4, 6.8 + L), p(15.4, 10.2 + L), p(11, 10.2 + L)], 'none', 'stroke="#c1d990" stroke-opacity=".25" stroke-dasharray="6 6"');
    const [bx, by] = p(11, 10 + L); s += `<ellipse cx="${bx}" cy="${by - 8}" rx="26" ry="15" fill="#3a4436"/>`;
    s += textOn(p(11, 10.62 + L, 2), 'SALON', 12, '#c1d990', 'office-title');
    s += poly([p(0, 0), p(16, 0), p(16, D), p(0, D)], '#05070a', 'class="office-veil" opacity="0"') + poly([p(0, 0), p(0, D), p(0, D, WALL), p(0, 0, WALL)], '#05070a', 'class="office-veil" opacity="0"') + poly([p(0, 0), p(16, 0), p(16, 0, WALL), p(0, 0, WALL)], '#05070a', 'class="office-veil" opacity="0"') + poly([p(16, 0), p(CARE_END[0], 0), p(...CARE_END), p(16, CARE_END[1])], '#05070a', 'class="office-veil" opacity="0"') + poly([p(16, 0), p(WAIT_END[0], 0), p(WAIT_END[0], 0, WALL), p(16, 0, WALL)], '#05070a', 'class="office-veil" opacity="0"');
    return s;
  }
  // Coin console : un meuble bas, la télé tournée vers le salon, la console posée à côté.
  // L'écran s'anime seulement quand deux compagnons au repos y jouent. Son propre calque : le
  // compagnon assis au dernier bureau, derrière, passe dessous ; les joueurs du canapé, devant.
  const tvZ = L => Math.round((10.85 + 8.6 + L) * 10);
  function tvCorner(L) {
    let s = '';
    s += box(10.7, 7.5 + L, 11.05, 9.8 + L, 18, '#3b4149', '#24292f', '#2b3037');
    s += box(10.82, 8.15 + L, 10.9, 8.55 + L, 26, '#1a1e23', '#15181d', '#1a1e23', 18);
    s += box(10.8, 7.6 + L, 10.9, 9.1 + L, 66, '#1a1e23', '#121519', '#1a1e23', 26);
    s += panelGx(10.905, 7.68 + L, 9.02 + L, 30, 62, '#101317', 'class="office-tv"');
    s += `<g class="office-game" display="none">${panelGx(10.91, 7.68 + L, 9.02 + L, 30, 62, '#1b3140')}${panelGx(10.915, 7.68 + L, 9.02 + L, 30, 33, '#2c4a3a')}${panelGx(10.92, 7.8 + L, 7.88 + L, 40, 52, '#c1d990')}${panelGx(10.92, 8.82 + L, 8.9 + L, 40, 52, '#dfbd80')}`;
    { const [bx2, by2] = p(10.92, 7.98 + L, 46); s += `<circle cx="${bx2}" cy="${by2}" r="2.4" fill="#e4e8eb" class="office-tvball"/></g>`; }
    s += box(10.78, 9.2 + L, 11.0, 9.7 + L, 25, '#30363e', '#202429', '#262b31', 18);
    s += panelGx(11.005, 9.3 + L, 9.6 + L, 21, 22, '#c1d990', 'class="office-consoleled"');
    return s;
  }
  // Baby-foot, entre la machine à café et le salon. La balle ne roule que s'il y a deux joueurs.
  // Il a son propre calque, placé entre ses deux joueurs : celui du fond passe derrière la table,
  // celui de devant (de dos) passe devant.
  const FOOS_Z = Math.round((11.0 + 5.75) * 10) + 2;
  function foosball() {
    let s = '';
    for (const [g, y] of [[11.1, 4.85], [12.8, 4.85], [11.1, 5.55], [12.8, 5.55]]) s += box(g, y, g + 0.1, y + 0.1, 20, '#2b3037', '#1a1e23', '#202429');
    s += box(11.0, 4.75, 13.0, 5.75, 32, '#4a5059', '#30363e', '#3a4048', 20) + box(11.12, 4.87, 12.88, 5.63, 33, '#4f7d55', '#3a5e3f', '#446c49', 32);
    for (const g of [11.4, 11.8, 12.2, 12.6]) { s += line(p(g, 4.45, 36), p(g, 6.05, 36), '#c9d1d9', 1.6); for (const y of [4.45, 6.05]) { const [hx, hy] = p(g, y, 36); s += `<circle cx="${hx}" cy="${hy}" r="2.6" fill="#2b3037"/>`; } }
    { const [fx, fy] = p(11.5, 5.25, 34); s += `<circle cx="${fx}" cy="${fy}" r="2.6" fill="#e4e8eb" class="office-ball" display="none"/>`; }
    return s;
  }
  // Profondeur. Tout ce qui se tient debout dans la pièce (meubles, vitres, cloisons, compagnons) est un
  // calque à part, rangé selon sa place sur le plan : plus gx + gy est grand, plus il est devant. Un
  // objet long est coupé en tranches, chacune à sa profondeur : un compagnon qui passe derrière une
  // tranche passe dessous, devant elle il passe dessus. Seuls le sol, les murs du fond et ce qui y est
  // accroché restent dans le décor (office-bg), sous tout le reste.
  const depth = (gx, gy) => Math.floor((gx + gy) * 10);
  const GOLD = '#dfbd80', RED = '#e07a6f';
  const tranches = (a0, a1, w) => { const n = Math.max(1, Math.ceil((a1 - a0) / w - 1e-9)), step = (a1 - a0) / n; return Array.from({ length: n }, (_, k) => [a0 + k * step, a0 + (k + 1) * step, k, n]); };
  // Une vitre ou une cloison le long de gy (gx fixe) ou de gx (gy fixe), en tranches de 0,3 case :
  // un compagnon s'en tient à 0,17 case au moins, assez pour être du bon côté de chaque tranche.
  function wallX(out, gx, y0, y1, fill, stroke, deco = () => '') {
    for (const [a, b, k, n] of tranches(y0, y1, 0.3)) {
      let s = panelGx(gx, a, b + 0.003, 0, 112, fill) + line(p(gx, a, 112), p(gx, b, 112), stroke, 1.5, 'stroke-opacity=".6"') + line(p(gx, a, 0), p(gx, b, 0), stroke, 1.5, 'stroke-opacity=".6"');
      if (k === 0) s += line(p(gx, a, 0), p(gx, a, 112), stroke, 1.5, 'stroke-opacity=".6"');
      if (k === n - 1) s += line(p(gx, b, 0), p(gx, b, 112), stroke, 1.5, 'stroke-opacity=".6"');
      out.push({ svg: s + deco(a, b), z: depth(gx, a) });
    }
  }
  function wallY(out, gy, x0, x1, fill, stroke, deco = () => '') {
    for (const [a, b, k, n] of tranches(x0, x1, 0.3)) {
      let s = panelGy(gy, a, b + 0.003, 0, 112, fill) + line(p(a, gy, 112), p(b, gy, 112), stroke, 1.5, 'stroke-opacity=".6"') + line(p(a, gy, 0), p(b, gy, 0), stroke, 1.5, 'stroke-opacity=".6"');
      if (k === 0) s += line(p(a, gy, 0), p(a, gy, 112), stroke, 1.5, 'stroke-opacity=".6"');
      if (k === n - 1) s += line(p(b, gy, 0), p(b, gy, 112), stroke, 1.5, 'stroke-opacity=".6"');
      out.push({ svg: s + deco(a, b), z: depth(a, gy) });
    }
  }
  // Un meuble fait de blocs, coupé le long de gx en tranches d'environ 0,5 case.
  function sliced(out, boxes, x0, x1, gyFront, w = 0.5, extra = () => '') {
    for (const [a, b] of tranches(x0, x1, w)) {
      let s = '';
      for (const [g0, y0, g1, y1, h, top, left, right, base = 0] of boxes) { const c0 = Math.max(g0, a), c1 = Math.min(g1, b + 0.003); if (c1 > c0) s += box(c0, y0, c1, y1, h, top, left, right, base); }
      out.push({ svg: s + extra(a, b), z: depth(a, gyFront) });
    }
  }
  function fatboy(k) {
    const [gx, gy] = FATBOYS[k], [x, y] = p(gx, gy), [c, d] = FATBOY_COLORS[k];
    return `<ellipse cx="${x}" cy="${y + 2}" rx="27" ry="12" fill="#000" opacity=".35"/><path d="M${x - 26} ${y - 2}q-2 -22 12 -30q14 -7 28 0q14 8 12 30q-2 10 -26 10q-24 0 -26 -10z" fill="${d}"/><path d="M${x - 24} ${y - 4}q2 -16 24 -16q22 0 24 16q-4 9 -24 9q-20 0 -24 -9z" fill="${c}"/><path d="M${x - 10} ${y - 27}q6 -4 14 -1" stroke="#fff" stroke-opacity=".35" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  }
  function props(count) {
    const D = depthFor(rowsFor(count)), L = D - 11, out = [];
    // Plantes, bureaux et leur chaise. Assis, le compagnon est devant son bureau ; l'ampoule a son calque,
    // au-dessus du bureau et hors de l'assombrissement de la nuit.
    for (const [gx, gy, k] of [[9.9, 0.7, 1], [0.7, 0.7, 1.15], [10.2, 9 + L, 1.1], [16.6, 0.6, 1.05]]) out.push({ svg: plant(gx, gy, k), z: depth(gx, gy) });
    for (let i = 0; i < count; i++) { const [gx, gy] = deskOf(i); out.push({ svg: desk(i), z: depth(gx + 1, gy + 0.5) }); out.push({ svg: lampLight(i), z: depth(gx + 1, gy + 0.5) + 1, bulb: true }); }
    // Bureau du pilote : paroi latérale, vitre avant (montants et titre), bureau, machine à café.
    wallX(out, 11, 0, 4, 'rgba(223,189,128,.06)', GOLD);
    wallY(out, 4, 12.3, 16, 'rgba(223,189,128,.06)', GOLD, (a, b) => {
      let s = '';
      for (const g of [13.5, 14.75]) if (g >= a && g < b) s += line(p(g, 4), p(g, 4, 112), '#dfbd80', 1, 'stroke-opacity=".5"');
      if (a <= 12.6 && 12.6 < b) s += textOn(p(12.6, 4, 92), 'BUREAU DU PILOTE', 12, '#dfbd80', 'office-title');
      return s;
    });
    {
      let s = box(12.4, 1.65, 14.9, 2.5, 34, '#4a4f58', '#33373e', '#3d424a') + box(12.5, 1.75, 13.3, 1.85, 64, '#30363e', '#24292f', '#2a2f36', 38);
      s += box(12.85, 1.85, 12.95, 2.0, 40, '#1a1e23', '#15181d', '#1a1e23', 34);
      const [x, y] = p(12.9, 1.85, 52); s += `<circle cx="${x}" cy="${y}" r="3" fill="#c1d990"/>`;
      s += box(14.2, 1.9, 14.7, 2.25, 36, '#e4e8eb', '#C9D1D9', '#AEB7C2', 34) + textOn(p(12.75, 2.5, 14), 'PILOTE', 11, '#e4e8eb', 'office-title');
      out.push({ svg: s, z: depth(13.65, 2.07) });
    }
    {
      // Contre la paroi de la salle d'attente : juste derrière elle, devant ceux qui passent à côté.
      let s = box(15.0, 4.6, 16.0, 6.0, 44, '#3b4149', '#24292f', '#2b3037') + box(15.25, 4.75, 15.75, 5.2, 74, '#121519', '#0D1117', '#1c2026', 44);
      const [lx, ly] = p(15.5, 5.2, 66); s += `<circle cx="${lx - 6}" cy="${ly}" r="2.5" fill="#c1d990" class="office-led"/>`;
      out.push({ svg: s, z: 202 });
    }
    {
      // La fontaine à eau, à gauche de la machine à café, contre la vitre du bureau du pilote : meuble blanc, deux robinets, la bonbonne bleue
      // retournée dessus.
      let s = box(13.6, 4.08, 14.1, 4.58, 46, '#e4e8eb', '#AEB7C2', '#C9D1D9');
      for (const [g, c] of [[13.75, '#e07a6f'], [13.95, '#7fb0d6']]) { const [x, y] = p(g, 4.58, 40); s += `<rect x="${x - 2}" y="${y - 2}" width="4" height="5" rx="1.5" fill="${c}"/>`; }
      s += box(13.67, 4.16, 14.03, 4.5, 50, '#8fb9d6', '#5f8fb3', '#7aa6c6', 46);
      s += box(13.7, 4.19, 14.0, 4.47, 74, '#a9cde4', '#7aa6c6', '#93bcd8', 50).replace(/<(polygon|path)/g, '<$1 fill-opacity=".85"');
      s += box(13.77, 4.26, 13.93, 4.4, 79, '#cfe3f0', '#93bcd8', '#a9cde4', 74);
      out.push({ svg: s, z: depth(14.1, 4.58) });
    }
    // Paroi entre le pilote et la salle d'attente (porte au milieu), puis entre le plateau et la salle
    // d'attente et l'infirmerie (porte de l'infirmerie).
    const lintel = (gx, y0, y1, color) => line(p(gx, y0, 112), p(gx, y1, 112), color, 1.5, 'stroke-opacity=".6"');
    wallX(out, 16, 0, 1.6, 'rgba(223,189,128,.05)', GOLD, (a, b) => b >= 1.6 - 1e-6 ? lintel(16, 1.6, 2.8, '#dfbd80') : '');
    wallX(out, 16, 2.8, INF_DOOR[0], 'rgba(223,189,128,.05)', GOLD, (a, b) => b >= INF_DOOR[0] - 1e-6 ? lintel(16, INF_DOOR[0], INF_DOOR[1], '#dfbd80') : '');
    wallX(out, 16, INF_DOOR[1], CARE_END[1], 'rgba(223,189,128,.05)', GOLD);
    // Cloison entre la salle d'attente et l'infirmerie : stores baissés (on ne voit pas le patient depuis
    // la salle d'attente) et le panneau à croix.
    const Y0 = WAIT_END[1];
    wallY(out, Y0, 16, WAIT_END[0], 'rgba(31,36,43,.45)', GOLD, (a, b) => {
      const a1 = Math.max(a, 16.05), b1 = Math.min(b + 0.003, WAIT_END[0] - 0.05);
      let s = '';
      if (b1 > a1) { for (let h = 4; h < 108; h += 6) s += panelGy(Y0 + 0.01, a1, b1, h, h + 4.4, '#b9b2a4', 'opacity=".92"'); s += panelGy(Y0 + 0.012, a, b + 0.003, 106, 112, '#5c5a55'); }
      for (const g of [17.5, 19.0, 20.5]) if (g >= a && g < b) s += line(p(g, Y0 + 0.015, 4), p(g, Y0 + 0.015, 106), '#8f887a', 1);
      if (a <= 19.45 && 19.45 < b) {
        s += panelGy(Y0 + 0.02, 19.45, 20.55, 62, 104, '#2a2f36', 'stroke="#e07a6f" stroke-opacity=".7" stroke-width="1.5"');
        s += panelGy(Y0 + 0.03, 19.92, 20.08, 68, 98, '#e07a6f') + panelGy(Y0 + 0.03, 19.72, 20.28, 79, 87, '#e07a6f');
      }
      return s;
    });
    // Salle de soins : paroi vitrée (porte côté bancs), lit, bureau du Docteur.
    wallX(out, 19.2, Y0, 10.9, 'rgba(224,122,111,.05)', RED, (a, b) => b >= 10.9 - 1e-6 ? lintel(19.2, 10.9, 12.1, '#e07a6f') : '');
    wallX(out, 19.2, 12.1, CARE_END[1], 'rgba(224,122,111,.05)', RED);
    out.push({ svg: box(19.9, 9.0, 21.5, 10.7, 18, '#e4e8eb', '#AEB7C2', '#C9D1D9') + box(19.9, 9.0, 21.5, 9.5, 24, '#f1f3f5', '#C9D1D9', '#dfe3e7', 18), z: depth(20.7, 9.85) });
    {
      // Au mur, l'écran de contrôle (éteint hors opération) ; au-dessus du lit, la lampe d'opération.
      const g = Y0 + 0.05, [x0, y0] = p(20.88, g, 78), pulse = [[0, 0], [5, 0], [7, -7], [10, 7], [12, 0], [17, 0], [19, -4], [21, 0]];
      let s = panelGy(g, 20.8, 21.65, 62, 92, '#121519', 'stroke="#3b4149" stroke-width="2"') + panelGy(g + 0.01, 20.86, 21.59, 66, 88, '#101317');
      s += `<g class="office-op-on" display="none"><path class="office-ecg" pathLength="100" d="M${pulse.map(([u, v]) => `${x0 + u} ${y0 + u / 2 + v}`).join('L')}" stroke="#8fd19e" stroke-width="1.8" fill="none" stroke-linejoin="round" stroke-linecap="round"/></g>`;
      out.push({ svg: s, z: depth(21.6, 8.65) - 2 });
      const a = p(20.7, Y0 + 0.05, 110), b = p(20.7, 9.0, 116), [lx, ly] = p(...LAMP);
      s = line(a, b, '#97a2ae', 3) + line(b, [lx, ly - 6], '#97a2ae', 3) + `<ellipse cx="${lx}" cy="${ly - 3}" rx="15" ry="7" fill="#C9D1D9"/><ellipse cx="${lx}" cy="${ly}" rx="13" ry="5.5" fill="#5c6470"/><ellipse cx="${lx}" cy="${ly}" rx="11" ry="4.4" fill="#fff3cf" class="office-op-on" display="none"/>`;
      out.push({ svg: s, z: depth(20.7, 9.85) + 6 });
    }
    out.push({ svg: box(20.2, 13.3, 21.5, 14.1, 34, '#3b4149', '#24292f', '#2b3037') + box(20.5, 13.6, 20.7, 13.8, 42, '#e4e8eb', '#C9D1D9', '#AEB7C2', 34), z: depth(20.85, 13.7) });
    // Salle de réunion : vitre côté infirmerie (le tableau des bonnes pratiques y est accroché), cloison
    // côté plateau avec sa porte, puis la table et les chaises, coupées en tranches.
    const BLUE = '#9db4d8', M0 = CARE_END[1];
    wallY(out, M0, 16, MEET_END[0], 'rgba(157,180,216,.05)', BLUE);
    // Le tableau est collé sur la vitre : celui qui longe la cloison côté salon passe toujours derrière,
    // ce qui est dans la salle passe devant. Coupé en tranches comme la vitre (chaque tranche montre sa part
    // du même dessin), chacune un peu plus en avant que la vitre pour couvrir toute la largeur d'un compagnon.
    const board = panelGx(16.03, 16.2, 19.25, 40, 104, '#e9edf1', 'stroke="#9db4d8" stroke-width="2"') + textOn(p(16.05, 19.05, 90), 'BONNES PRATIQUES', 9, '#2e3846', 'office-title', -0.447) + textOn(p(16.05, 19.05, 72), '', 8, '#334052', 'office-bp1', -0.447) + textOn(p(16.05, 19.05, 56), '', 8, '#334052', 'office-bp2', -0.447);
    for (const [a, b, k, n] of tranches(16.2, 19.25, 0.3)) {
      const a0 = k ? a : a - 0.1, b0 = k === n - 1 ? b + 0.1 : b + 0.003, id = `office-board-${k}`;
      out.push({ svg: `<clipPath id="${id}"><polygon points="${pts([p(16, a0, 0), p(16, b0, 0), p(16, b0, 130), p(16, a0, 130)])}"/></clipPath><g clip-path="url(#${id})">${board}</g>`, z: depth(16, a + 1.2) });
    }
    wallX(out, 16, M0, MEET_DOOR[0], 'rgba(157,180,216,.05)', BLUE, (a, b) => b >= MEET_DOOR[0] - 1e-6 ? lintel(16, MEET_DOOR[0], MEET_DOOR[1], BLUE) : '');
    wallX(out, 16, MEET_DOOR[1], MEET_END[1], 'rgba(157,180,216,.05)', BLUE);
    const chair = ([x, y], back) => box(x - 0.26, y - 0.26, x + 0.26, y + 0.26, 16, '#3d4a5c', '#2e3846', '#354150') + (back === 'y0' ? box(x - 0.26, y - 0.26, x + 0.26, y - 0.16, 40, '#46546a', '#334052', '#3b4859', 16) : back === 'y1' ? box(x - 0.26, y + 0.16, x + 0.26, y + 0.26, 40, '#46546a', '#334052', '#3b4859', 16) : back === 'x1' ? box(x + 0.16, y - 0.26, x + 0.26, y + 0.26, 40, '#46546a', '#334052', '#3b4859', 16) : box(x - 0.26, y - 0.26, x - 0.16, y + 0.26, 40, '#46546a', '#334052', '#3b4859', 16));
    // Les chaises du fond (dossier côté vitre) sont derrière la table ; celles de devant, devant.
    MEET_SEATS.forEach((q, k) => out.push({ svg: chair(q, k < 3 ? 'y0' : 'y1'), z: depth(q[0], q[1]) - 2 }));
    out.push({ svg: chair(MEET_HEAD, 'x0'), z: depth(MEET_HEAD[0], MEET_HEAD[1]) - 2 });
    out.push({ svg: chair(QUALITY, 'x1'), z: depth(QUALITY[0], QUALITY[1]) - 2 });
    sliced(out, [[TABLE[0], TABLE[1], TABLE[2], TABLE[3], 30, '#5a6270', '#3b4149', '#454c55']], TABLE[0], TABLE[2], TABLE[1], 0.5, (a, b) => {
      let s = '';
      // Des feuilles et un carnet sur la table, devant chaque place.
      for (const g of [17.85, 18.8, 19.75]) if (g >= a && g < b) s += box(g - 0.18, TABLE[1] + 0.1, g + 0.18, TABLE[1] + 0.35, 31, '#e4e8eb', '#C9D1D9', '#AEB7C2', 30) + box(g - 0.18, TABLE[3] - 0.35, g + 0.18, TABLE[3] - 0.1, 31, '#e4e8eb', '#C9D1D9', '#AEB7C2', 30);
      if (a <= 19.95 && 19.95 < b) s += box(19.95, 16.75, 20.15, 17.05, 33, '#9db4d8', '#7d94b8', '#8aa1c4', 30);
      return s;
    });
    // Bancs, en tranches d'une case : assis devant, on est devant ; en marchant derrière, on passe derrière.
    const bench = (g, y0, y1, back, seat) => { for (const [a, b] of tranches(y0, y1, 0.95)) out.push({ svg: box(g - 0.2, a, g - 0.08, b + 0.003, 34, ...back) + box(g - 0.2, a, g + 0.32, b + 0.003, 14, ...seat), z: Math.floor((g + 0.2 + a) * 10) }); };
    for (const g of WAIT_X) bench(g, 0.4, 8.0, ['#3d4a5c', '#2e3846', '#354150'], ['#46546a', '#334052', '#3b4859']);
    for (const g of SICK_X) bench(g, 9.0, 13.6, ['#5c4a4f', '#40343a', '#4a3d43'], ['#6a555b', '#4a3c42', '#56464c']);
    // Le coin détente : poufs (assis dessus, on est devant), canapé et table basse en tranches.
    FATBOYS.forEach(([gx, gy], k) => out.push({ svg: fatboy(k), z: depth(gx, gy) - 3 }));
    const sofa = '#46546a', sofaL = '#334052', sofaR = '#3b4859';
    sliced(out, [[11.3, 6.75 + L, 15.1, 7.05 + L, 44, '#3d4a5c', '#2e3846', '#354150'], [11.3, 7.05 + L, 15.1, 7.9 + L, 18, sofa, sofaL, sofaR], [11.3, 6.75 + L, 11.6, 7.9 + L, 28, sofa, sofaL, sofaR], [14.8, 6.75 + L, 15.1, 7.9 + L, 28, sofa, sofaL, sofaR]], 11.3, 15.1, 6.75 + L);
    sliced(out, [[12, 9 + L, 14.4, 9.8 + L, 14, '#3b4149', '#24292f', '#2b3037'], [12.6, 9.2 + L, 12.8, 9.4 + L, 20, '#e4e8eb', '#C9D1D9', '#AEB7C2', 14]], 12, 14.4, 9 + L);
    return out;
  }
  // L'opération : bras gantés du Docteur, bistouri et pince au-dessus du patient, lumière de la lampe.
  // Un calque à part, devant le patient : le Docteur, lui, est derrière le lit.
  function operation() {
    const [x, y] = p(...CARE), [dx, dy] = p(...OPERATE), tx = x - 2, ty = y - 24, [lx, ly] = p(...LAMP);
    const arm = (sx, sy, hx, hy, cls, tool) => `<g class="${cls}" style="transform-origin:${sx}px ${sy}px"><path d="M${sx} ${sy}Q${(sx + hx) / 2 - 3} ${(sy + hy) / 2 + 5} ${hx} ${hy}" stroke="#AEB7C2" stroke-width="9.5" fill="none" stroke-linecap="round"/><path d="M${sx} ${sy}Q${(sx + hx) / 2 - 3} ${(sy + hy) / 2 + 5} ${hx} ${hy}" stroke="#f1f3f5" stroke-width="7.5" fill="none" stroke-linecap="round"/>${tool}<circle cx="${hx}" cy="${hy}" r="5" fill="#6fb3ad"/></g>`;
    let s = `<path d="M${lx - 9} ${ly + 3}L${tx - 22} ${ty + 8}Q${tx} ${ty + 20} ${tx + 24} ${ty + 4}L${lx + 9} ${ly + 3}Z" fill="#fff3cf" class="office-op-light"/>`;
    // L'incision, au milieu du torse.
    s += `<path d="M${tx - 5} ${ty + 5}L${tx + 6} ${ty - 0.5}" stroke="#b8433a" stroke-width="2.4" stroke-linecap="round"/>`;
    const [ax, ay] = [tx - 12, ty - 5], [bx, by] = [tx + 9, ty - 12];
    s += arm(dx - 9, dy - 32, ax, ay, 'office-op-left', `<path d="M${ax} ${ay}L${tx - 4} ${ty + 4}M${ax + 3} ${ay - 2}L${tx - 3} ${ty + 3}" stroke="#97a2ae" stroke-width="1.6" stroke-linecap="round"/>`);
    s += arm(dx + 11, dy - 33, bx, by, 'office-op-right', `<path d="M${bx} ${by}L${tx + 5} ${ty - 3}" stroke="#97a2ae" stroke-width="2.4" stroke-linecap="round"/><path d="M${tx + 5.5} ${ty - 4}L${tx + 3} ${ty + 1}" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>`);
    // Sans soin en cours, il ausculte seulement : le pavillon du stéthoscope sur le torse, rien d'autre.
    const [cx, cy] = [tx + 1, ty - 1], ear = [dx + 1, dy - 34];
    const listen = arm(dx + 11, dy - 33, cx + 1, cy - 5, 'office-op-listen', `<path d="M${ear[0]} ${ear[1]}C${ear[0] + 2} ${ear[1] + 20} ${cx - 16} ${cy + 6} ${cx - 2} ${cy}" stroke="#30363e" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="${cx}" cy="${cy + 1}" rx="5" ry="3.4" fill="#97a2ae" stroke="#5c6470"/>`).replace('#6fb3ad', '#e9d4c0');
    return `<g data-pose="operate">${s}</g><g data-pose="listen">${listen}</g>`;
  }
  // Le Docteur, quand l'infirmerie est vide : il fait quelques pas dans la salle de soins et lâche une
  // réplique. Écrites ici : le Docteur n'est pas un agent, il n'a pas de mémoire où les tenir.
  const DOCTOR_SPOTS = [[21.6, 8.65], [20.3, 12.7], [19.7, 11.5], [21.6, 11.6]];
  const DOCTOR_QUIPS = ['Personne ? Je relis mes ordonnances.', 'Rien à signaler. C’est suspect.', 'Je soigne les fichiers, pas les rhumes.', 'Qui a oublié son marqueur de fin ?', 'Un point chaud ? Je prends sa température.', 'Doublon détecté… ah non, mon reflet.', 'Mon stéthoscope entend ronfler les fichiers.', 'Une mémoire saine dans un dossier sain.', 'Salle vide. Je vais en profiter pour dormir.', 'Grade stagiaire, pronostic excellent.'];
  // En tournée dans la salle de travail : il passe près de quelques bureaux et lâche un mot au passage.
  const DOCTOR_ROUNDS = ['Je passe juste prendre les constantes.', 'Pas de fièvre dans ces fichiers ?', 'Pensez à cligner des yeux, même les agents.', 'Belle tenue de journal, bravo.', 'Une pause de temps en temps, docteur dixit.', 'Cette mémoire a l’air en pleine forme.', 'Rien de cassé ici ? Parfait.', 'Respirez… voilà, on committe.'];
  // Une tournée : il va voir deux ou trois compagnons présents sur le Plateau, au travail à leur bureau
  // ou libres au salon, jamais un bureau vide. Personne vers qui aller : il reste dans sa salle de soins.
  // Le Responsable qualité fait la même, entre deux réunions. `home` : la place où finit la tournée.
  function tourOf(model, home) {
    const stops = [];
    model.agents.forEach((a, i) => {
      if (scene.walking.has(a.key)) return;
      if ((a.state === 'work' && i < scene.count) || a.state === 'rest') stops.push({ key: a.key });
    });
    if (!stops.length) return null;
    stops.sort(() => Math.random() - 0.5);
    const tour = [];
    for (const q of stops.slice(0, 2 + Math.floor(Math.random() * 2))) { tour.push(q); if (Math.random() < 0.75) tour.push('quip'); }
    tour.push(home);
    return tour;
  }
  // Où est maintenant ce compagnon, s'il est toujours à son bureau ou libre au salon : il a pu changer
  // de place ou d'état depuis le départ de la tournée.
  function whereIs(model, key) {
    const i = model.agents.findIndex(x => x.key === key), a = model.agents[i];
    if (a?.state === 'work' && i < scene.count) return { state: 'work', desk: deskOf(i), at: seatOf(i) };
    const at = a?.state === 'rest' ? scene.figures.get(key)?.el._goal : null;
    return at ? { state: 'rest', at } : null;
  }
  // Une place debout à côté de quelqu'un : libre de meubles, du même côté des parois, et la plus à
  // l'écart possible des autres (le Docteur compris).
  function besideSpot(at, self) {
    const g = grid(), others = [scene.doctor, scene.pilot, ...[...scene.figures.values()].map(f => f.el)].filter(el => el !== self && el._goal).map(el => el._goal);
    let best = null, top = -Infinity;
    for (let k = 0; k < 16; k++) {
      const t = k * Math.PI / 8, c = nearestFree(g, [at[0] + Math.cos(t) * 1.05, at[1] + Math.sin(t) * 1.05]);
      if (c < 0) continue;
      const q = centre(g, c), far = Math.hypot(q[0] - at[0], q[1] - at[1]);
      if (far > 1.7 || q[0] > 15.8 || (q[0] > 11 && q[1] < 4.1)) continue;
      const room = Math.min(1.4, ...others.map(o => Math.hypot(o[0] - q[0], o[1] - q[1]))), score = room - far * 0.3;
      if (score > top) { top = score; best = q; }
    }
    return best;
  }
  // Adieux d'un compagnon mis à la corbeille : un cercueil à l'avant de l'open space, deux bougies,
  // des fleurs, et son fantôme qui salue en s'envolant. Quelques secondes, puis plus rien.
  const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  function funeral(name, gx, gy, color) {
    let s = `<ellipse cx="${p(gx + 0.9, gy + 0.35)[0]}" cy="${p(gx + 0.9, gy + 0.35)[1]}" rx="62" ry="24" fill="#000" opacity=".35"/>`;
    // Tapis, tréteaux, puis le cercueil et son couvercle.
    s += poly([p(gx - 0.5, gy - 0.4), p(gx + 2.3, gy - 0.4), p(gx + 2.3, gy + 1.1), p(gx - 0.5, gy + 1.1)], '#3a2431', 'opacity=".9"');
    for (const g of [gx + 0.15, gx + 1.45]) s += box(g, gy + 0.05, g + 0.12, gy + 0.65, 10, '#4b3a2c', '#2e241b', '#3a2e22');
    s += box(gx, gy, gx + 1.8, gy + 0.7, 22, '#8a6142', '#5a3d29', '#6e4b33', 10);
    s += box(gx + 0.05, gy + 0.05, gx + 1.75, gy + 0.65, 25, '#a47552', '#7a5236', '#8a5f40', 22);
    s += box(gx + 0.6, gy + 0.22, gx + 1.2, gy + 0.48, 26, '#c1d990', '#9fb874', '#aac47f', 25);
    s += textOn(p(gx + 0.25, gy + 0.72, 13), esc(name.length > 16 ? `${name.slice(0, 15)}…` : name), 8, '#f3e6d0', 'office-funeral-name');
    // Bouquet sur le couvercle.
    for (const [u, v, c] of [[1.4, 0.3, '#e3a8a3'], [1.5, 0.45, '#e2cf8a'], [1.35, 0.5, '#d6a0b6'], [1.55, 0.25, '#e4e8eb']]) { const [fx, fy] = p(gx + u, gy + v, 27); s += `<circle cx="${fx}" cy="${fy}" r="3.2" fill="${c}"/>`; }
    // Deux bougies aux bouts.
    for (const [u, v] of [[-0.25, 0.85], [2.05, -0.15]]) {
      s += box(gx + u, gy + v, gx + u + 0.14, gy + v + 0.14, 18, '#f3e6d0', '#d8cbb4', '#e4d7c0');
      const [cx, cy] = p(gx + u + 0.07, gy + v + 0.07, 24); s += `<ellipse cx="${cx}" cy="${cy}" rx="2.4" ry="4" fill="#dfbd80" class="office-flame"/>`;
    }
    // Le fantôme, avec son écharpe de la couleur du compagnon, salue et s'envole.
    const [hx, hy] = p(gx + 0.9, gy + 0.35, 40);
    s += `<g class="office-ghost"><g transform="translate(${hx - 15} ${hy - 44})">
      <ellipse cx="15" cy="-4" rx="10" ry="3" fill="none" stroke="#e2cf8a" stroke-width="2"/>
      <path d="M2 40V14a13 13 0 0 1 26 0v26l-4.3-4-4.3 4-4.4-4-4.3 4-4.4-4z" fill="#eef2f4" opacity=".92"/>
      <circle cx="10.5" cy="15" r="2" fill="#15181d"/><circle cx="19.5" cy="15" r="2" fill="#15181d"/>
      <path d="M11 21q4 3.5 8 0" stroke="#15181d" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      <path d="M3 25h24" stroke="${color}" stroke-width="3.4" stroke-linecap="round"/>
      <path class="office-wave" d="M27 22l7-8" stroke="#eef2f4" stroke-width="4.4" stroke-linecap="round"/>
      <g transform="translate(30 -14)"><rect width="38" height="15" rx="7" fill="#e4e8eb"/><text x="19" y="11" font-size="9" text-anchor="middle" fill="#15181d" class="office-funeral-bye">Salut !</text></g>
    </g></g>`;
    return s;
  }

  // Les silhouettes : au poste (de dos), main levée, au repos (de face, une tasse), en marche.
  const FIGURES = {
    play: c => `<g class="office-play"><rect x="17" y="50" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="37" r="13" fill="${c}"/><circle cx="25" cy="36" r="2" fill="#0D1117"/><circle cx="35" cy="36" r="2" fill="#0D1117"/><path d="M25 42q5 3 10 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="13" cy="64" rx="5" ry="5" fill="${c}"/><ellipse cx="47" cy="64" rx="5" ry="5" fill="${c}"/></g>`,
    desk: c => `<g class="office-bob"><ellipse cx="16" cy="60" rx="5" ry="8" fill="${c}"/><ellipse cx="44" cy="60" rx="5" ry="8" fill="${c}"/><rect x="17" y="50" width="26" height="34" rx="12" fill="${c}"/><rect x="17" y="50" width="26" height="34" rx="12" fill="#0D1117" opacity=".18"/><circle cx="30" cy="37" r="13" fill="${c}"/><path d="M17 36a13 13 0 0 1 26 0z" fill="#0D1117" opacity=".22"/></g>`,
    // Assis au canapé, le regard tourné vers la télé, une manette dans les mains.
    game: c => `<g class="office-bob"><rect x="17" y="50" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="37" r="13" fill="${c}"/><circle cx="22.5" cy="35" r="2" fill="#0D1117"/><circle cx="31.5" cy="35" r="2" fill="#0D1117"/><path d="M23 42q4 2.5 8 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="19" y="61" width="22" height="8" rx="4" fill="#30363e"/><circle cx="24" cy="65" r="1.5" fill="#c1d990"/><circle cx="36" cy="65" r="1.5" fill="#dfbd80"/><ellipse cx="19" cy="66" rx="4.5" ry="4.5" fill="${c}"/><ellipse cx="41" cy="66" rx="4.5" ry="4.5" fill="${c}"/></g>`,
    arm: c => `<path d="M41 56L51 28" stroke="${c}" stroke-width="7" stroke-linecap="round"/><circle cx="51.5" cy="25" r="5" fill="${c}"/>`,
    rest: c => `<rect x="17" y="50" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="37" r="13" fill="${c}"/><path d="M23 36q2.5-2.5 5 0M32 36q2.5-2.5 5 0M25 42q5 4 10 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="36" y="60" width="10" height="11" rx="2" fill="#e4e8eb"/><path d="M39 56q-2-3 0-6M43 56q-2-3 0-6" class="office-steam" stroke="#97a2ae" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
    wait: c => `<rect x="17" y="50" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="37" r="13" fill="${c}"/><circle cx="25" cy="36" r="2" fill="#0D1117"/><circle cx="35" cy="36" r="2" fill="#0D1117"/><path d="M26 43h8" stroke="#0D1117" stroke-width="2" stroke-linecap="round"/><ellipse cx="19" cy="74" rx="5" ry="4" fill="${c}"/><ellipse cx="41" cy="74" rx="5" ry="4" fill="${c}"/>`,
    // Allongé sur le lit de soins, la tête sur l'oreiller, sous une couverture, le pansement au front.
    lie: c => `<g transform="translate(28 70) rotate(-26.57) scale(1.15)"><rect x="-26" y="-10" width="34" height="20" rx="10" fill="${c}"/><circle cx="17" cy="0" r="11" fill="${c}"/><path d="M14 -5.5q2 2 0 4M14 1.5q2 2 0 4" stroke="#0D1117" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M20.5 -2.5v5" stroke="#0D1117" stroke-width="1.8" stroke-linecap="round"/><rect x="-28" y="-12" width="20" height="24" rx="6" fill="#e07a6f" opacity=".85"/><path d="M-8 -12v24" stroke="#c9645a" stroke-width="2"/><g transform="translate(23 -1) rotate(90)"><rect x="-6" y="-2.5" width="12" height="5" rx="2" fill="#f1e3d3"/><rect x="-2.5" y="-6" width="5" height="12" rx="2" fill="#f1e3d3"/></g></g>`,
    // Un pansement en croix sur le front : le Docteur l'a signalé.
    plaster: '<g transform="rotate(-20 36 28)"><rect x="30" y="25.5" width="12" height="5" rx="2" fill="#f1e3d3"/><rect x="33.5" y="22" width="5" height="12" rx="2" fill="#f1e3d3"/></g>',
    // Debout devant le cercueil, mains jointes, yeux baissés, une larme.
    mourn: c => `<rect x="21" y="76" width="7" height="14" rx="3.5" fill="${c}"/><rect x="32" y="76" width="7" height="14" rx="3.5" fill="${c}"/><rect x="17" y="48" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="35" r="13" fill="${c}"/><path d="M23 35q2.5 2.5 5 0M32 35q2.5 2.5 5 0M26.5 42.5q3.5-2 7 0" stroke="#0D1117" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M36.5 38.5q-1.6 2.6 0 3.6q1.6-1 0-3.6z" fill="#9ccfd9"/><ellipse cx="30" cy="66" rx="6" ry="4.5" fill="${c}"/><ellipse cx="30" cy="66" rx="6" ry="4.5" fill="#0D1117" opacity=".15"/>`,
    walk: c => `<g class="office-hop"><rect class="office-leg-l" x="21" y="76" width="7" height="14" rx="3.5" fill="${c}"/><rect class="office-leg-r" x="32" y="76" width="7" height="14" rx="3.5" fill="${c}"/><rect x="17" y="48" width="26" height="34" rx="12" fill="${c}"/><circle cx="30" cy="35" r="13" fill="${c}"/><circle cx="25" cy="34" r="2" fill="#0D1117"/><circle cx="35" cy="34" r="2" fill="#0D1117"/></g>`
  };
  // Le Docteur, en blouse, une croix sur la poitrine. Il n'est pas un compagnon : un clic ouvre son bilan.
  const DOCTOR_SVG = '<rect x="16" y="50" width="28" height="36" rx="12" fill="#f1f3f5"/><path d="M30 50v36" stroke="#C9D1D9" stroke-width="1.5"/><rect x="34" y="60" width="7" height="2.4" fill="#e07a6f"/><rect x="36.3" y="57.7" width="2.4" height="7" fill="#e07a6f"/><circle cx="30" cy="37" r="13" fill="#e9d4c0"/><circle cx="25" cy="36" r="2" fill="#0D1117"/><circle cx="35" cy="36" r="2" fill="#0D1117"/><path d="M25 42q5 3 10 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M20 52q-2 14 6 16" stroke="#30363e" stroke-width="2" fill="none"/><circle cx="26" cy="68" r="2.5" fill="#97a2ae"/>';
  // En opération : calot, masque et lampe frontale, les yeux baissés sur le patient. Les bras sont dans operation().
  const DOCTOR_OPERATING = '<rect x="16" y="50" width="28" height="36" rx="12" fill="#f1f3f5"/><path d="M30 50v36" stroke="#C9D1D9" stroke-width="1.5"/><g transform="rotate(7 30 50)"><circle cx="30" cy="37" r="13" fill="#e9d4c0"/><path d="M16.6 34a13.4 13.4 0 0 1 26.8 0q-13.4-5-26.8 0z" fill="#6fb3ad"/><circle cx="33" cy="28" r="3.6" fill="#97a2ae"/><circle cx="33" cy="28" r="2.2" fill="#fff3cf"/><path d="M25.5 36.6q2.2 1.8 4.4 0M34 36.6q2.2 1.8 4.4 0" stroke="#0D1117" stroke-width="1.9" fill="none" stroke-linecap="round"/><path d="M18.6 40.5q12-2.5 24 0q-1 9-11.6 9.6q-10.6-.6-12.4-9.6z" fill="#8fc9c4"/><path d="M22 43.5q9-1.5 18 0M23.5 46.3q7.5-1 15 0" stroke="#6fb3ad" stroke-width="1" fill="none"/></g>';
  // En auscultation : tête nue, le regard baissé sur le patient, le stéthoscope aux oreilles.
  const DOCTOR_LISTENING = '<rect x="16" y="50" width="28" height="36" rx="12" fill="#f1f3f5"/><path d="M30 50v36" stroke="#C9D1D9" stroke-width="1.5"/><g transform="rotate(7 30 50)"><path d="M16.6 38q0 14 14 17.5q13-3.5 12.8-17.5" stroke="#30363e" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="30" cy="37" r="13" fill="#e9d4c0"/><path d="M25.5 37q2.2 1.8 4.4 0M34 37q2.2 1.8 4.4 0" stroke="#0D1117" stroke-width="1.9" fill="none" stroke-linecap="round"/><path d="M28 43.5q4 2 7.5 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/></g>';
  const PILOT = '<rect x="16" y="50" width="28" height="36" rx="12" fill="#e4e8eb"/><path d="M25 50L30 60L35 50z" fill="#c1d990"/><circle cx="30" cy="37" r="13" fill="#e4e8eb"/><circle cx="25" cy="36" r="2" fill="#0D1117"/><circle cx="35" cy="36" r="2" fill="#0D1117"/><path d="M25 42q5 3 10 0" stroke="#0D1117" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M16 36a14 14 0 0 1 28 0" stroke="#c1d990" stroke-width="3" fill="none"/><rect x="13" y="33" width="5" height="9" rx="2" fill="#c1d990"/>';

  // Le Responsable qualité : assis au bout de la table de réunion, lunettes et bloc-notes ; debout, avec
  // des jambes, quand il fait sa tournée. Comme le
  // Docteur, ce n'est pas un agent : ses répliques sont écrites ici.
  const QUALITY_SVG = '<rect x="17" y="50" width="26" height="34" rx="12" fill="#9db4d8"/><path d="M25 50L30 58L35 50z" fill="#e4e8eb"/><circle cx="30" cy="37" r="13" fill="#e9d4c0"/><path d="M17 33a13 13 0 0 1 26 0z" fill="#4a5262"/><circle cx="25" cy="37" r="3.6" fill="none" stroke="#0D1117" stroke-width="1.6"/><circle cx="35" cy="37" r="3.6" fill="none" stroke="#0D1117" stroke-width="1.6"/><path d="M28.6 37h2.8" stroke="#0D1117" stroke-width="1.6"/><path d="M26 44h8" stroke="#0D1117" stroke-width="2" stroke-linecap="round"/><rect x="33" y="60" width="13" height="17" rx="1.5" fill="#f1f3f5" transform="rotate(-8 39 68)"/><rect x="36" y="58.5" width="6" height="3" rx="1" fill="#97a2ae" transform="rotate(-8 39 68)"/><path d="M35.5 65h8M35.8 68.5h8M36 72h5" stroke="#97a2ae" stroke-width="1.2" transform="rotate(-8 39 68)"/><ellipse cx="19" cy="74" rx="5" ry="4" fill="#9db4d8"/><ellipse cx="41" cy="74" rx="5" ry="4" fill="#9db4d8"/>';
  const QUALITY_POSES = {
    sit: QUALITY_SVG,
    stand: '<rect x="21" y="78" width="7" height="12" rx="3.5" fill="#4a5262"/><rect x="32" y="78" width="7" height="12" rx="3.5" fill="#4a5262"/>' + QUALITY_SVG,
    walk: '<g class="office-hop"><rect class="office-leg-l" x="21" y="78" width="7" height="12" rx="3.5" fill="#4a5262"/><rect class="office-leg-r" x="32" y="78" width="7" height="12" rx="3.5" fill="#4a5262"/>' + QUALITY_SVG + '</g>'
  };
  // Hors réunion, de temps en temps : des petites phrases de responsable qualité, pince-sans-rire.
  const QUALITY_QUIPS = ['Une bonne pratique sans cas réel, c’est une opinion.', 'Vingt règles, pas une de plus. J’ai compté.', 'J’ai relu mes notes. Deux fois. Par principe.', 'Ce café n’a pas de cas d’origine. Je le tolère.', 'Ajouter une règle ? Laquelle on retire ?', 'Non conforme. Mais joli.', 'Je ne juge pas. J’évalue, nuance.', 'Le doublon est l’ennemi de la mémoire.', 'Vérifiable, sinon ce n’est qu’un vœu.', 'Rien à redire. Je vérifie quand même.'];
  // En tournée auprès des compagnons, entre deux réunions.
  const QUALITY_ROUNDS = ['Je ne contrôle pas. Je passe.', 'Tu as un cas réel pour ça ?', 'Continue, je prends juste des notes.', 'C’est écrit quelque part, ça ?', 'Bonne pratique repérée. Je la surveille.', 'Bien rangé. Suspect, mais bien rangé.', 'Ça marche ? Alors note pourquoi.', 'Une erreur notée est une erreur utile.', 'Ne change rien. Enfin, si, la virgule.', 'Vu, vérifié, revérifié.'];
  const QUALITY_SAYS = { proposals: 'J’attends les propositions du pilote.', review: 'Un cas réel, sinon je refuse.', apply: 'Verdict rendu. Au pilote d’appliquer.', done: 'Résumé prêt, il est à lire.', plan: 'Je relis ton plan. En entier.' };
  const svg = (w, h, vb, cls) => { const n = document.createElementNS(NS, 'svg'); n.setAttribute('width', w); n.setAttribute('height', h); n.setAttribute('viewBox', vb); n.setAttribute('aria-hidden', 'true'); n.setAttribute('class', cls); return n; };
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  const scene = { root: null, count: -1, players: [], gamers: [], visitor: '', seats: new Map(), patient: '', sickSeats: new Map(), meetSeats: new Map(), figures: new Map(), spots: new Map(), walking: new Map(), moving: new Map(), talking: new Map(), timers: [] };

  function build(container) {
    const root = node('div', 'office-root');
    const stage = node('div', 'office-stage');
    const cam = node('div', 'office-cam');
    const bg = svg(1420, 840, '-330 0 1420 840', 'office-bg');
    const people = node('div', 'office-people');
    const pilot = node('button', 'office-figure office-pilot');
    pilot.type = 'button';
    const pilotTag = node('span', 'office-tags');
    pilotTag.append(node('span', 'office-tag office-tag-pilot', 'Toi · pilote'), node('span', 'office-badge', ''));
    const pilotSvg = svg(60, 96, '0 0 60 96', 'office-body'); pilotSvg.innerHTML = PILOT;
    pilot.append(pilotTag, pilotSvg);
    const foos = svg(1420, 840, '-330 0 1420 840', 'office-fg'); foos.innerHTML = foosball(); foos.style.zIndex = FOOS_Z;
    const tv = svg(1420, 840, '-330 0 1420 840', 'office-fg');
    const doctor = node('button', 'office-figure office-doctor'); doctor.type = 'button';
    const doctorTags = node('span', 'office-tags'), doctorTalk = node('span', 'office-talk is-quip', '');
    doctorTalk.hidden = true; doctorTags.append(node('span', 'office-tag office-tag-doctor', 'Docteur'), doctorTalk);
    const doctorSvg = svg(60, 96, '0 0 60 96', 'office-body'); doctorSvg.innerHTML = `<g class="office-doctor-body">${DOCTOR_SVG}</g>`;
    doctor.append(doctorTags, doctorSvg); people.append(doctor);
    const op = svg(1420, 840, '-330 0 1420 840', 'office-fg office-op'); op.innerHTML = operation();
    op.style.zIndex = zAt(...CARE) + 1; op.style.display = 'none'; people.append(op);
    const quality = node('button', 'office-figure office-quality'); quality.type = 'button';
    const qualityTags = node('span', 'office-tags'), qualityTalk = node('span', 'office-talk is-quip', '');
    qualityTalk.hidden = true; qualityTags.append(node('span', 'office-tag office-tag-quality', 'Responsable qualité'), qualityTalk);
    const qualitySvg = svg(60, 96, '0 0 60 96', 'office-body'); qualitySvg.innerHTML = '<ellipse cx="30" cy="90" rx="16" ry="6" fill="#000" opacity=".4"/><g class="office-quality-body"></g>';
    quality.append(qualityTags, qualitySvg); people.append(quality);
    cam.append(bg, people, pilot, foos, tv); stage.append(cam);
    const legend = node('div', 'office-legend');
    for (const [cls, text] of [['work', 'Au travail : terminal ouvert, tâche qui vient de partir ou mémoire en cours d’écriture'], ['dec', 'Attend ta décision : en salle d’attente, clique pour le faire entrer'], ['sick', 'Signalé par le Docteur : à l’infirmerie, clique pour l’ausculter'], ['meet', 'En réunion d’équipe : clique sur le Responsable qualité pour le résumé'], ['rest', 'Au repos : au salon']]) { const item = node('span', `office-key office-key-${cls}`); item.append(node('i'), node('span', '', text)); legend.append(item); }
    root.append(stage, legend);
    container.replaceChildren(root);
    Object.assign(scene, { root, stage, cam, bg, foos, tv, people, pilot, doctor, doctorTalk, op, docPose: '', quality, qualityTalk, qualityPose: '', props: [], count: -1, figures: new Map() });
    new ResizeObserver(() => frame()).observe(stage);
    return root;
  }

  function frame() {
    if (!scene.root) return;
    const D = depthFor(rowsFor(scene.count));
    const x0 = OX - 32 * D - 20, x1 = 1110, y0 = 30, y1 = OY + Math.max(16 + D, CARE_END[0] + CARE_END[1], MEET_END[0] + MEET_END[1]) * 16 + 30;
    const W = scene.stage.clientWidth || 1000, H = scene.stage.clientHeight || 660;
    const z = Math.min(W / (x1 - x0), H / (y1 - y0), 1.25);
    const tx = (W - (x1 - x0) * z) / 2 - x0 * z, ty = (H - (y1 - y0) * z) / 2 - y0 * z;
    scene.cam.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${z.toFixed(3)})`;
  }

  // Profondeur d'un compagnon : selon sa case, comme les meubles et les parois (voir props()).
  const zAt = (gx, gy) => Math.round((gx + gy) * 10);
  function place(el, gx, gy) {
    const [x, y] = p(gx, gy);
    el.style.left = `${Math.round(x - 35)}px`; el.style.top = `${Math.round(y - 114)}px`; el.style.zIndex = zAt(gx, gy);
  }

  function freeSpot(model, except) {
    const used = new Set([...scene.spots].filter(([key]) => key !== except && model.agents.some(a => a.key === key && a.state === 'rest')).map(([, v]) => v));
    const free = []; for (let k = 0; k < 60; k++) if (!used.has(k) && !FOOS.includes(k) && !GAME.includes(k)) free.push(k);
    // Les fatboys passent tôt dans l'ordre : on s'y installe avant de remplir tout le canapé.
    const rank = k => k >= 15 && k < 15 + FATBOYS.length ? 2.5 + (k - 15) : k;
    free.sort((a, b) => rank(a) - rank(b));
    return free;
  }

  // Aller à une place : le compagnon marche le long du chemin, à pas réguliers (7 s au plus). Sans
  // position connue (premier affichage, pièce redessinée) ou quand le système demande moins
  // d'animations, il y est tout de suite.
  const setAt = (el, gx, gy) => { el._at = [gx, gy]; place(el, gx, gy); };
  function go(el, key, gx, gy) {
    if (el._goal && el._goal[0] === gx && el._goal[1] === gy) { if (!scene.moving.has(el)) place(el, gx, gy); return; }
    el._goal = [gx, gy];
    if (!el._at || reduced()) { scene.moving.delete(el); scene.walking.delete(key); setAt(el, gx, gy); return; }
    const pts = route(el._at, [gx, gy]), cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const total = cum[cum.length - 1];
    if (total < 0.05) { scene.moving.delete(el); scene.walking.delete(key); setAt(el, gx, gy); return; }
    scene.moving.set(el, { key, pts, cum, total, t0: performance.now(), dur: Math.min(7000, Math.max(600, total / 2.6 * 1000)) });
    scene.walking.set(key, true);
    if (!scene.raf) scene.raf = requestAnimationFrame(stride);
  }
  function stride(now) {
    scene.raf = 0;
    let arrived = false;
    for (const [el, m] of scene.moving) {
      if (!el.isConnected) { scene.moving.delete(el); scene.walking.delete(m.key); continue; }
      const d = Math.min(1, (now - m.t0) / m.dur) * m.total;
      let k = 1; while (k < m.cum.length - 1 && m.cum[k] < d) k++;
      const a = m.pts[k - 1], b = m.pts[k], u = Math.min(1, (d - m.cum[k - 1]) / ((m.cum[k] - m.cum[k - 1]) || 1));
      setAt(el, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u);
      if (d >= m.total) { scene.moving.delete(el); scene.walking.delete(m.key); arrived = true; }
    }
    if (arrived && scene.model) draw(scene.model);
    if (scene.moving.size) scene.raf = requestAnimationFrame(stride);
  }

  // Pendant une cérémonie d'adieu, tout le monde se réunit autour du cercueil, sur la bande libre à
  // l'avant de l'open space, de chaque côté, les plus proches d'abord.
  function mournSpots(c, D) {
    const list = [];
    for (const gy of [D - 0.55, D - 2.35, D - 1.45]) for (let gx = 0.8; gx < 9.9; gx += 0.85) {
      // Ni devant ni derrière le cercueil : on doit voir son nom et le fantôme qui s'envole.
      if (gx > c.gx - 1.1 && gx < c.gx + 2.8) continue;
      list.push([+gx.toFixed(2), +gy.toFixed(2)]);
    }
    const mid = [c.gx + 0.9, c.gy + 0.35];
    return list.sort((a, b) => Math.hypot(a[0] - mid[0], (a[1] - mid[1]) * 1.6) - Math.hypot(b[0] - mid[0], (b[1] - mid[1]) * 1.6));
  }

  function draw(model) {
    const D = depthFor(rowsFor(model.agents.length)), spots = spotsFor(D);
    const mourning = scene.ceremony && Date.now() < scene.ceremony.release ? scene.ceremony : null;
    const mourners = mourning ? mournSpots(mourning, D) : [];
    const keep = new Set(model.agents.map(a => a.key));
    // Baby-foot : il faut deux compagnons au repos. On garde les mêmes joueurs tant qu'ils se reposent.
    const resting = model.agents.filter(a => a.state === 'rest').map(a => a.key);
    let players = (scene.players || []).filter(k => resting.includes(k));
    for (const k of resting) if (players.length < 2 && !players.includes(k)) players.push(k);
    if (players.length < 2) players = [];
    for (const [key, spot] of scene.spots) if (FOOS.includes(spot) && !players.includes(key)) scene.spots.delete(key);
    players.forEach((k, n) => scene.spots.set(k, FOOS[n]));
    scene.players = players;
    // Console : les deux suivants au repos prennent les manettes, devant la télé.
    let gamers = (scene.gamers || []).filter(k => resting.includes(k) && !players.includes(k));
    for (const k of resting) if (gamers.length < 2 && !gamers.includes(k) && !players.includes(k)) gamers.push(k);
    if (gamers.length < 2) gamers = [];
    for (const [key, spot] of scene.spots) if (GAME.includes(spot) && !gamers.includes(key)) scene.spots.delete(key);
    gamers.forEach((k, n) => scene.spots.set(k, GAME[n]));
    scene.gamers = gamers;
    // Salle d'attente : chaque compagnon en attente garde sa place. Celui qu'on a cliqué entre chez le
    // pilote ; s'il en remplace un autre, les deux échangent leur place.
    // Même règle à l'infirmerie : le compagnon cliqué entre en salle de soins, et échange sa place avec
    // celui qui en sort.
    // `kept` : à défaut de clic, celui qui garde la place du dedans.
    const seat = (state, seats, current, kept = '') => {
      const waiting = model.agents.filter(a => a.state === state).map(a => a.key);
      for (const key of [...seats.keys()]) if (!waiting.includes(key)) seats.delete(key);
      for (const key of waiting) if (!seats.has(key)) { const used = new Set(seats.values()); let k = 0; while (used.has(k)) k++; seats.set(key, k); }
      const inside = waiting.includes(model.selected) ? model.selected : waiting.includes(kept) ? kept : '';
      if (inside && current && current !== inside && waiting.includes(current)) {
        const a = seats.get(current), b = seats.get(inside);
        seats.set(current, b); seats.set(inside, a);
      }
      return inside;
    };
    // Le pilote est en salle de réunion : personne n'entre dans son bureau vide, tout le monde attend
    // en salle d'attente.
    const visitor = scene.visitor = model.meeting?.pilotIn ? (seat('dec', scene.seats, ''), '') : seat('dec', scene.seats, scene.visitor);
    // Un soin en cours (lancé par un clic ou par le pilote) met aussi son compagnon sur le lit, sans clic.
    const caring = model.agents.filter(a => a.state === 'sick' && a.care).map(a => a.key);
    const patient = scene.patient = seat('sick', scene.sickSeats, scene.patient, caring.includes(scene.patient) ? scene.patient : caring[0]);
    // Salle de réunion : chacun garde sa chaise le temps de la réunion. Celui qui la mène (s'il n'est pas
    // déjà au bureau du pilote) prend le bout de table, face au Responsable qualité.
    const host = model.meeting?.host || '';
    seat('meet', scene.meetSeats, '');
    if (host && scene.meetSeats.has(host)) scene.meetSeats.delete(host);
    for (const [key, f] of scene.figures) if (!keep.has(key)) { f.el.remove(); scene.figures.delete(key); scene.spots.delete(key); }
    model.agents.forEach((a, i) => {
      let f = scene.figures.get(a.key);
      if (!f) {
        const el = node('button', 'office-figure'); el.type = 'button';
        const tags = node('span', 'office-tags'), tag = node('span', 'office-tag', a.name);
        const talk = node('span', 'office-talk', '…'), ask = node('span', 'office-ask', '?');
        tags.append(tag, talk, ask);
        const body = svg(60, 96, '0 0 60 96', 'office-body');
        el.append(tags, body); scene.people.append(el);
        f = { key: a.key, el, tag, talk, ask, body, pose: '' };
        scene.figures.set(a.key, f);
      }
      f.el.onclick = () => model.onOpen?.(a.key);
      const color = PALETTE[i % PALETTE.length];
      f.tag.textContent = a.name; f.tag.style.borderColor = color;
      f.el.title = a.detail ? `${a.name} · ${labelOf(a)} · ${a.detail}` : `${a.name} · ${labelOf(a)}`;
      f.el.setAttribute('aria-label', `${a.name}, ${labelOf(a)}. Voir ce qu’il attend`);
      if (a.state === 'rest') { if (!scene.spots.has(a.key)) scene.spots.set(a.key, freeSpot(model, a.key)[0]); }
      else scene.spots.delete(a.key);
      const mourn = mourning && mourners[(i + 1) % mourners.length].map((v, k) => v + (k ? 0.3 : 0.4) * Math.floor((i + 1) / mourners.length));
      const [gx, gy] = mourn ? mourn : a.state === 'rest' ? spots[scene.spots.get(a.key)] : a.state === 'dec' ? (a.key === visitor ? VISIT : waitSpot(scene.seats.get(a.key))) : a.state === 'sick' ? (a.key === patient ? CARE : sickSpot(scene.sickSeats.get(a.key))) : a.state === 'meet' ? (a.key === host ? headOf(model.meeting) : meetSpot(scene.meetSeats.get(a.key))) : seatOf(i);
      go(f.el, a.key, gx, gy);
      // Le joueur du côté le plus proche nous tourne le dos : il regarde la table.
      const pose = scene.walking.has(a.key) ? 'walk' : mourn ? 'mourn' : gamers.includes(a.key) ? 'game' : players[0] === a.key ? 'play' : players[1] === a.key ? 'playback' : a.state === 'dec' ? (a.key === visitor ? 'visit' : 'wait') : a.state === 'sick' ? (a.key === patient ? 'lie' : 'sick') : a.state === 'meet' ? (a.key === host || scene.meetSeats.get(a.key) % 6 < 3 || scene.meetSeats.get(a.key) >= 6 ? 'wait' : 'desk') : a.state;
      if (pose + color !== f.pose) {
        f.pose = pose + color;
        f.body.innerHTML = (pose === 'lie' ? '' : '<ellipse cx="30" cy="90" rx="16" ry="6" fill="#000" opacity=".4"/>') + (pose === 'lie' ? FIGURES.lie(color) : pose === 'walk' ? FIGURES.walk(color) : pose === 'mourn' ? FIGURES.mourn(color) : pose === 'play' ? FIGURES.play(color) : pose === 'playback' ? `<g class="office-play">${FIGURES.desk(color)}</g>` : pose === 'game' ? FIGURES.game(color) : pose === 'rest' ? FIGURES.rest(color) : pose === 'wait' ? FIGURES.wait(color) : pose === 'sick' ? FIGURES.wait(color) + FIGURES.plaster : FIGURES.desk(color));
      }
      f.el.classList.toggle('office-selected', model.selected === a.key);
      f.el.classList.toggle('office-mourning', !!mourn);
      f.el.classList.toggle('office-lying', pose === 'lie');
      f.el.setAttribute('aria-pressed', String(model.selected === a.key));
      f.ask.hidden = !!mourn || (a.state !== 'dec' && a.state !== 'sick' && !a.pending);
      f.ask.textContent = a.state === 'sick' ? '+' : '?'; f.ask.classList.toggle('is-sick', a.state === 'sick');
      const said = scene.talking.get(a.key);
      f.talk.textContent = said || '…'; f.talk.classList.toggle('is-quip', !!said);
      // Une réplique passe au-dessus des étiquettes voisines le temps de la lire.
      if (said && !mourn && a.state === 'rest' && !scene.moving.has(f.el)) f.el.style.zIndex = 900;
      f.talk.hidden = !!mourn || !(a.state === 'rest' && !players.includes(a.key) && !gamers.includes(a.key) && scene.talking.has(a.key));
      // Bureau vide (compagnon au salon, en salle d'attente ou à l'infirmerie) : lampe et écran éteints.
      for (const n of scene.cam.querySelectorAll(`[data-lamp="${i}"]`)) n.setAttribute('display', a.state === 'work' ? 'inline' : 'none');
      const deskNode = scene.cam.querySelector(`[data-desk="${i}"]`);
      if (deskNode) {
        // Écran allumé seulement si le compagnon est assis à son bureau : sinon éteint, comme la lampe.
        deskNode.querySelector('.office-screen').setAttribute('fill', a.state === 'work' ? '#1d2418' : '#101317');
        for (const c of deskNode.querySelectorAll('.office-code')) { c.setAttribute('fill', '#c1d990'); c.setAttribute('opacity', '.9'); c.style.display = a.state === 'work' ? '' : 'none'; }
      }
    });
    // Le pilote vient aussi, au premier rang, puis retourne à son bureau.
    if (mourning) { go(scene.pilot, '', ...mourners[0]); scene.pilot.classList.add('office-mourning'); }
    else { go(scene.pilot, '', ...(model.meeting?.pilotIn ? headOf(model.meeting) : [13.6, 0.95])); scene.pilot.classList.remove('office-mourning'); }
    // Le Responsable qualité : à sa place dès qu'une réunion travaille ; sinon il en sort parfois pour sa
    // tournée des compagnons.
    if (model.meeting?.talking) { scene.qualitySpot = null; scene.qualityTour = null; }
    go(scene.quality, '', ...(scene.qualitySpot || QUALITY));
    const walks = scene.moving.has(scene.quality), stance = walks ? 'walk' : scene.qualitySpot ? 'stand' : 'sit';
    if (scene.qualityPose !== stance) { scene.qualityPose = stance; scene.quality.querySelector('.office-quality-body').innerHTML = QUALITY_POSES[stance]; }
    const says = model.meeting?.talking ? QUALITY_SAYS[model.meeting.stage] || '' : scene.qualityQuip || '';
    scene.qualityTalk.textContent = says; scene.qualityTalk.hidden = !says || !!mourning;
    if (says && !mourning && !walks) scene.quality.style.zIndex = 900;
    // Le Docteur : contre le lit dès qu'un compagnon s'y couche. Une fois tous deux en place, il l'opère
    // si un vrai soin est en cours (a.care), sinon il l'ausculte ;
    // à son poste si les malades attendent sur les bancs ; sinon il se promène, fait parfois sa tournée des
    // bureaux et blague.
    const busy = model.agents.some(a => a.state === 'sick');
    if (busy) { scene.docSpot = null; scene.docTalk = ''; scene.docTour = null; }
    const treats = !!patient && !mourning;
    go(scene.doctor, '', ...(treats ? OPERATE : scene.docSpot || DOCTOR));
    const there = treats && !scene.walking.has(patient) && !scene.moving.has(scene.doctor), operating = there && caring.includes(patient);
    const docPose = !there ? '' : operating ? 'operate' : 'listen';
    if (scene.docPose !== docPose) {
      scene.docPose = docPose;
      scene.doctor.querySelector('.office-doctor-body').innerHTML = { operate: DOCTOR_OPERATING, listen: DOCTOR_LISTENING }[docPose] || DOCTOR_SVG;
      scene.op.style.display = docPose ? '' : 'none';
      for (const g of scene.op.querySelectorAll('[data-pose]')) g.style.display = g.dataset.pose === docPose ? '' : 'none';
    }
    for (const n of scene.people.querySelectorAll('.office-op-on')) n.setAttribute('display', operating ? 'inline' : 'none');
    scene.doctor.querySelector('.office-doctor-body')?.classList.toggle('office-hop', scene.moving.has(scene.doctor));
    scene.doctorTalk.textContent = scene.docTalk || ''; scene.doctorTalk.hidden = !scene.docTalk;
    if (scene.docTalk && !scene.moving.has(scene.doctor)) scene.doctor.style.zIndex = 900;
    const ball = scene.foos.querySelector('.office-ball');
    if (ball) ball.setAttribute("display", !mourning && players.length === 2 && !players.some(k => scene.walking.has(k)) ? "inline" : "none");
    scene.tv.querySelector('.office-game')?.setAttribute('display', !mourning && gamers.length === 2 && !gamers.some(k => scene.walking.has(k)) ? 'inline' : 'none');
  }

  // Hauteur du soleil (formules NOAA). Faute de position connue, AIOS prend la Belgique.
  const PLACE = { lat: 50.85, lon: 4.35 };
  function sun(date) {
    const start = Date.UTC(date.getUTCFullYear(), 0, 1), day = Math.floor((date - start) / 864e5) + 1;
    const hours = date.getUTCHours() + date.getUTCMinutes() / 60, g = 2 * Math.PI / 365 * (day - 1 + (hours - 12) / 24);
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const ha = ((hours * 60 + eq + 4 * PLACE.lon) / 4 - 180) * Math.PI / 180, lat = PLACE.lat * Math.PI / 180;
    const elevation = 90 - Math.acos(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)) * 180 / Math.PI;
    return { elevation, hourAngle: ha * 180 / Math.PI };
  }
  const mix = (stops, v) => {
    if (v <= stops[0][0]) return stops[0][1];
    for (let k = 1; k < stops.length; k++) if (v <= stops[k][0]) {
      const [a, ca] = stops[k - 1], [b, cb] = stops[k], t = (v - a) / (b - a);
      const c = [1, 3, 5].map(o => Math.round(parseInt(ca.slice(o, o + 2), 16) * (1 - t) + parseInt(cb.slice(o, o + 2), 16) * t));
      return '#' + c.map(n => n.toString(16).padStart(2, '0')).join('');
    }
    return stops[stops.length - 1][1];
  };
  const SKY = [[-18, '#10141c'], [-10, '#1a2032'], [-4, '#33354d'], [0, '#5d5a72'], [6, '#7f8ea4'], [20, '#7f9bb4'], [50, '#86a4bd']];
  const HORIZON = [[-18, '#141a24'], [-10, '#242838'], [-4, '#5a4a56'], [0, '#b0846a'], [6, '#c4a27e'], [14, '#93aabb'], [50, '#9cb5c8']];
  const CITY = [[-8, '#1e2531'], [0, '#3a4150'], [10, '#5c6676']];
  let lastSky = '';

  // Météo simulée : tirée chaque jour selon la saison, à partir de la date seule (la même toute la
  // journée, aucun service en ligne). Hiver : neige, pluie ou gris ; été : surtout du soleil, parfois
  // l'orage ; automne : feuilles au vent.
  const SEASONS = {
    winter: [['snow', 30], ['rain', 30], ['clouds', 25], ['clear', 15]],
    spring: [['clear', 40], ['clouds', 30], ['rain', 30]],
    summer: [['clear', 60], ['clouds', 25], ['storm', 15]],
    autumn: [['leaves', 30], ['rain', 35], ['clouds', 25], ['clear', 10]]
  };
  function weather(date) {
    const m = date.getMonth(), season = m === 11 || m < 2 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
    let h = 2166136261; for (const c of date.toDateString()) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    let roll = (h >>> 0) % 100;
    for (const [kind, w] of SEASONS[season]) { if (roll < w) return kind; roll -= w; }
    return 'clear';
  }
  // Part de gris dans le ciel, selon le temps.
  const OVERCAST = { clear: 0, leaves: 0.2, clouds: 0.45, snow: 0.8, rain: 0.7, storm: 0.85 };
  const GREY = [[-10, '#14171c'], [0, '#4a4f58'], [10, '#7a818b']];
  function weatherMarks(kind, g0, g1, night) {
    const rnd = () => Math.random(), at = (u, h) => p(0.01, g0 + u * (g1 - g0), h);
    let s = '';
    const cloudy = kind !== 'clear' && kind !== 'leaves';
    const cloud = mix([[0, night > 0.5 ? '#2a303a' : '#c5ccd4'], [1, night > 0.5 ? '#1c2129' : '#7d858f']], kind === 'clouds' ? 0 : 1);
    for (let k = 0; k < (cloudy ? 4 : kind === 'leaves' ? 1 : 0); k++) {
      const [x, y] = at(0.15 + k * 0.25, 112 + (k % 2) * 8);
      s += `<g class="office-cloud" style="animation-delay:-${(k * 9 + rnd() * 6).toFixed(1)}s"><ellipse cx="${x}" cy="${y}" rx="26" ry="8" fill="${cloud}" opacity=".85"/><ellipse cx="${x + 10}" cy="${y - 5}" rx="14" ry="7" fill="${cloud}" opacity=".85"/></g>`;
    }
    if (kind === 'snow') {
      s += panelGx(0.012, g0, g1, 50, 55, '#e4e8eb', 'opacity=".75"');
      for (let k = 0; k < 30; k++) { const [x, y] = at(rnd(), 50 + rnd() * 78); s += `<circle cx="${x}" cy="${y}" r="${(1.6 + rnd() * 1.2).toFixed(1)}" fill="#f1f3f5" class="office-snow" style="animation-delay:-${(rnd() * 7).toFixed(1)}s"/>`; }
    }
    if (kind === 'rain' || kind === 'storm') {
      const n = kind === 'storm' ? 34 : 24, c = night > 0.5 ? '#6f7c8d' : '#b8c4d2';
      for (let k = 0; k < n; k++) { const [x, y] = at(rnd(), 50 + rnd() * 78); s += `<path d="M${x} ${y}l-2 8" stroke="${c}" stroke-width="1.2" stroke-linecap="round" opacity=".75" class="office-rain${kind === 'storm' ? ' is-storm' : ''}" style="animation-delay:-${(rnd() * 0.7).toFixed(2)}s"/>`; }
      if (kind === 'storm') s += panelGx(0.013, g0, g1, 50, 128, '#e8ecf2', `class="office-flash" style="animation-delay:-${(rnd() * 9).toFixed(1)}s"`);
    }
    if (kind === 'leaves') {
      for (let k = 0; k < 6; k++) { const [x, y] = at(rnd(), 60 + rnd() * 60); s += `<ellipse cx="${x}" cy="${y}" rx="3" ry="1.6" fill="${['#c98a4b', '#b5643a', '#d9a74a'][k % 3]}" class="office-leaf" style="animation-delay:-${(rnd() * 6).toFixed(1)}s"/>`; }
    }
    return s;
  }
  function sky(now) {
    const { elevation: e, hourAngle } = sun(now), bg = scene.bg;
    const kind = scene.weather || weather(now), grey = OVERCAST[kind];
    const stamp = `${Math.round(e * 2)}:${scene.count}:${kind}`;
    if (stamp === lastSky) return; lastSky = stamp;
    const night = Math.min(1, Math.max(0, (-e - 1) / 9)); // 0 le jour, 1 la nuit noire
    const fill = (sel, color) => bg.querySelectorAll(sel).forEach(n => n.setAttribute('fill', color));
    const dull = c => mix([[0, c], [1, mix(GREY, e)]], grey);
    fill('.office-sky', dull(mix(SKY, e))); fill('.office-horizon', dull(mix(HORIZON, e)));
    // Les gouttes, flocons et feuilles ne sont redessinés que si le temps ou la nuit change.
    const marks = `${kind}:${night > 0.5}`;
    bg.querySelectorAll('.office-weather').forEach(n => { if (n.dataset.kind !== marks) { n.dataset.kind = marks; n.innerHTML = weatherMarks(kind, +n.dataset.g0, +n.dataset.g1, night); } }); fill('.office-moon-shade', mix(SKY, e)); fill('.office-city', mix(CITY, e));
    const show = (sel, v) => scene.cam.querySelectorAll(sel).forEach(n => n.setAttribute('opacity', v.toFixed(2)));
    show('.office-star', Math.min(1, Math.max(0, (-e - 6) / 6)) * 0.8);
    show('.office-citylight', night * 0.85);
    show('.office-veil', night * 0.32);
    // Le baby-foot a son propre calque, hors du voile : on l'assombrit de la même façon.
    for (const layer of [scene.foos, scene.tv, ...scene.props.filter(n => !n.classList.contains('is-bulb'))]) if (layer) layer.style.filter = night > 0.01 ? `brightness(${(1 - night * 0.32).toFixed(2)})` : '';
    show('.office-pool', night * 0.17);
    show('.office-bulb', 0.15 + night * 0.85);
    // Le soleil traverse les fenêtres d'est en ouest et monte avec sa hauteur ; la lune prend la nuit.
    const across = Math.min(1, Math.max(0, (hourAngle + 120) / 240));
    for (const [cls, on, h] of [['.office-sun', e > -2 && grey < 0.6, 58 + Math.min(1, Math.max(0, (e + 2) / 30)) * 64], ['.office-moon', e < -5 && grey < 0.6, 112]]) {
      bg.querySelectorAll(cls).forEach(n => {
        const g0 = +n.dataset.g0, g1 = +n.dataset.g1, u = cls === '.office-sun' ? across : 1 - across;
        const [x, y] = p(0.015, g0 + 0.35 + u * (g1 - g0 - 0.7), h);
        n.setAttribute('transform', `translate(${x} ${y})`); n.setAttribute('opacity', on ? '1' : '0');
      });
    }
  }
  function tick() {
    const now = new Date(), bg = scene.bg;
    if (!bg?.isConnected) return;
    const set = (cls, deg) => bg.querySelector(cls)?.setAttribute('transform', `rotate(${deg.toFixed(1)})`);
    set('.office-hand-h', (now.getHours() % 12) * 30 + now.getMinutes() * 0.5);
    set('.office-hand-m', now.getMinutes() * 6 + now.getSeconds() * 0.1);
    set('.office-hand-s', now.getSeconds() * 6);
    sky(now);
  }

  // Un peu de vie au salon : un compagnon change de place ou bavarde. Rien ne bouge
  // quand le système demande moins d'animations, ni quand la vue n'est pas affichée.
  function ambient() {
    const model = scene.model;
    if (!model || reduced() || !scene.root?.isConnected || !scene.root.offsetParent) return;
    if (scene.ceremony && Date.now() < scene.ceremony.release) return;
    const resting = model.agents.filter(a => a.state === 'rest' && !scene.walking.has(a.key) && !(scene.players || []).includes(a.key) && !(scene.gamers || []).includes(a.key));
    const docFree = !model.agents.some(x => x.state === 'sick') && !scene.moving.has(scene.doctor) && !scene.docTalk;
    // Le Responsable qualité, quand aucune réunion n'est en cours : une phrase de temps en temps, ou une
    // tournée de deux ou trois compagnons, puis il regagne sa place.
    if (!model.meeting?.talking && !scene.qualityQuip && !scene.moving.has(scene.quality)) {
      const speak = (list, ms) => {
        scene.qualityQuip = scene.qualityLast = list.filter(q => q !== scene.qualityLast)[Math.floor(Math.random() * (list.length - 1))];
        scene.timers.push(setTimeout(() => { scene.qualityQuip = ''; draw(scene.model); }, ms));
      };
      if (scene.qualityTour?.length) {
        const stop = scene.qualityTour.shift();
        if (stop === 'quip') speak(QUALITY_ROUNDS, 4200);
        else if (stop === QUALITY) scene.qualitySpot = null;
        else {
          const there = whereIs(model, stop.key), spot = there && besideSpot(there.at, scene.quality);
          if (spot) scene.qualitySpot = spot;
          else if (scene.qualityTour[0] === 'quip') scene.qualityTour.shift();
        }
        draw(model);
        return;
      }
      if (Math.random() < 0.15) {
        if (Math.random() >= 0.35 || !(scene.qualityTour = tourOf(model, QUALITY))) speak(QUALITY_QUIPS, 4800);
        draw(model);
        return;
      }
    }
    if (docFree && scene.docTour?.length) {
      const stop = scene.docTour.shift();
      if (stop === 'quip') {
        scene.docTalk = DOCTOR_ROUNDS.filter(q => q !== scene.docLast)[Math.floor(Math.random() * (DOCTOR_ROUNDS.length - 1))];
        scene.docLast = scene.docTalk;
        scene.timers.push(setTimeout(() => { scene.docTalk = ''; draw(scene.model); }, 4200));
      } else if (Array.isArray(stop)) scene.docSpot = stop;
      else {
        const there = whereIs(model, stop.key);
        if (there) scene.docSpot = there.state === 'work' ? [there.desk[0] + 2.6, there.desk[1] + 1.5] : [there.at[0] + 0.8, there.at[1] + 0.6];
        else if (scene.docTour[0] === 'quip') scene.docTour.shift();
      }
      draw(model);
      return;
    }
    if (docFree && Math.random() < 0.3) {
      if (Math.random() < 0.3 && (scene.docTour = tourOf(model, DOCTOR))) { /* en route */ }
      else if (Math.random() < 0.5) {
        const others = DOCTOR_SPOTS.filter(q => q !== (scene.docSpot || DOCTOR_SPOTS[0]));
        scene.docSpot = others[Math.floor(Math.random() * others.length)];
      } else {
        scene.docTalk = DOCTOR_QUIPS.filter(q => q !== scene.docLast)[Math.floor(Math.random() * (DOCTOR_QUIPS.length - 1))];
        scene.docLast = scene.docTalk;
        scene.timers.push(setTimeout(() => { scene.docTalk = ''; draw(scene.model); }, 4800));
      }
      draw(model);
      return;
    }
    if (!resting.length) return;
    const a = resting[Math.floor(Math.random() * resting.length)];
    if (Math.random() < 0.5) {
      const free = freeSpot(model, a.key).filter(k => k < 18);
      if (!free.length) return;
      scene.spots.set(a.key, free[Math.floor(Math.random() * free.length)]);
    } else {
      // Une réplique écrite par l'agent lui-même (repliques.md), sinon « … ». Toujours en texte simple.
      const quips = (a.quips || []).filter(q => q !== scene.talking.get(a.key));
      const quip = quips.length ? quips[Math.floor(Math.random() * quips.length)] : '';
      scene.talking.set(a.key, quip);
      scene.timers.push(setTimeout(() => { scene.talking.delete(a.key); draw(scene.model); }, quip ? 4800 : 2600));
    }
    draw(model);
  }

  // Chaque adieu ne se joue qu'une fois, même si le Plateau se redessine pendant la cérémonie.
  const FAREWELL_MS = 10000, GATHER_MS = 8000;
  function farewells(model) {
    scene.farewells ||= new Map(); scene.farewellsDone ||= new Set();
    for (const [key, f] of scene.farewells) if (!f.el.isConnected) scene.farewells.delete(key);
    const D = depthFor(rowsFor(scene.count));
    for (const d of model.funerals || []) {
      if (scene.farewells.has(d.key) || scene.farewellsDone.has(d.key)) continue;
      const n = scene.farewells.size, gx = 3.4 + (n % 3) * 2.6, gy = D - 1.9 - Math.floor(n / 3) * 1.3;
      const el = svg(1420, 840, '-330 0 1420 840', 'office-fg office-funeral');
      el.setAttribute('role', 'img'); el.removeAttribute('aria-hidden'); el.setAttribute('aria-label', `Adieu, ${d.name}`);
      el.innerHTML = funeral(d.name, gx, gy, PALETTE[(n + 3) % PALETTE.length]);
      el.style.zIndex = Math.round((gx + gy + 1) * 10);
      scene.people.append(el);
      const timer = setTimeout(() => { el.remove(); scene.farewells.delete(d.key); scene.farewellsDone.add(d.key); }, FAREWELL_MS);
      scene.farewells.set(d.key, { el, timer, gx, gy });
      // Tous les compagnons viennent se recueillir, puis reprennent leur place.
      if (!scene.ceremony || Date.now() >= scene.ceremony.release) {
        scene.ceremony = { gx, gy, release: Date.now() + (reduced() ? 4000 : GATHER_MS) };
        scene.timers.push(setTimeout(() => draw(scene.model), (reduced() ? 4000 : GATHER_MS) + 50));
      }
    }
  }

  function render(container, model) {
    if (!scene.root || !container.contains(scene.root)) build(container);
    scene.model = model;
    if (model.agents.length !== scene.count) {
      scene.count = model.agents.length;
      scene.bg.innerHTML = background(scene.count); lastSky = '';
      for (const n of scene.props) n.remove();
      scene.props = props(scene.count).map(({ svg: inner, z, bulb }) => { const n = svg(1420, 840, '-330 0 1420 840', bulb ? 'office-fg office-prop is-bulb' : 'office-fg office-prop'); n.innerHTML = inner; n.style.zIndex = z; scene.people.append(n); return n; });
      { const L = depthFor(rowsFor(scene.count)) - 11; scene.tv.innerHTML = tvCorner(L); scene.tv.style.zIndex = tvZ(L); }
      // La pièce change de taille : chacun est posé à sa place, sans marcher.
      for (const f of scene.figures.values()) { f.el._at = null; f.el._goal = null; scene.moving.delete(f.el); scene.walking.delete(f.key); }
      // Le Responsable qualité en tournée regagne sa chaise : les bureaux ont bougé.
      scene.qualitySpot = null; scene.qualityTour = null; scene.quality._at = null; scene.quality._goal = null; scene.moving.delete(scene.quality);
      frame();
    }
    farewells(model);
    draw(model);
    const pilot = model.pilot || null, everyone = pilot ? [...model.agents, pilot] : model.agents;
    const counts = { work: 0, rest: 0, dec: 0, sick: 0, meet: 0 };
    for (const a of everyone) counts[a.state]++;
    scene.bg.querySelector('.office-line1').textContent = `${counts.work} au travail · ${counts.rest} au repos`;
    scene.doctor.onclick = () => model.onDoctor?.();
    scene.quality.onclick = () => model.onQuality?.();
    scene.quality.classList.toggle('office-selected', !!model.qualitySelected);
    scene.quality.title = 'Responsable qualité · réunion d’équipe et bonnes pratiques'; scene.quality.setAttribute('aria-label', 'Responsable qualité. Voir la réunion d’équipe et les bonnes pratiques');
    // Le tableau blanc de la salle : les deux premières pratiques en vigueur.
    const bp = (model.meeting?.practices || []).slice(0, 2).map(x => { const t = `${x.id} ${x.text}`; return t.length > 22 ? `${t.slice(0, 21)}…` : t; });
    for (const [k, cls] of ['office-bp1', 'office-bp2'].entries()) for (const n of scene.cam.querySelectorAll(`.${cls}`)) n.textContent = bp[k] || (k ? '' : 'Pas encore de pratique');
    scene.doctor.title = 'Docteur · ouvrir le bilan de santé'; scene.doctor.setAttribute('aria-label', 'Docteur. Ouvrir le bilan de santé');
    scene.bg.querySelector('.office-line2').textContent = `${counts.dec} ${counts.dec > 1 ? 'attendent' : 'attend'} ta décision`;
    scene.bg.querySelector('.office-line3').textContent = `${everyone.length} compagnon${everyone.length > 1 ? 's' : ''}${counts.sick ? ` · ${counts.sick} à l’infirmerie` : counts.meet ? ` · ${counts.meet} en réunion` : ' dans l’instance'}`;
    // Le compagnon désigné pilote (paire.md) s'assoit au bureau du pilote ; sinon c'est toi.
    const who = pilot ? pilot.name : 'Toi';
    scene.pilot.querySelector('.office-tag-pilot').textContent = `${who} · pilote`;
    const pose = pilot?.state === 'dec' ? 'dec' : 'still';
    if (scene.pilotPose !== pose) { scene.pilotPose = pose; scene.pilot.querySelector('.office-body').innerHTML = PILOT + (pose === 'dec' ? FIGURES.arm('#e4e8eb') : ''); }
    scene.pilot.classList.toggle('office-selected', !!pilot && model.selected === pilot.key);
    scene.pilot.onclick = () => pilot ? model.onOpen?.(pilot.key) : model.onPilot?.();
    const badge = scene.pilot.querySelector('.office-badge');
    badge.textContent = String(model.decisions || 0); badge.hidden = !model.decisions;
    const waiting = model.decisions ? `${model.decisions} décision${model.decisions > 1 ? 's' : ''} en attente au total` : 'Aucune décision en attente';
    scene.pilot.title = pilot ? `${pilot.name} · pilote · ${labelOf(pilot)}${pilot.detail ? ` · ${pilot.detail}` : ''}` : `Toi, pilote · ${waiting}`;
    scene.pilot.setAttribute('aria-label', pilot ? `${pilot.name}, pilote, ${labelOf(pilot)}. ${waiting}. Voir ce qu’il attend` : `Toi, pilote. ${waiting}. Les afficher`);
    tick();
    if (!scene.clock) scene.clock = setInterval(tick, 1000);
    if (!scene.amb) scene.amb = setInterval(ambient, 2400);
  }

  // Les mêmes personnages servent aux vues Missions et Coordination (team-view.js).
  window.aiosOffice = Object.freeze({ render, FIGURES, PILOT, PALETTE });
})();
