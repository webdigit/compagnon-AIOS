import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Charge la voix dans un faux navigateur : les phrases dites sont gardées dans `said`.
async function load({ lang = 'fr', voices = [{ name: 'Hortense', lang: 'fr-FR', localService: true }, { name: 'Zira', lang: 'en-US', localService: true }], stored = null, refuse = 0, platform = 'Win32' } = {}) {
  const said = [], store = new Map(stored ? [['aios-voice', stored]] : []), listeners = {}, document = { documentElement: {}, activeElement: null, createTreeWalker() {}, addEventListener: (t, f) => (listeners[t] ||= []).push(f), createElement: () => ({ classList: { toggle() {} }, setAttribute() {} }) };
  const speechSynthesis = { cancelled: 0, getVoices: () => voices, cancel() { this.cancelled++; }, addEventListener() {}, speak(u) { if (refuse-- > 0) return u.onerror({ error: 'not-allowed' }); said.push(u); } };
  const window = { aios: { initialLanguage: lang }, speechSynthesis }, localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const ctx = vm.createContext({ window, document, localStorage, navigator: { platform }, MutationObserver: class { observe() {} }, NodeFilter: {}, SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } }, setTimeout: () => 0, clearTimeout() {} });
  for (const f of ['i18n-en.js', 'i18n.js', 'voice.js']) vm.runInContext(await readFile(new URL(`public/${f}`, import.meta.url), 'utf8'), ctx);
  const finish = () => { for (let i = 0; i < said.length; i++) if (!said[i].over) { said[i].over = true; said[i].onend(); } };
  return { voice: window.aiosVoice, said, finish, texts: () => { finish(); return said.map(u => u.text); }, store, speechSynthesis, listeners, document };
}
const agents = [{ name: 'Vincent', path: 'C:\\A\\Vincent', leadsMissions: true, items: [] }, { name: 'Damien', path: 'C:\\A\\Damien', items: [] }];
const board = ({ done = [], exchanges = [], plans = [] } = {}) => ({ agents, missions: { groups: [{ coordinatorPath: 'c:/a/vincent', plans, members: [{ targetPath: 'C:\\A\\Damien', name: 'Damien', done, exchanges }] }] } });
const done = (id, title = `Travail ${id}`, unread = true) => ({ newsKey: `d${id}`, id, title, unread });

test('voix : rien au démarrage, puis une phrase par nouveauté, une seule fois', async () => {
  const { voice, texts } = await load(); voice.follow(board({ done: [done(1)] })); assert.deepEqual(texts(), []);
  const next = board({ done: [done(1), done(2, '**Vitesse** des pages.')], exchanges: [{ newsKey: 'q1', title: 'Quel prix ?', unread: true }, { newsKey: '', title: 'Rien pour toi' }] });
  voice.follow(next); voice.follow(next); assert.deepEqual(texts(), ['Vincent a besoin de toi : Quel prix.', 'Vincent a terminé une mission avec Damien : Vitesse des pages.']);
});
test('voix : un lot est résumé, un plan terminé et un accord du pilote sont dits', async () => {
  const a = await load(); a.voice.follow(board()); a.voice.follow(board({ done: [1, 2, 3, 4].map(n => done(n)) })); assert.equal(a.texts().length, 3); assert.equal(a.texts()[2], 'Et 2 autres nouvelles à ouvrir dans AIOS.');
  const b = await load(); b.voice.follow(board()); b.voice.follow(board({ plans: [{ newsKey: 'p', title: 'Refonte', unread: true }] }), x => x.name === 'Vincent' ? [{ title: 'Envoyer le devis' }] : []);
  assert.deepEqual(b.texts(), ['Vincent a terminé le plan « Refonte ». Le livrable est prêt à lire.', 'Vincent a besoin de ton accord : Envoyer le devis.']);
});
test('voix : coupée d’un clic, elle se tait tout de suite, le retient et ne rattrape rien ensuite', async () => {
  const { voice, said, texts, store, speechSynthesis } = await load(), b = voice.button(); voice.follow(board()); voice.follow(board({ done: [done(1), done(2)] })); assert.equal(said.length, 1);
  b.onclick(); assert.equal(speechSynthesis.cancelled, 1); assert.equal(store.get('aios-voice'), 'off'); assert.equal(b.title, 'Activer la voix'); assert.equal(texts().length, 1);
  voice.follow(board({ done: [done(1), done(2), done(3)] })); b.onclick(); assert.deepEqual(texts().slice(1), ['La voix est activée.']);
  const off = await load({ stored: 'off' }); off.voice.follow(board()); off.voice.follow(board({ done: [done(1)] })); assert.deepEqual(off.texts(), []);
});
test('voix : jamais de voix en ligne, et la voix suit la langue de l’interface', async () => {
  const net = await load({ voices: [{ name: 'Nuage', lang: 'fr-FR', localService: false }] }); net.voice.follow(board()); net.voice.follow(board({ done: [done(1)] })); assert.deepEqual(net.texts(), []);
  const en = await load({ lang: 'en' }); en.voice.follow(board()); en.voice.follow(board({ done: [done(1, 'Speed')] })); assert.deepEqual(en.texts(), ['Vincent has finished a mission with Damien: Speed.']); assert.equal(en.said[0].voice.name, 'Zira');
});
test('voix : refusée avant le premier geste, la phrase part au premier clic', async () => {
  const { voice, texts, listeners } = await load({ refuse: 1 }); voice.follow(board()); voice.follow(board({ done: [done(1)] })); assert.deepEqual(texts(), []);
  listeners.pointerdown[0](); assert.equal(texts().length, 1);
});
test('voix : pendant une dictée, AIOS se tait ; la consigne suit l’ordinateur', async () => {
  const { voice, texts, document, listeners } = await load(), area = { tagName: 'TEXTAREA', closest: () => ({}) }; document.activeElement = area; listeners.input[0]({ target: area });
  assert.equal(voice.dictating(), true); voice.follow(board()); voice.follow(board({ done: [done(1)] })); assert.deepEqual(texts(), []); document.activeElement = null; assert.equal(voice.dictating(), false);
  assert.match(voice.hint(), /Windows \+ H/); assert.match((await load({ platform: 'MacIntel' })).voice.hint(), /Mac/); assert.equal((await load({ platform: 'Linux x86_64' })).voice.hint(), '');
});
