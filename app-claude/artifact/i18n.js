// Langue de l'interface (FR par défaut, EN au choix dans Réglages). Le texte reste écrit en français
// dans le code ; en anglais, chaque texte affiché (nœud ou attribut) est remplacé à la volée par sa
// traduction de i18n-en.js : texte exact d'abord, puis gabarit à trous {0}, {1}… dont les morceaux
// sont traduits à leur tour. Ce qui vient des agents (fichiers sources, terminal, saisies) n'est
// jamais traduit. Changer de langue recharge la fenêtre.
(() => {
  const read = () => { let v = window.aios?.initialLanguage; if (!v) { try { v = localStorage.getItem('aios-language'); } catch {} } return v === 'en' ? 'en' : 'fr'; };
  const lang = read();
  document.documentElement.lang = lang;
  const exact = new Map(), patterns = [], cache = new Map(), produced = new Set();
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [fr, en] of Object.entries(window.AIOS_EN || {})) {
    if (!/\{\d+\}/.test(fr)) { exact.set(fr, en); continue; }
    const parts = fr.split(/\{(\d+)\}/), literal = parts.filter((_, k) => k % 2 === 0).join('');
    if (!literal.trim()) continue;
    const order = [];
    const re = new RegExp('^' + parts.map((p, k) => k % 2 ? (order.push(+p), '([\\s\\S]*?)') : escape(p)).join('') + '$');
    patterns.push({ re, order, en, weight: literal.length });
  }
  patterns.sort((a, b) => b.weight - a.weight);
  function t(text) {
    if (lang !== 'en' || typeof text !== 'string' || !/[A-Za-zÀ-ÿ]/.test(text)) return text;
    if (produced.has(text)) return text;
    if (cache.has(text)) return cache.get(text);
    let out = exact.get(text);
    if (out === undefined) {
      let [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
      out = exact.get(core);
      // Un gabarit peut commencer par une espace (« · {0} à l’infirmerie ») : on l'essaie d'abord tel quel.
      if (out === undefined) for (const p of patterns) {
        const m = p.re.exec(text) || p.re.exec(core);
        if (m && m.input === text) { lead = ''; trail = ''; }
        if (!m) continue;
        const vals = {}; p.order.forEach((n, k) => { vals[n] = m[k + 1]; });
        out = p.en.replace(/\{(\d+)\}/g, (_, n) => vals[n] === undefined ? '' : t(vals[n]));
        break;
      }
      // Morceaux assemblés par le code (« A · B », phrases à la suite, listes) : chacun traduit à part.
      if (out === undefined) for (const sep of [' · ', /(?<=[.!?]) /, ', ']) {
        const parts = core.split(sep);
        if (parts.length < 2) continue;
        const done = parts.map(t);
        if (done.some((v, k) => v !== parts[k])) { out = done.join(typeof sep === 'string' ? sep : ' '); break; }
      }
      out = out === undefined ? text : lead + out + trail;
    }
    if (cache.size > 5000) { cache.clear(); produced.clear(); }
    cache.set(text, out); if (out !== text) produced.add(out);
    return out;
  }
  const SKIP = 'script,style,textarea,input,.xterm,#sourceText,[data-no-i18n]';
  const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
  const skip = el => !el || el.closest?.(SKIP);
  function text(node) { const v = t(node.nodeValue); if (v !== node.nodeValue) node.nodeValue = v; }
  function attrs(el) { for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const w = t(v); if (w !== v) el.setAttribute(a, w); } } }
  function walk(root) {
    if (root.nodeType === 3) { if (!skip(root.parentElement)) text(root); return; }
    if (root.nodeType !== 1 || skip(root)) return;
    attrs(root);
    const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = it.nextNode(); n; n = it.nextNode()) n.nodeType === 3 ? text(n) : attrs(n);
  }
  if (lang === 'en') {
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') { if (!skip(m.target.parentElement)) text(m.target); }
        else if (!skip(m.target)) attrs(m.target);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // Dans l'app Claude, ce fichier arrive après la page : le menu et la barre sont déjà là, à traduire tout de suite.
    const first = () => { walk(document.body); document.title = t(document.title); };
    if (document.readyState && document.readyState !== 'loading') first(); else document.addEventListener('DOMContentLoaded', first);
  }
  window.aiosI18n = Object.freeze({
    lang, t, locale: lang === 'en' ? 'en-GB' : 'fr-FR',
    async set(value) {
      if (value !== 'fr' && value !== 'en') throw Error('Langue non reconnue.');
      if (window.aios?.saveLanguage) { const r = await window.aios.saveLanguage(value); if (r && r.ok === false) throw Error(r.error); }
      else localStorage.setItem('aios-language', value);
      location.reload();
    }
  });
})();
