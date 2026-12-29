// La voix d'AIOS (demande de JC du 29/12/2026) : le responsable dit en une phrase ce qu'il a terminé ou ce qui attend
// l'opérateur. Seules les voix installées sur l'ordinateur servent (Windows, Mac) : gratuites, sans clé API, et rien
// ne part en ligne. Script classique, chargé avant app.js. Ce qui était déjà là au démarrage n'est pas lu.
(() => {
  const KEY = 'aios-voice', MAX = 2, tr = s => window.aiosI18n?.t(s) || s, lang = () => window.aiosI18n?.lang === 'en' ? 'en' : 'fr';
  let on = true, known = null, waiting = [], speaking = null, timer = 0; const buttons = new Set();
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* réglage gardé pour cette fenêtre seulement */ }
  const plain = s => { const t = String(s || '').replace(/[*_`#[\]]/g, '').replace(/\s+/g, ' ').trim().replace(/[\s.:!?…]+$/, ''); return t.length > 140 ? `${t.slice(0, 140).replace(/\s\S*$/, '')}…` : t; };
  // Tout ce qui mérite une phrase, avec une clé stable. `needs` : les accords qui attendent, demandés par un pilote.
  function events(snapshot, needs = () => []) {
    const out = [], agents = snapshot?.agents || [], same = (a, b) => String(a).replace(/\\/g, '/').replace(/\/$/, '').toLowerCase() === String(b).replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
    const named = p => agents.find(a => p && same(a.path, p))?.name, add = (key, text) => out.push({ key, text });
    for (const g of snapshot?.missions?.groups || []) {
      const pilot = named(g.coordinatorPath); if (!pilot) continue;
      for (const p of g.plans || []) if (p.unread) add(p.newsKey, `${pilot} a terminé le plan « ${plain(p.title)} ». Le livrable est prêt à lire.`);
      for (const m of g.members) {
        for (const x of m.exchanges || []) if (x.unread) add(x.newsKey, x.title ? `${pilot} a besoin de toi : ${plain(x.title)}.` : `${pilot} a besoin de toi.`);
        const who = named(m.targetPath) || m.name; for (const d of m.done || []) if (d.unread) add(d.newsKey, d.title ? `${pilot} a terminé une mission avec ${who} : ${plain(d.title)}.` : `${pilot} a terminé une mission avec ${who}.`);
      }
    }
    for (const a of agents.filter(x => x.leadsMissions)) for (const item of needs(a)) add(`accord|${a.path}|${item.title}`, `${a.name} a besoin de ton accord : ${plain(item.title)}.`);
    return out;
  }
  // Les nouveautés depuis la lecture précédente : deux phrases au plus, le reste est compté.
  function fresh(list) {
    const before = known; known = new Set(list.map(e => e.key)); if (!before) return [];
    const news = list.filter(e => !before.has(e.key)), rest = news.length - MAX;
    return [...news.slice(0, MAX).map(e => tr(e.text)), ...(rest > 0 ? [tr(rest > 1 ? `Et ${rest} autres nouvelles à ouvrir dans AIOS.` : 'Et une autre nouvelle à ouvrir dans AIOS.')] : [])];
  }
  // La dictée du système écrit dans le champ actif : AIOS se tait alors, et ne redessine pas ce champ (app.js).
  let typed = 0; const field = () => { const a = document.activeElement; return a?.tagName === 'TEXTAREA' && a.closest('.team-side') ? a : null; };
  for (const type of ['focusin', 'input', 'compositionupdate']) document.addEventListener(type, e => { if (e.target?.tagName === 'TEXTAREA') typed = Date.now(); }, true);
  const dictating = (ms = 120000) => !!field() && Date.now() - typed < ms;
  // La voix choisie dans les Réglages, retenue par langue. Les voix en ligne sont écartées : elles enverraient les titres
  // ailleurs. Une voix choisie puis retirée de l'ordinateur laisse la place à celle par défaut.
  const picks = {}, pickKey = () => `${KEY}-${lang()}`, local = () => (window.speechSynthesis?.getVoices() || []).filter(v => v.lang.toLowerCase().startsWith(lang()) && v.localService);
  const stored = () => { if (!(lang() in picks)) try { picks[lang()] = localStorage.getItem(pickKey()) || ''; } catch { picks[lang()] = ''; } return picks[lang()]; };
  const usual = list => list.find(v => v.default) || list[0], voice = (list = local()) => list.find(v => v.name === stored()) || usual(list);
  const chosen = () => local().some(v => v.name === stored()) ? stored() : '';
  function choose(name) { picks[lang()] = name || ''; try { localStorage.setItem(pickKey(), picks[lang()]); } catch { /* réglage gardé pour cette fenêtre seulement */ } }
  // « Microsoft Hortense - French (France) » se lit « Hortense » ; la région n'est dite que si elle départage.
  function voices() {
    const list = local(), regions = new Set(list.map(v => v.lang.toLowerCase())), first = usual(list);
    return list.map(v => ({ name: v.name, label: `${v.name.replace(/^Microsoft /, '').replace(/ - .*$/, '')}${regions.size > 1 ? ` (${v.lang})` : ''}`, usual: v === first }));
  }
  // Un essai demandé d'un clic : il part tout de suite, même voix coupée. La phrase qu'il interrompt sera relue après.
  function sample() {
    const synth = window.speechSynthesis, v = voice(); if (!v) return false;
    if (speaking && !speaking.sample) waiting.unshift(speaking.text);
    speaking = null; synth.cancel(); const u = utter(tr('Bonjour, voici ma voix. Je te préviens dès qu’un travail est terminé.'), v); u.sample = true; u.onerror = u.onend; synth.speak(u); return true;
  }
  function utter(text, v) {
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; speaking = u; paint();
    u.onend = () => { if (speaking !== u) return; speaking = null; paint(); pump(); }; return u;
  }
  function pump() {
    clearTimeout(timer); const synth = window.speechSynthesis; if (!on || !synth || speaking || !waiting.length) return;
    if (dictating(15000)) { timer = setTimeout(pump, 3000); return; }
    const text = waiting.shift(), v = voice();
    // Sans voix locale dans cette langue, la phrase n'est pas lue : une voix en ligne enverrait les titres ailleurs.
    if (!v) { waiting.unshift(text); waiting = waiting.slice(0, MAX + 1); synth.addEventListener?.('voiceschanged', pump, { once: true }); return; }
    const u = utter(text, v);
    // Rien n'a encore été cliqué dans la fenêtre : la phrase attend le premier geste.
    u.onerror = e => { if (e.error === 'not-allowed' && speaking === u) { speaking = null; waiting.unshift(text); paint(); for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, pump, { once: true }); } else u.onend(); };
    synth.speak(u);
  }
  const say = lines => { if (!on || !lines.length) return; waiting.push(...lines); waiting = waiting.slice(-6); pump(); };
  function set(value) {
    on = value; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* réglage gardé pour cette fenêtre seulement */ }
    waiting = []; clearTimeout(timer); speaking = null; window.speechSynthesis?.cancel(); paint(); if (on) say([tr('La voix est activée.')]);
  }
  const ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>';
  function paint() {
    for (const b of buttons) {
      const title = tr(on ? 'Couper la voix' : 'Activer la voix'); b.innerHTML = `${ICON}<path d="${on ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11' : 'm16 9.5 5 5m0-5-5 5'}"/></svg>`;
      b.title = title; b.setAttribute('aria-label', title); b.classList.toggle('is-speaking', !!speaking);
    }
  }
  function button() {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'headerVoice'; b.className = 'header-pref header-theme header-voice'; b.hidden = !window.speechSynthesis; b.onclick = () => set(!on); buttons.add(b); paint(); return b;
  }
  // Comment dicter dans un champ, selon l'ordinateur : la dictée est celle du système.
  function hint() {
    const p = navigator.platform || '';
    return /Win/.test(p) ? 'Pour dicter : clique dans le champ, puis appuie sur Windows + H.' : /Mac/.test(p) ? 'Pour dicter : clique dans le champ, puis lance la dictée du Mac (touche micro, ou Fn deux fois).' : '';
  }
  window.speechSynthesis?.getVoices(); // sous Chromium, la liste se charge au premier appel
  window.aiosVoice = Object.freeze({ follow: (snapshot, needs) => say(fresh(events(snapshot, needs))), button, hint, dictating, isOn: () => on, voices, chosen, choose, sample });
})();
