// Les vues Missions et Coordination, avec les personnages du Plateau (office-view.js). Script classique, chargé avant
// app.js : il en utilise les fonctions au moment de dessiner. Missions : chaque dossier est posé devant celui qui doit
// avancer. Coordination : un organigramme, l'opérateur en haut. Rien n'est écrit ici chez les agents ; une demande
// ouvre le terminal de celui qui doit agir (mission-actions.mjs).
const TEAM_YOU = ':toi', MISSION_STALE = 7, TEAM_WHITE = '#e4e8eb';
const TEAM_STATES = { work: ['Au travail', '#c1d990'], dec: ['Attend ta décision', '#dfbd80'], sick: ['Signalé par le Docteur', '#e07a6f'], rest: ['Au repos', '#97a2ae'] };
const teamUi = { mission: '', plan: '', done: '', opened: new Set(), person: '', compose: null, armed: '', busy: '', notes: new Map(), drafts: new Map(), texts: new Map(), play: false, watch: null, raf: 0 };
const teamEsc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
// Les champs de saisie ne sont pas traduits à la volée (i18n.js) : leur invite l'est ici.
const teamT = s => window.aiosI18n?.t(s) || s;
const teamAgent = path => path && snapshot.agents.find(a => samePath(a.path, path));
const teamRunning = () => window.aiosTerminal?.runningSessions?.() || [];
const teamSession = path => teamRunning().find(s => samePath(s.directory, path));
const teamPlural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
// La couleur d'un compagnon est celle qu'il porte sur le Plateau.
function teamColor(path) {
  const pilot = officePilotPath(), i = snapshot.agents.filter(a => a.path !== pilot).findIndex(a => samePath(a.path, path)), { PALETTE } = window.aiosOffice;
  return i < 0 ? TEAM_WHITE : PALETTE[i % PALETTE.length];
}
function missionAgeDays(stamp) {
  const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(stamp || '');
  return m ? Math.max(0, Math.floor((Date.now() - new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()) / 86400000)) : 0;
}
// Un groupe par pilote : ses exécutants et leurs missions ouvertes, chacune avec celui qui doit avancer (`to`).
function missionBoard() {
  return (snapshot.missions?.groups || []).map(group => {
    const pilot = teamAgent(group.coordinatorPath); if (!pilot) return null;
    const pairs = group.members.map(member => ({ member, agent: teamAgent(member.targetPath) })).filter(p => p.agent && p.agent !== pilot);
    const missions = pairs.flatMap(({ member, agent }) => (member.exchanges || []).map(x => ({
      ...x, pilot, executor: agent, color: teamColor(agent.path), key: [pilot.path, agent.path, x.id || x.file].join('|'), days: missionAgeDays(x.stamp),
      to: x.waitingFor === 'operator' ? TEAM_YOU : x.waitingFor === 'executor' ? agent.path : pilot.path, from: x.authorSide === 'pilot' ? pilot : agent
    })));
    return { group, pilot, pairs, missions };
  }).filter(Boolean);
}
const missionStale = m => m.days >= MISSION_STALE;
const missionHead = m => m.id ? `Mission ${m.id}` : 'Dépôt sans numéro';
const missionReceiver = m => m.to === m.executor.path ? m.executor : m.pilot;
const missionOwner = m => (m.id ? m.openedBy : m.authorSide) === 'executor' ? m.executor : m.pilot;

// ---------- Dessin isométrique, mêmes proportions que le Plateau.
function teamIso(ox, oy) {
  const q = (x, y, h = 0) => [+(ox + (x - y) * 32).toFixed(1), +(oy + (x + y) * 16 - h).toFixed(1)];
  const poly = (points, fill, more = '') => `<polygon points="${points.map(p => p.join()).join(' ')}" fill="${fill}" ${more}/>`;
  const box = (a, b, c, d, h, top, left, right, z = 0) => poly([q(a, d, z), q(c, d, z), q(c, d, h), q(a, d, h)], left) + poly([q(c, b, z), q(c, d, z), q(c, d, h), q(c, b, h)], right) + poly([q(a, b, h), q(c, b, h), q(c, d, h), q(a, d, h)], top);
  return { q, poly, box };
}
const teamShade = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
function teamFigure(color, pose, boss) {
  const { FIGURES, PILOT } = window.aiosOffice;
  if (boss) return (pose === 'work' ? `<g class="office-bob">${PILOT}</g>` : PILOT) + (pose === 'dec' ? FIGURES.arm(TEAM_WHITE) : pose === 'sick' ? FIGURES.plaster : '');
  if (pose === 'dec') return FIGURES.wait(color) + FIGURES.arm(color);
  if (pose === 'sick') return FIGURES.wait(color) + FIGURES.plaster;
  if (pose === 'rest') return FIGURES.rest(color);
  return pose === 'work' ? FIGURES.play(color).replace('office-play', 'office-bob') : FIGURES.wait(color);
}
const teamFolder = (I, x, y, h, c) => I.box(x, y, x + .46, y + .62, h + 5, c, teamShade(c, .6), teamShade(c, .75), h) + I.poly([I.q(x + .08, y + .12, h + 5), I.q(x + .38, y + .12, h + 5), I.q(x + .38, y + .27, h + 5), I.q(x + .08, y + .27, h + 5)], '#fff', 'opacity=".75"');
// Un îlot : le personnage derrière son comptoir, les dossiers posés devant lui. En pointillé, ceux qu'il a déjà remis.
function teamIsland(color, pose, boss, missions, slots, away = 0) {
  const L = slots * .62 + .3, W = (L + 2.3) * 32 + 16, H = 58 + (L + 2.3) * 16 + 16, I = teamIso(2.3 * 32 + 8, 58), [x, y] = I.q(L / 2 - .1, .62);
  let s = I.box(0, 0, L, 2.3, 0, '#1f252c', '#0e1114', '#12161a', -7) + `<ellipse cx="${x}" cy="${y}" rx="17" ry="7" opacity=".4"/><g transform="translate(${x - 30} ${y - 88})">${teamFigure(color, pose, boss)}</g>` + I.box(.15, 1.2, L - .15, 2.1, 27, '#454f5a', '#2a3138', '#343c45');
  [...missions, ...Array(away).fill(null)].slice(0, slots * 6).forEach((m, i) => {
    const fx = .24 + (i % slots) * .62, h = 27 + 6 * Math.floor(i / slots);
    if (!m) { s += I.poly([I.q(fx, 1.33, h), I.q(fx + .46, 1.33, h), I.q(fx + .46, 1.95, h), I.q(fx, 1.95, h)], 'none', 'stroke="#97a2ae" stroke-dasharray="3 3"'); return; }
    const [cx, cy] = I.q(fx + .2, 1.6, h + 17);
    s += `<g class="team-folder${teamUi.mission === m.key ? ' is-open' : ''}" data-mission="${teamEsc(m.key)}"><title>${teamEsc(m.title || missionHead(m))}</title>${teamFolder(I, fx, 1.33, h, m.color)}${missionStale(m) ? `<circle cx="${cx}" cy="${cy}" r="8" fill="#15181d" stroke="#dfbd80" stroke-width="2"/><path d="M${cx} ${cy - 4}v4l3 2" stroke="#dfbd80" stroke-width="2" fill="none"/>` : ''}</g>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" aria-hidden="true">${s}</svg>`;
}
function teamPedestal(color, pose, boss) {
  const I = teamIso(52, 78), [x, y] = I.q(.7, .7, 8);
  return `<svg viewBox="0 0 104 134" width="104" aria-hidden="true">${I.box(0, 0, 1.4, 1.4, 8, '#2a3138', color, teamShade(color, .75), 0)}<ellipse cx="${x}" cy="${y}" rx="16" ry="6" opacity=".4"/><g transform="translate(${x - 30} ${y - 88})">${teamFigure(color, pose, boss)}</g></svg>`;
}
const teamSmall = (color, pose, boss) => `<svg viewBox="8 18 44 80" width="48" aria-hidden="true"><ellipse cx="30" cy="90" rx="16" ry="6" opacity=".4"/>${teamFigure(color, pose, boss)}</svg>`;
// Un personnage cliquable : son nom, son dessin, puis ce qui le concerne.
function teamPerson({ id, name, color, boss, art, count = 0, notes = [], open, scope = '' }) {
  const b = button('', open, `team-who${teamUi.person === id ? ' is-selected' : ''}`);
  b.type = 'button'; b.dataset.person = scope + id; b.dataset.focus = `person:${scope}${id}`; b.style.setProperty('--c', color); b.setAttribute('aria-pressed', String(teamUi.person === id));
  const holder = el('span', undefined, 'team-art'); holder.innerHTML = art;
  b.append(el('span', name, `team-tag${boss ? ' is-boss' : ''}`), holder);
  if (count) { const n = el('span', String(count), 'team-count'); b.append(n); }
  b.append(...notes); return b;
}

// ---------- Le cadre commun : la scène à gauche, le volet à droite, le focus gardé d'un dessin à l'autre.
function teamFrame(id) {
  const panel = $('planned'), focus = panel.contains(document.activeElement) ? document.activeElement : null, kept = focus?.dataset.focus, caret = focus && 'selectionStart' in focus ? [focus.selectionStart, focus.selectionEnd] : null;
  const same = panel.dataset.team === id, scroll = same ? panel.querySelector('.team-side')?.scrollTop || 0 : 0, shown = same ? panel.dataset.shown : '';
  panel.hidden = false; panel.dataset.team = id; panel.replaceChildren();
  const layout = el('div', undefined, 'office-layout'), left = el('div', undefined, 'team-left'), stage = el('div', undefined, 'team-stage'), side = el('aside', undefined, 'office-side team-side');
  const links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); links.setAttribute('class', `team-links is-${id}`); links.setAttribute('aria-hidden', 'true');
  stage.append(links); left.append(stage); layout.append(left, side); panel.append(layout);
  const finish = redraw => {
    // Même contenu qu'avant : le volet garde sa position de lecture.
    const now = `${teamUi.mission}|${teamUi.plan}|${teamUi.done}|${teamUi.person}|${!!teamUi.compose}`; panel.dataset.shown = now; if (shown === now) side.scrollTop = scroll;
    if (kept) { const again = [...panel.querySelectorAll('[data-focus]')].find(n => n.dataset.focus === kept); again?.focus({ preventScroll: true }); if (again && caret && 'selectionStart' in again) try { again.setSelectionRange(...caret); } catch { /* une liste n'a pas de curseur */ } }
    teamUi.watch?.disconnect(); let width = stage.clientWidth;
    teamUi.watch = new ResizeObserver(() => { if (stage.clientWidth !== width) { width = stage.clientWidth; redraw(false); } }); teamUi.watch.observe(stage); redraw(teamUi.play); teamUi.play = false;
  };
  return { panel, left, stage, side, links, finish };
}
const teamBox = (stage, node) => { const s = stage.getBoundingClientRect(), r = node.getBoundingClientRect(); return { l: r.left - s.left - 1, r: r.right - s.left - 1, t: r.top - s.top - 1, b: r.bottom - s.top - 1, x: (r.left + r.right) / 2 - s.left - 1 }; };
const teamAction = (label, action, cls = '', focus = label) => { const b = button(label, action, `team-act ${cls}`); b.type = 'button'; b.dataset.focus = `act:${focus}`; return b; };
const teamKey = items => { const key = el('div', undefined, 'team-key'); for (const [text, color] of items) { const s = el('span'); if (color) { const dot = el('i'); dot.style.background = color; s.append(dot); } s.append(el('span', text)); key.append(s); } return key; };
// Ce qui est terminé ou attend l'opérateur, et qu'il n'a pas encore ouvert : la pastille du menu (mission-news.mjs).
const isNews = x => !!x.unread && !teamUi.opened.has(x.newsKey);
function newsItems() { return (snapshot?.missions?.groups || []).flatMap(g => [...(g.plans || []), ...g.members.flatMap(m => [...(m.done || []), ...(m.exchanges || [])])]).filter(isNews); }
const missionNews = () => newsItems().length;
function openNews(patch) {
  const board = missionBoard(), item = patch.mission ? board.flatMap(g => g.missions).find(m => m.key === patch.mission) : patch.plan ? finishedPlans(board).find(p => planKeyOf(p) === patch.plan) : patch.done ? finishedMissions(board).find(d => d.key === patch.done) : null;
  if (!item || !isNews(item)) return;
  teamUi.opened.add(item.newsKey); window.aios?.openedMission?.(item.newsKey)?.catch?.(() => {});
}
function teamSelect(patch) { openNews(patch); Object.assign(teamUi, { mission: '', plan: '', done: '', person: '', compose: null, armed: '' }, patch); render(); }
function teamNote(key) {
  const note = teamUi.notes.get(key); if (!note) return null;
  const p = el('p', note.text, note.error ? 'warning' : 'team-said'); p.setAttribute('role', note.error ? 'alert' : 'status'); return p;
}

// ---------- Missions
async function askMission(agent, request, key, said) {
  if (teamUi.busy) return false;
  teamUi.busy = key; teamUi.armed = ''; teamUi.notes.delete(key); render();
  try {
    const result = await window.aios.askMission(agent.path, request); if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session); teamUi.notes.set(key, { error: false, text: result.pasted ? `Demande écrite dans le terminal déjà ouvert de ${agent.name}. Appuie sur Entrée dans ce terminal pour l’envoyer.` : said }); return true;
  } catch (e) { teamUi.notes.set(key, { error: true, text: e.message }); return false; }
  finally { teamUi.busy = ''; render(); }
}
// Le bouton d'une demande, ou la raison pour laquelle elle ne peut pas partir maintenant.
function missionAsk(agent, label, act, cls, focus) {
  const b = teamAction(teamUi.busy ? 'Ouverture du terminal…' : label, act, cls, focus); b.disabled = !!teamUi.busy || !window.aios?.askMission || !activeTool(agent);
  return !window.aios?.askMission ? [b, el('p', 'Disponible dans l’application de bureau et dans l’app Claude.', 'muted')] : !activeTool(agent) ? [b, el('p', toolMissing(agent), 'muted')] : teamSession(agent.path) ? [b, el('p', `Le terminal de ${agent.name} est déjà ouvert : la demande y sera écrite, et tu l’enverras avec Entrée.`, 'muted')] : [b];
}
const missionRequest = (m, action, more = {}) => ({ action, pilot: m.pilot.path, executor: m.executor.path, file: m.file, ...more });
const missionText = m => window.aios.readMission({ pilot: m.pilot.path, executor: m.executor.path, side: m.authorSide, file: m.file });
async function showMissionText(key, title, request) {
  const result = await request.catch(e => ({ ok: false, error: e.message }));
  if (!result.ok) { teamUi.notes.set(key, { error: true, text: result.error }); render(); return; }
  sourceRecommendation.replaceChildren(); $('sourceTitle').textContent = title; $('sourcePath').textContent = result.path; $('sourceText').textContent = result.text;
  $('source').showModal(); $('sourceText').scrollTop = 0;
}
const readMissionFile = m => showMissionText(m.key, `${m.from.name} · ${m.file}`, missionText(m));
// Un plan terminé : où lire le livrable, ou de quoi le demander au pilote.
const planKeyOf = p => `plan|${p.pilot.path}|${p.title}`;
const finishedPlans = board => board.flatMap(g => (g.group.plans || []).map(p => ({ ...p, pilot: g.pilot })));
function planRow(p) {
  const b = button('', () => teamSelect({ plan: planKeyOf(p) }), 'team-row'), dot = el('i'), text = el('span'); b.type = 'button'; b.dataset.focus = `row:${planKeyOf(p)}`; dot.style.background = '#c1d990';
  text.append(el('span', p.title), el('small', p.deliverable ? 'Livrable prêt à lire' : p.review ? reviewSays(p.review, p.pilot) : 'Livrable pas encore réuni', p.deliverable ? 'team-ready' : p.review ? 'muted' : 'warning')); b.append(dot, text); if (isNews(p)) b.append(newsMark()); return b;
}
const newsMark = () => el('small', 'Nouveau', 'team-new');
// Où en est la relecture du Responsable qualité (plan-review.mjs), en une phrase.
const reviewSays = (r, pilot) => r.state === 'review' ? 'Le Responsable qualité relit.' : r.pasted ? `L’avis est écrit dans le terminal de ${pilot.name} : appuie sur Entrée pour l’envoyer.` : r.state === 'stopped' ? `Relecture faite, mais ${pilot.name} n’a pas encore repris l’avis.` : `Relecture faite : ${pilot.name} reprend l’avis.`;
function opinionBox(side, text) { if (!text) return; const p = el('p', text, 'team-opinion'); p.dataset.noI18n = ''; side.append(el('h3', 'Avis du Responsable qualité'), p); }
// Les missions simples closes : ce que l'exécutant a rendu, et la revue qui l'accepte.
const finishedMissions = board => board.flatMap(g => g.pairs.flatMap(({ member, agent }) => (member.done || []).map(d => ({ ...d, pilot: g.pilot, executor: agent, color: teamColor(agent.path), key: ['clos', g.pilot.path, agent.path, d.id, d.stamp].join('|') })))).sort((a, b) => b.stamp.localeCompare(a.stamp));
function doneRow(d) {
  const b = button('', () => teamSelect({ done: d.key }), 'team-row'), dot = el('i'), text = el('span'); b.type = 'button'; b.dataset.focus = `row:${d.key}`; dot.style.background = d.color;
  text.append(el('span', d.title || `Mission ${d.id}`), el('small', `${d.executor.name} · ${d.id}`, 'muted')); b.append(dot, text); if (isNews(d)) b.append(newsMark()); return b;
}
function doneDetail(side, d) {
  const read = who => window.aios.readMission({ pilot: d.pilot.path, executor: d.executor.path, side: who, done: d.id, stamp: d.stamp });
  side.append(el('h2', d.title || `Mission ${d.id}`), el('p', `Mission ${d.id}, entre ${d.pilot.name} et ${d.executor.name}`, 'muted')); const note = teamNote(d.key); if (note) side.append(note);
  side.append(el('p', `Terminée : ${d.pilot.name} a accepté le résultat.`)); const facts = el('dl'); facts.append(el('dt', 'Le'), el('dd', d.atLabel)); side.append(facts);
  if (window.aios?.readMission) {
    if (d.result) side.append(teamAction(`Lire la réponse de ${d.executor.name}`, () => showMissionText(d.key, `${d.executor.name} · ${d.result}`, read('executor')), 'is-main', 'main'));
    side.append(teamAction(`Lire la revue de ${d.pilot.name}`, () => showMissionText(d.key, `${d.pilot.name} · ${d.file}`, read('pilot')), d.result ? '' : 'is-main', 'read'));
  }
  side.append(teamAction('Voir toutes les missions', () => teamSelect({}), 'is-back', 'back'));
}
function planDetail(side, p) {
  const id = planKeyOf(p); side.append(el('h2', p.title), el('p', `Plan terminé, suivi par ${p.pilot.name}`, 'muted'));
  const note = teamNote(id); if (note) side.append(note);
  if (p.deliverable) {
    side.append(el('p', `${p.pilot.name} a réuni toutes les étapes en un seul livrable :`)); const where = el('p', p.deliverable, 'team-where'); where.dataset.noI18n = ''; side.append(where);
    if (window.aios?.readMission && /\.(md|txt)$/i.test(p.deliverable) && !/^[a-z][a-z0-9+.-]+:\/\//i.test(p.deliverable)) side.append(teamAction('Lire le livrable', () => showMissionText(id, `${p.pilot.name} · ${p.deliverable}`, window.aios.readMission({ pilot: p.pilot.path, plan: p.title })), 'is-main', 'main'));
    else side.append(el('p', `Ce fichier s’ouvre dans son application, depuis le dossier de ${p.pilot.name}.`, 'muted'));
    opinionBox(side, p.opinion);
  } else if (p.review && p.review.state !== 'stopped') side.append(el('p', reviewSays(p.review, p.pilot)));
  else side.append(el('p', `Toutes les étapes sont acceptées, mais ${p.pilot.name} n’a pas indiqué de livrable final.`), ...missionAsk(p.pilot, `Demander le livrable à ${p.pilot.name}`, () => askMission(p.pilot, { action: 'gather', pilot: p.pilot.path, plan: p.title }, id, `Demande envoyée dans le terminal de ${p.pilot.name}. Le livrable apparaît ici dès qu’il l’a rangé.`), 'is-main', 'main'));
  const facts = el('dl'); facts.append(el('dt', 'Le'), el('dd', p.atLabel)); side.append(facts);
  if (p.steps.length) { const list = el('ol', undefined, 'team-plan'); for (const s of p.steps) { const li = el('li', undefined, 'is-done'); li.append(el('span', s)); list.append(li); } side.append(el('h3', 'Étapes acceptées'), list); }
  side.append(teamAction('Voir toutes les missions', () => teamSelect({}), 'is-back', 'back'));
}
function missionRow(m) {
  const b = button('', () => { teamUi.play = true; teamSelect({ mission: m.key }); }, 'team-row'); b.type = 'button'; b.dataset.focus = `row:${m.key}`;
  const dot = el('i'); dot.style.background = m.color; const text = el('span'); text.append(el('span', m.title || missionHead(m)), el('small', `${m.executor.name} · ${m.id || 'sans numéro'}`, 'muted'));
  if (m.plan) text.append(el('small', `Étape ${m.plan.step} sur ${m.plan.total} · ${m.plan.title}`, 'muted'));
  if (m.review) text.append(el('small', reviewSays(m.review, m.pilot), 'muted'));
  if (missionStale(m)) text.append(el('small', `Sans nouvelle depuis ${m.days} jours`, 'warning'));
  b.append(dot, text); if (isNews(m)) b.append(newsMark()); return b;
}
function missionList(side, title, missions, empty = '') { if (!missions.length && !empty) return; side.append(el('h3', title), ...(missions.length ? missions.map(missionRow) : [el('p', empty, 'muted')])); }
function missionDetail(side, m) {
  const to = missionReceiver(m), owner = missionOwner(m), you = m.to === TEAM_YOU;
  side.append(el('h2', m.title || missionHead(m)), el('p', `${missionHead(m)}, entre ${m.pilot.name} et ${m.executor.name}`, 'muted'));
  const ball = el('div', undefined, 'team-ball'); if (m.review?.state !== 'review') ball.append(el('p', you ? `C’est à toi de répondre : ${m.from.name} ne peut pas trancher à ta place.` : m.waitingFor ? `C’est à ${to.name} d’avancer.` : m.waitingNote)); if (m.review) ball.append(el('p', reviewSays(m.review, m.pilot))); if (m.review?.asks) ball.append(el('p', 'Le Responsable qualité attend sans doute une réponse de ta part dans son terminal.')); if (m.relay === 'due' || m.relay === 'again') ball.append(el('p', 'AIOS le réveille dès qu’il est au repos.')); if (m.relay === 'stopped') ball.append(el('p', 'AIOS s’est arrêté : cet échange n’avance plus.')); if (missionStale(m)) ball.append(el('p', `Rien n’a bougé depuis ${m.days} jours.`)); side.append(ball);
  const note = teamNote(m.key); if (note) side.append(note);
  if (m.plan) {
    side.append(el('h3', `Étape ${m.plan.step} sur ${m.plan.total} · ${m.plan.title}`)); const list = el('ol', undefined, 'team-plan');
    m.plan.steps.forEach((s, i) => { const li = el('li', undefined, i + 1 < m.plan.step ? 'is-done' : i + 1 === m.plan.step ? 'is-now' : ''); li.append(el('span', s)); li.title = i + 1 < m.plan.step ? 'Étape acceptée' : i + 1 === m.plan.step ? 'Étape en cours' : 'Étape à venir'; list.append(li); }); if (m.plan.steps.length) { const end = el('li', undefined, 'is-end'); end.append(el('span', `Puis ${m.pilot.name} réunit tout en un seul livrable`)); list.append(end); side.append(list); }
  }
  opinionBox(side, m.opinion);
  if (you && window.aios?.readMission) {
    const id = `${m.key}|${m.file}`, text = teamUi.texts.get(id), pre = el('pre', text ?? 'Lecture de sa question…', 'team-question'); if (text !== undefined) pre.dataset.noI18n = ''; pre.tabIndex = 0; side.append(pre);
    if (text === undefined) missionText(m).then(r => r.ok ? r.text : r.error, e => e.message).then(t => { teamUi.texts.set(id, t); if (view === 'missions' && teamUi.mission === m.key) render(); });
    const area = el('textarea'); area.rows = 4; area.maxLength = 2000; area.value = teamUi.drafts.get(m.key) || ''; area.placeholder = teamT('Ta décision, avec tes mots'); area.setAttribute('aria-label', teamT('Ta réponse')); area.dataset.focus = 'answer'; area.oninput = () => teamUi.drafts.set(m.key, area.value);
    side.append(area, ...dictationHint(), ...missionAsk(owner, `Répondre à ${owner.name}`, async () => { if (await askMission(owner, missionRequest(m, 'answer', { text: area.value }), m.key, `Réponse envoyée dans le terminal de ${owner.name}. La mission reprend quand il l’a déposée.`)) { teamUi.drafts.delete(m.key); render(); } }, 'is-main', 'main'));
  } else {
    const facts = el('dl'); facts.append(el('dt', 'Dernier dépôt'), el('dd', `${m.kindLabel} · ${m.from.name}`), el('dt', 'Le'), el('dd', m.atLabel)); side.append(facts);
    if (!you && !(m.review && m.review.state !== 'stopped')) side.append(...missionAsk(to, `Relancer ${to.name}`, () => askMission(to, missionRequest(m, 'push'), m.key, `Demande envoyée dans le terminal de ${to.name}.`), 'is-main', 'main'));
  }
  // Un plan ouvert avant la relecture et le livrable unique : le pilote reçoit la règle en une fois.
  if (m.plan && !m.plan.reviewed && !m.review) side.append(...missionAsk(m.pilot, `Transmettre la relecture finale à ${m.pilot.name}`, () => askMission(m.pilot, missionRequest(m, 'brief'), m.key, `Règle envoyée à ${m.pilot.name} : relecture par le Responsable qualité, puis un seul livrable.`), '', 'brief'), el('p', 'Ce plan a été ouvert avant cette règle. Une fois suffit.', 'muted'));
  // Arrêter : deux clics, puis celui qui conduit la mission dépose l'abandon.
  const armed = teamUi.armed === m.key;
  const stop = teamAction(armed ? 'Confirmer : arrêter la mission' : 'Arrêter la mission', () => { if (!armed) { teamUi.armed = m.key; render(); return; } askMission(owner, missionRequest(m, 'stop'), m.key, `Demande envoyée dans le terminal de ${owner.name}. La mission disparaît d’ici dès qu’il a noté l’arrêt.`); }, armed ? 'danger' : '', 'stop');
  stop.disabled = !!teamUi.busy || !window.aios?.askMission || !activeTool(owner); side.append(stop); if (armed) side.append(el('p', `${owner.name} notera ta décision et rangera les fichiers. Rien n’est effacé.`, 'muted'));
  if (window.aios?.readMission) side.append(teamAction('Lire le dernier fichier', () => readMissionFile(m), '', 'read'));
  side.append(teamAction('Voir toutes les missions', () => teamSelect({}), 'is-back', 'back'));
}
// Une nouvelle mission : l'opérateur choisit l'agent, et la demande part au responsable de son département, qui la suit.
// `missing` : la paire n'est pas déclarée des deux côtés, la ligne est alors dictée à chacun.
function missionTargets() {
  return snapshot.agents.filter(a => !a.leadsMissions).map(agent => {
    const lead = teamAgent(agent.missionLead), member = lead && (snapshot.missions?.groups || []).find(g => samePath(g.coordinatorPath, lead.path))?.members.find(m => samePath(m.targetPath, agent.path));
    const says = path => !!member?.evidence?.some(e => samePath(e.ownerPath, path));
    return { id: agent.path, agent, lead, missing: !!lead && !(says(lead.path) && says(agent.path)), mute: !!lead && !says(agent.path) };
  }).sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'fr'));
}
async function sendMission({ agent, lead, mute }, text) {
  const request = { pilot: lead.path, executor: agent.path };
  if (!await askMission(lead, { ...request, action: 'open', text }, 'nouvelle', `Demande envoyée dans le terminal de ${lead.name}. La mission apparaît ici dès qu’elle est ouverte. Si elle est grande, ${lead.name} te montre d’abord son plan.`)) return;
  const sent = teamUi.notes.get('nouvelle'); teamUi.compose = null;
  if (mute && await askMission(agent, { ...request, action: 'pair' }, 'nouvelle', sent.text)) { const also = teamUi.notes.get('nouvelle'); if (also.text !== sent.text) also.text = `${sent.text} ${also.text}`; }
  else if (mute) teamUi.notes.set('nouvelle', { error: true, text: `Demande envoyée à ${lead.name}, mais pas à ${agent.name} : ${teamUi.notes.get('nouvelle').text}` });
  render();
}
function missionCompose(side) {
  const c = teamUi.compose, targets = missionTargets(), chosen = targets.find(t => t.id === c.target);
  side.append(el('h2', 'Nouvelle mission'));
  const label = el('label', 'Pour qui ?', 'team-label'), select = el('select'); select.dataset.focus = 'compose-who'; select.append(new Option('Choisis un compagnon', ''));
  for (const t of targets) select.append(new Option(t.agent.name, t.id));
  select.value = chosen ? chosen.id : ''; select.onchange = () => { c.target = select.value; render(); }; label.append(select);
  const what = el('label', 'Que doit-il faire ?', 'team-label'), area = el('textarea'); area.rows = 6; area.maxLength = 2000; area.value = c.text; area.placeholder = teamT('Avec tes mots : le résultat que tu attends, et pour quand'); area.dataset.focus = 'compose-what'; area.oninput = () => { c.text = area.value; }; what.append(area);
  side.append(label, what, ...dictationHint());
  if (chosen?.lead) {
    const { agent, lead, missing, mute } = chosen;
    side.append(el('p', `${lead.name} ouvre la mission, la suit et la clôt. Si ta demande est grande, il te propose d’abord un plan en étapes, que tu approuves une fois.`, 'muted'));
    if (missing) side.append(el('p', mute ? `${lead.name} et ${agent.name} ne sont pas encore en paire : AIOS ouvre aussi le terminal de ${agent.name} pour que chacun l’inscrive dans paire.md.` : `${lead.name} inscrit aussi ${agent.name} dans son paire.md.`, 'muted'));
    side.append(...missionAsk(lead, `Envoyer à ${lead.name}`, () => sendMission(chosen, c.text), 'is-main', 'main'));
  } else if (chosen) side.append(el('p', `Aucun responsable ne suit ${chosen.agent.name}. Ajoute-le d’abord à l’équipe d’un pilote (equipe.md), pour que la mission soit suivie.`, 'warning'));
  const note = teamNote('nouvelle'); if (note) side.append(note);
  side.append(teamAction('Annuler', () => teamSelect({}), 'is-back', 'back'));
}
const dictationHint = () => { const text = window.aiosVoice?.hint(); return text ? [el('p', text, 'muted team-dictate')] : []; };
const composeFor = path => { teamUi.notes.delete('nouvelle'); teamSelect({ compose: { target: path, text: '' } }); if (path) document.querySelector('[data-focus="compose-what"]')?.focus(); };
function missionOverview(side, board) {
  const all = board.flatMap(g => g.missions);
  side.append(el('h2', all.length ? `${all.length} mission${all.length > 1 ? 's' : ''} ouverte${all.length > 1 ? 's' : ''}` : 'Aucune mission ouverte'), el('p', 'Une mission acceptée passe dans « Missions terminées » toute seule.', 'muted'));
  const sent = teamNote('nouvelle'); if (sent) side.append(sent);
  side.append(teamAction('Nouvelle mission', () => composeFor(''), 'is-main', 'new'));
  const plans = finishedPlans(board); if (plans.length) side.append(el('h3', 'Plans terminés'), ...plans.map(planRow));
  for (const g of board) {
    const old = g.missions.filter(missionStale), key = `tri|${g.pilot.path}`; if (!old.length) continue;
    const ball = el('div', undefined, 'team-ball'), note = teamNote(key); ball.append(el('p', old.length > 1 ? `${old.length} missions de ${g.pilot.name} n’avancent plus depuis plus d’une semaine.` : `Une mission de ${g.pilot.name} n’avance plus depuis plus d’une semaine.`)); if (note) ball.append(note);
    ball.append(...missionAsk(g.pilot, `Demander à ${g.pilot.name} de faire le tri`, () => askMission(g.pilot, { action: 'sort', pilot: g.pilot.path }, key, `Demande envoyée dans le terminal de ${g.pilot.name}. Il te propose ce qu’il faut arrêter.`), '', key)); side.append(ball);
  }
  missionList(side, 'Chez toi', all.filter(m => m.to === TEAM_YOU));
  const done = finishedMissions(board); if (done.some(isNews)) side.append(el('h3', 'Missions terminées'), ...done.filter(isNews).map(doneRow));
  for (const g of board) { missionList(side, `Chez ${g.pilot.name}`, g.missions.filter(m => m.to === g.pilot.path)); missionList(side, board.length > 1 ? `Chez les compagnons de ${g.pilot.name}` : 'Chez les compagnons', g.missions.filter(m => m.to === m.executor.path)); }
  const read = done.filter(d => !isNews(d)).slice(0, 10); if (read.length) side.append(el('h3', done.length > read.length ? 'Terminées et déjà ouvertes' : 'Missions terminées'), ...read.map(doneRow));
}
function renderMissions() {
  const board = missionBoard(), all = board.flatMap(g => g.missions), { left, stage, side, links, finish } = teamFrame('missions');
  if (teamUi.mission && !all.some(m => m.key === teamUi.mission)) teamUi.mission = '';
  if (teamUi.person && !teamAgent(teamUi.person)) teamUi.person = '';
  const plan = finishedPlans(board).find(p => planKeyOf(p) === teamUi.plan); if (!plan) teamUi.plan = '';
  const done = finishedMissions(board).find(d => d.key === teamUi.done); if (!done) teamUi.done = '';
  const open = all.find(m => m.key === teamUi.mission), running = teamRunning(), state = a => officeState(a, running).state;
  const pick = path => () => teamSelect({ person: teamUi.person === path ? '' : path });
  board.forEach((g, i) => {
    const { pilot, missions } = g, mine = path => missions.filter(m => m.to === path), desk = mine(pilot.path), yours = mine(TEAM_YOU), agents = [...new Set(g.pairs.map(p => p.agent))], scope = `${i}:`;
    const busy = agents.filter(a => missions.some(m => m.executor === a && m.to !== TEAM_YOU)).sort((a, b) => mine(b.path).length - mine(a.path).length), idle = agents.filter(a => !busy.includes(a));
    const row = el('div', undefined, 'team-missions'), first = el('section', undefined, 'team-zone is-boss'), second = el('section', undefined, 'team-zone');
    first.append(el('h2', `${pilot.name} doit répondre`), el('p', desk.length ? `${teamPlural(desk.length, 'dossier')} sur son bureau` : 'Rien ne l’attend'), teamPerson({ id: pilot.path, scope, name: pilot.name, color: TEAM_WHITE, boss: true, art: teamIsland(TEAM_WHITE, state(pilot) === 'work' ? 'work' : 'still', true, desk, 5), count: desk.length, open: pick(pilot.path) }));
    if (yours.length) { const you = el('div', undefined, 'team-you'); you.append(el('h2', 'Tu dois répondre'), el('p', `${teamPlural(yours.length, 'question')} que l’équipe ne peut pas trancher`), teamPerson({ id: TEAM_YOU, scope, name: 'Toi', color: '#c1d990', boss: true, art: teamIsland('#c1d990', 'still', true, yours, 3), count: yours.length, open: () => { teamUi.play = true; teamSelect({ mission: yours[0].key }); } })); first.append(you); }
    second.append(el('h2', 'Les compagnons doivent avancer'), el('p', busy.length ? `${teamPlural(missions.filter(m => m.to === m.executor.path).length, 'dossier')} chez eux.${missions.some(m => m.to === pilot.path && busy.includes(m.executor)) ? ` En pointillé, un dossier déjà remis à ${pilot.name}.` : ''}` : 'Aucun dossier chez eux.'));
    const grid = el('div', undefined, 'team-islands');
    for (const a of busy) {
      const list = mine(a.path), away = missions.filter(m => m.executor === a && m.to === pilot.path).length, color = teamColor(a.path), note = el('small', list.length ? list[0].title || missionHead(list[0]) : `Attend la réponse de ${pilot.name}`), notes = [note];
      if (list.length > 1) notes.push(el('small', `et ${list.length - 1} autre${list.length > 2 ? 's' : ''}`));
      grid.append(teamPerson({ id: a.path, scope, name: a.name, color, art: teamIsland(color, state(a) === 'work' ? 'work' : list.length ? 'still' : 'rest', false, list, 3, away), count: list.length, notes, open: pick(a.path) }));
    }
    if (busy.length) second.append(grid);
    if (idle.length) { const rest = el('div', undefined, 'team-idle'), line = el('div', undefined, 'team-islands'); for (const a of idle) line.append(teamPerson({ id: a.path, scope, name: a.name, color: teamColor(a.path), art: teamSmall(teamColor(a.path), state(a) === 'work' ? 'work' : 'rest'), open: pick(a.path) })); rest.append(el('h2', 'Sans dossier à traiter'), line); second.append(rest); }
    row.append(first, second); stage.append(row);
  });
  if (!board.length) stage.append(el('p', 'Aucun pilote reconnu. Un pilote se déclare dans paire.md, avec les compagnons qu’il suit.', 'team-empty'));
  stage.addEventListener('click', e => { const f = e.target.closest?.('[data-mission]'); if (!f) return; e.stopPropagation(); teamUi.play = true; teamSelect({ mission: f.dataset.mission }); }, true);
  left.append(teamKey([['La couleur d’un dossier est celle du compagnon concerné.'], ['Un personnage qui bouge travaille en ce moment.'], ['Une petite horloge : rien n’a bougé depuis plus d’une semaine.']]));
  teamChecks(left, 'paire.md', snapshot.missions);
  if (teamUi.compose) missionCompose(side);
  else if (open) missionDetail(side, open);
  else if (plan) planDetail(side, plan);
  else if (done) doneDetail(side, done);
  else if (teamUi.person) {
    const a = teamAgent(teamUi.person), own = all.filter(m => m.to === a.path), others = all.filter(m => m.to !== a.path && (m.executor === a || m.pilot === a));
    side.append(el('h2', a.name)); if (!a.leadsMissions) side.append(teamAction(`Confier une mission à ${a.name}`, () => composeFor(a.path), 'is-main', 'new'));
    missionList(side, 'À lui d’avancer', own, 'Aucun dossier ne l’attend.'); missionList(side, 'En attente d’un autre', others);
    side.append(teamAction('Ouvrir la fiche', () => go('desktop', a.path), '', 'sheet'), teamAction('Voir toutes les missions', () => teamSelect({}), 'is-back', 'back'));
  } else missionOverview(side, board);
  finish(play => missionTrip(stage, links, open, board.findIndex(g => g.missions.includes(open)), play));
}
// Le dossier choisi refait le trajet : de celui qui l'a déposé à celui qui doit avancer.
function missionTrip(stage, links, m, index, play) {
  cancelAnimationFrame(teamUi.raf); links.innerHTML = ''; if (!m || !m.waitingFor) return;
  const spot = path => { const n = [...stage.querySelectorAll('[data-person]')].find(p => p.dataset.person === `${index}:${path}`)?.querySelector('svg'); return n && teamBox(stage, n); };
  const a = spot(m.from.path), b = spot(m.to); if (!a || !b || a === b || m.from.path === m.to) return;
  const y0 = a.t + 48, y1 = b.t + 48, dx = b.x > a.x ? 34 : -34, x0 = a.x + dx, x1 = b.x - dx, c = (x0 + x1) / 2, top = Math.min(y0, y1) - 60;
  links.innerHTML = `<path d="M${x0} ${y0}Q${c} ${top} ${x1} ${y1}" fill="none" stroke="${m.color}" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/><g>${teamFolder(teamIso(0, 0), -.2, -.3, 0, m.color)}</g>`;
  const g = links.lastChild, at = u => g.setAttribute('transform', `translate(${(1 - u) ** 2 * x0 + 2 * u * (1 - u) * c + u * u * x1} ${(1 - u) ** 2 * y0 + 2 * u * (1 - u) * top + u * u * y1})`);
  if (!play || matchMedia('(prefers-reduced-motion:reduce)').matches) { at(1); return; }
  const start = performance.now(), step = t => { const u = Math.max(0, Math.min(1, (t - start) / 1100)); at(u * u * (3 - 2 * u)); if (u < 1) teamUi.raf = requestAnimationFrame(step); }; at(0); teamUi.raf = requestAnimationFrame(step);
}
// Ce que les fichiers disent mal, replié sous la scène : déclarations à vérifier et sources.
const TEAM_LABELS = { unresolved: 'Dossier non identifié dans le périmètre', ambiguous: 'Association ambiguë · à vérifier', self: 'Auto-relation déclarée · à vérifier', 'coordinator-member': 'Membre également coordinateur · à vérifier', 'one-sided': 'Relation déclarée d’un seul côté · à vérifier', conflict: 'Rôles contradictoires entre les deux fichiers · à vérifier' };
function teamChecks(left, file, graph) {
  const rows = [], groups = graph?.groups || [];
  for (const g of groups) for (const m of g.members) {
    const owner = teamAgent(g.coordinatorPath); if (!owner) continue;
    if (TEAM_LABELS[m.status]) rows.push([`${owner.name} · ${m.name} · ${TEAM_LABELS[m.status]}`, () => source(owner, file)]);
    if (m.exchangeNote) rows.push([`${owner.name} · ${m.name} · ${m.exchangeNote}`, () => source(owner, file)]);
  }
  for (const u of graph?.unresolved || []) { const owner = teamAgent(u.ownerPath); if (owner) rows.push([`${owner.name} · ${u.role} avec ${u.name} · ${u.reason}`, () => source(owner, file, u.line)]); }
  if (rows.length) { const d = el('details', undefined, 'team-checks'); d.open = !!teamUi[`open:${file}`]; d.ontoggle = () => { teamUi[`open:${file}`] = d.open; }; d.append(el('summary', `Déclarations à vérifier (${rows.length})`), ...rows.map(([t, act]) => { const b = button(t, act, 'wide'); b.type = 'button'; return b; })); left.append(d); }
  const paths = [...new Set(groups.flatMap(g => g.sourcePaths || [g.coordinatorPath]))].map(teamAgent).filter(Boolean);
  if (paths.length) { const line = el('p', undefined, 'team-sources'); line.append(...paths.map(a => { const b = button(`Consulter ${file} · ${a.name} ↗`, () => source(a, file), 'skills-source'); b.type = 'button'; return b; })); left.append(line); }
}

// ---------- Coordination
const teamGrade = g => ['expert', 'senior', 'medior', 'junior', 'stagiaire'].includes(g) ? g : 'none';
function teamChannel(group, coordinator) {
  const closed = group.members.filter(m => m.status === 'resolved' && m.targetPath && channelClosed(m)), message = pilotMessages.get(coordinator.path), out = [];
  if (closed.length) { const box = el('div', undefined, 'team-ball team-channel'); box.append(el('p', `Canal de décision pas ouvert (equipe.md, « Décisions » ou « Ce qu’il m’adresse ») pour ${closed.map(m => m.name).join(', ')}. ${coordinator.name} ne peut ni trancher leur maintenance ni les mettre à jour.`), channelButton(coordinator, closed, closed.length > 1 ? `Ouvrir le canal pour ces ${closed.length} membres` : `Ouvrir le canal de ${closed[0].name}`, coordinator.path, render)); out.push(box); }
  if (message) { const note = el('p', message.text, message.error ? 'warning' : 'team-said'); note.setAttribute('role', message.error ? 'alert' : 'status'); out.push(note); }
  return out;
}
// Ajouter un compagnon à l'équipe d'un pilote, ou l'en retirer (team-member.mjs) : une demande au pilote, une au compagnon.
// Au retrait, ses cases sont reprises d'abord : elles disparaissent de sa fiche dès qu'il n'est plus membre.
const teamHalf = new Map();
async function moveMember(a, pilot, action, only) {
  if (teamUi.busy) return;
  const id = `equipe|${a.path}`, request = { action, pilot: pilot.path, member: a.path }, done = [], pasted = []; let taken = 0;
  teamUi.busy = id; teamUi.armed = ''; teamUi.notes.delete(id); render();
  try {
    if (action === 'remove' && !only) for (const kind of Object.keys(PILOT_ACCORDS)) if (pilotGranted(a, pilot.path, kind)) {
      const r = await window.aios.setPilotMaintenance(pilot.path, [a.path], 'withdrawn', kind); if (!r.ok) throw Error(r.error); taken++;
    }
    for (const who of only ? [only] : [pilot, a]) {
      const r = await window.aios.moveTeamMember(who.path, request); if (!r.ok) throw Error(`${who.name} : ${r.error}`);
      done.push(who.name); if (r.pasted) pasted.push(who.name); await window.aiosTerminal.open(r.session);
    }
    teamHalf.delete(id);
    teamUi.notes.set(id, { error: false, joined: action === 'add', text: [`Demande envoyée à ${done.join(' et à ')}.`, ...pasted.map(n => `Le terminal de ${n} était déjà ouvert : appuie sur Entrée dans ce terminal pour l’envoyer.`), action === 'add' ? 'L’organigramme change dès que c’est écrit.' : 'Il quitte l’équipe dès que c’est écrit.'].join(' ') });
  } catch (e) {
    if (!only && done.length === 1) teamHalf.set(id, { action, pilot: pilot.path });
    teamUi.notes.set(id, { error: true, text: [done.length ? `Demande envoyée à ${done[0]}, puis arrêt.` : '', taken ? 'Ses cases sont déjà décochées.' : '', e.message].filter(Boolean).join(' ') });
  } finally { teamUi.busy = ''; if (taken) load(); render(); }
}
function memberControl(side, a, own, above, groups) {
  // L'équipe a changé comme demandé : le message a fini de servir.
  const id = `equipe|${a.path}`, sent = teamUi.notes.get(id); if (sent && !sent.error && !teamUi.busy && sent.joined === !!above) teamUi.notes.delete(id);
  const note = teamNote(id), half = teamHalf.get(id), halfPilot = half && teamAgent(half.pilot), ready = !!window.aios?.moveTeamMember && !teamUi.busy;
  const ask = (pilot, label, act, cls = '', focus = 'team') => { const b = teamAction(teamUi.busy === id ? 'Ouverture du terminal…' : label, act, cls, focus), mute = [pilot, a].find(x => !activeTool(x)); b.disabled = !ready || !!mute; side.append(b); if (!window.aios?.moveTeamMember) side.append(el('p', 'Disponible dans l’application de bureau et dans l’app Claude.', 'muted')); else if (mute) side.append(el('p', toolMissing(mute), 'muted')); };
  if (own || (!above && !groups.length)) return;
  side.append(el('h3', 'Équipe')); if (note) side.append(note);
  if (halfPilot) { ask(halfPilot, `Renvoyer la demande à ${a.name}`, () => moveMember(a, halfPilot, half.action, a), 'is-main'); side.append(teamAction('Ne pas la renvoyer', () => { teamHalf.delete(id); teamUi.notes.delete(id); render(); }, 'is-back', 'team-cancel')); return; }
  // Demandes parties et terminaux encore ouverts : rien à renvoyer.
  if (note && !teamUi.notes.get(id).error && teamSession(a.path)) return;
  if (above) {
    const pilot = above.coordinator, armed = teamUi.armed === id;
    if (armed) side.append(el('p', `${pilot.name} et ${a.name} retirent chacun leur ligne. ${pilot.name} ne décide plus de sa maintenance ni de ses mises à jour : ses cases sont décochées. Une mission encore ouverte entre eux continue. Rien n’est effacé.`, 'muted'));
    ask(pilot, armed ? `Confirmer : retirer ${a.name}` : `Retirer de l’équipe de ${pilot.name}`, () => { if (armed) moveMember(a, pilot, 'remove'); else { teamUi.armed = id; render(); } }, armed ? 'danger' : '');
    if (armed) side.append(teamAction('Annuler', () => { teamUi.armed = ''; render(); }, 'is-back', 'team-cancel'));
    return;
  }
  // Plusieurs pilotes : celui de son département d'abord.
  const pilots = groups.map(g => g.coordinator).sort((x, y) => samePath(y.path, a.missionLead) - samePath(x.path, a.missionLead));
  side.append(el('p', pilots.length > 1 ? 'Aucun pilote ne le suit. Choisis son équipe.' : 'Aucun pilote ne le suit.', 'muted'));
  pilots.forEach((pilot, i) => ask(pilot, `Ajouter à l’équipe de ${pilot.name}`, () => moveMember(a, pilot, 'add'), i ? '' : 'is-main', `team-${i}`));
}
function renderCoordination() {
  const graph = snapshot.coordination || { groups: [], unlinked: snapshot.agents.map(a => a.path) }, groups = graph.groups.map(group => ({ group, coordinator: teamAgent(group.coordinatorPath) })).filter(g => g.coordinator);
  const { left, stage, side, links, finish } = teamFrame('coordination'), running = teamRunning(), states = new Map(snapshot.agents.map(a => [a.path, officeState(a, running)]));
  if (teamUi.person && !teamAgent(teamUi.person)) teamUi.person = '';
  const pick = path => () => teamSelect({ person: teamUi.person === path ? '' : path }), bosses = new Set(groups.map(g => g.coordinator.path));
  const person = (a, boss, scope) => {
    const state = states.get(a.path).state, color = boss ? TEAM_WHITE : teamColor(a.path), notes = [], skills = a.competencies || [];
    if (skills.length) { const bars = el('span', undefined, 'team-grades'); bars.title = skillsSummary(a); for (const s of [...skills].sort((x, y) => gradeRank(y.grade) - gradeRank(x.grade)).slice(0, 14)) bars.append(el('i', undefined, `is-${teamGrade(s.grade)}`)); notes.push(bars); }
    if (state !== 'rest') { const s = el('small', TEAM_STATES[state][0]); s.style.color = TEAM_STATES[state][1]; notes.push(s); }
    return teamPerson({ id: a.path, scope, name: a.name, color, boss, art: teamPedestal(color, state, boss), notes, open: pick(a.path) });
  };
  const org = el('div', undefined, 'team-org'), rows = el('div', undefined, 'team-deps'), several = (snapshot.departments || []).filter(d => d.agents).length > 1;
  const you = teamPerson({ id: TEAM_YOU, name: 'Toi', color: '#c1d990', boss: true, art: teamPedestal('#c1d990', 'still', true), notes: [el('small', 'Tu décides en dernier')], open: () => teamSelect({}) }); org.append(you, rows);
  groups.forEach(({ group, coordinator }, i) => {
    const dep = el('section', undefined, 'team-dep'), team = el('div', undefined, 'team-members'); dep.style.flexGrow = Math.max(1, group.members.length);
    const name = several && (snapshot.departments || []).find(d => samePath(d.path, coordinator.department))?.name; if (name) dep.append(el('h2', name));
    for (const m of group.members) {
      const a = teamAgent(m.targetPath);
      if (a && a !== coordinator) { team.append(person(a, false, `${i}:`)); continue; }
      const ghost = el('div', undefined, 'team-who is-ghost'), art = el('span', undefined, 'team-art'); ghost.style.setProperty('--c', '#97a2ae'); art.innerHTML = teamPedestal('#4d5965', 'still'); ghost.append(el('span', m.name, 'team-tag'), art, el('small', TEAM_LABELS[m.status] || TEAM_LABELS.unresolved)); team.append(ghost);
    }
    if (!group.members.length) team.append(el('p', 'Aucun membre reconnu dans ce fichier.', 'team-empty'));
    dep.append(person(coordinator, true, `${i}:`), team); rows.append(dep);
  });
  if (groups.length) stage.append(org); else stage.append(el('p', 'Aucune équipe reconnue. Un pilote déclare la sienne dans equipe.md.', 'team-empty'));
  const alone = graph.unlinked.map(teamAgent).filter(Boolean);
  if (alone.length) { const box = el('div', undefined, 'team-idle'), line = el('div', undefined, 'team-islands'); for (const a of alone) line.append(teamPerson({ id: a.path, name: a.name, color: teamColor(a.path), art: teamSmall(teamColor(a.path), states.get(a.path).state), open: pick(a.path) })); box.append(el('h2', 'Sans équipe déclarée'), ...(groups.length ? [el('p', 'Clique sur un compagnon pour l’ajouter à une équipe.', 'muted')] : []), line); stage.append(box); }
  left.append(teamKey([...Object.values(TEAM_STATES), ['Un trait par compétence, plus clair quand le grade monte']])); teamChecks(left, 'equipe.md', graph);
  const a = teamAgent(teamUi.person);
  if (a) coordinationDetail(side, a, states.get(a.path), groups);
  else {
    side.append(el('h2', teamPlural(snapshot.agents.length, 'compagnon')));
    for (const g of groups) side.append(el('p', `${g.coordinator.name} pilote ${teamPlural(g.group.members.length, 'compagnon')}.`, 'muted'));
    const waiting = snapshot.agents.filter(x => ['dec', 'sick'].includes(states.get(x.path).state));
    if (waiting.length) side.append(el('h3', 'Demandent ton attention'));
    for (const x of waiting) { const s = states.get(x.path), b = button('', pick(x.path), 'team-row'), dot = el('i'), text = el('span'); b.type = 'button'; b.dataset.focus = `row:${x.path}`; dot.style.background = TEAM_STATES[s.state][1]; text.append(el('span', x.name), el('small', s.detail || TEAM_STATES[s.state][0], 'muted')); b.append(dot, text); side.append(b); }
    for (const g of groups) side.append(...teamChannel(g.group, g.coordinator));
    if (!waiting.length) side.append(el('p', 'Personne ne t’attend. Clique sur un personnage pour voir ses compétences.', 'muted'));
  }
  finish(() => teamWires(stage, links));
}
const gradeRank = g => ({ expert: 5, senior: 4, medior: 3, junior: 2, stagiaire: 1 })[g] || 0;
function coordinationDetail(side, a, s, groups) {
  const own = groups.find(g => g.coordinator === a), above = groups.find(g => g.coordinator !== a && g.group.members.some(m => samePath(m.targetPath, a.path))), [label, color] = TEAM_STATES[s.state];
  side.append(el('h2', a.name)); if (own) side.append(el('p', `Pilote ${teamPlural(own.group.members.length, 'compagnon')}`, 'muted')); if (above) side.append(el('p', `Dans l’équipe de ${above.coordinator.name}`, 'muted'));
  const ball = el('div', undefined, 'team-ball'); ball.style.borderColor = color; ball.append(el('strong', label)); if (s.detail) ball.append(el('p', s.detail)); side.append(ball);
  if (s.state === 'dec') side.append(teamAction('Voir ce qu’il attend', () => { officeFocus = a.path; go('office'); }, 'is-main', 'main'));
  if (s.state === 'sick') side.append(teamAction('Voir le bilan de santé', () => go('health', a.path), 'is-main', 'main'));
  const skills = [...(a.competencies || [])].sort((x, y) => gradeRank(y.grade) - gradeRank(x.grade)); side.append(el('h3', 'Compétences'));
  if (!skills.length) side.append(el('p', 'Compétences non renseignées', 'muted'));
  else { const list = el('ul', undefined, 'team-skills'); for (const k of skills) { const li = el('li'); li.append(el('i', undefined, `is-${teamGrade(k.grade)}`), el('span', k.name), el('small', k.grade || 'non renseigné', 'muted')); list.append(li); } side.append(list); }
  const waiting = missionBoard().flatMap(g => g.missions).filter(m => m.to === a.path).length; side.append(el('h3', 'Missions'), el('p', waiting ? `${teamPlural(waiting, 'dossier')} à traiter` : 'Aucun dossier à traiter', 'muted'));
  side.append(teamAction('Voir ses missions', () => { teamUi.mission = ''; teamUi.compose = null; go('missions'); }, '', 'missions'));
  if (own) side.append(...teamChannel(own.group, a));
  memberControl(side, a, own, above, groups);
  side.append(teamAction('Ouvrir la fiche', () => go('desktop', a.path), '', 'sheet'), teamAction('Revenir à l’équipe', () => teamSelect({}), 'is-back', 'back'));
}
function teamWires(stage, links) {
  links.innerHTML = ''; const org = stage.querySelector('.team-org'); if (!org) return;
  const box = n => teamBox(stage, n), you = box(org.children[0]), deps = [...org.querySelectorAll('.team-dep')], heads = deps.map(box), by = you.b + 20; let d = '';
  // Départements empilés sur un écran étroit : un seul tronc, par la gauche.
  heads.forEach((h, i) => { d += i && h.t > heads[0].t + 20 ? `M${you.x} ${by}H4V${h.t - 14}H${h.x}V${h.t}` : `M${you.x} ${you.b + 4}V${by}H${h.x}V${h.t}`; });
  for (const dep of deps) {
    const p = box(dep.querySelector(':scope>.team-who')), m = [...dep.querySelectorAll('.team-members>.team-who')].map(box); if (!m.length) continue;
    const rows = [...new Set(m.map(r => Math.round(r.t)))], tx = Math.min(...m.map(r => r.l)) - 6;
    rows.forEach((t, i) => { const y = t - 20, xs = m.filter(r => Math.round(r.t) === t).map(r => r.x); d += i ? `M${tx} ${rows[0] - 20}V${y}H${Math.max(...xs)}` : `M${p.x} ${p.b + 4}V${y}M${rows.length > 1 ? tx : Math.min(p.x, ...xs)} ${y}H${Math.max(p.x, ...xs)}`; for (const x of xs) d += `M${x} ${y}V${t - 2}`; });
  }
  links.innerHTML = `<path d="${d}" fill="none" stroke="#7c945f" stroke-width="2" stroke-linejoin="round"/>`;
}
