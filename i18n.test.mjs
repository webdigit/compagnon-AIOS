import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Charge public/i18n-en.js puis public/i18n.js dans un faux navigateur, langue choisie.
async function load(lang) {
  const window = { aios: { initialLanguage: lang } };
  const ctx = vm.createContext({ window, document: { documentElement: {}, addEventListener() {}, createTreeWalker() {} }, MutationObserver: class { observe() {} }, NodeFilter: {}, localStorage: { getItem: () => null } });
  for (const f of ['i18n-en.js', 'i18n.js']) vm.runInContext(await readFile(new URL(`public/${f}`, import.meta.url), 'utf8'), ctx);
  return window;
}

test('i18n : chaque traduction ne garde que des trous {n} présents en français', async () => {
  const { AIOS_EN } = await load('en');
  for (const [fr, en] of Object.entries(AIOS_EN)) {
    const holes = new Set(fr.match(/\{\d+\}/g) || []);
    for (const h of en.match(/\{\d+\}/g) || []) assert.ok(holes.has(h), `${fr} → ${en}`);
    assert.ok(en.trim(), fr);
  }
});

test('i18n : en français rien ne change, en anglais textes exacts, gabarits et morceaux sont traduits', async () => {
  const fr = (await load('fr')).aiosI18n, en = (await load('en')).aiosI18n;
  assert.equal(fr.lang, 'fr'); assert.equal(fr.t('Réglages'), 'Réglages');
  assert.equal(en.t('Réglages'), 'Settings');
  assert.equal(en.t('Ouvrir avec Claude ↗'), 'Open with Claude ↗');
  assert.equal(en.t('9 compagnons · 2 à l’infirmerie'), '9 companions · 2 in the infirmary');
  assert.equal(en.t('Atlas · Au travail'), 'Atlas · At work');
  assert.equal(en.t('Que faire : Demandez à l’agent, à sa prochaine session, de renuméroter le point en double.'), 'What to do: Ask the agent, at its next session, to renumber the duplicate item.');
  assert.equal(en.t('Texte d’un agent, jamais traduit.'), 'Texte d’un agent, jamais traduit.');
  // Une traduction déjà faite ne bouge plus (pas de boucle avec l'observateur).
  for (const v of ['Settings', '9 companions · 2 in the infirmary']) assert.equal(en.t(en.t(v)), en.t(v));
});

test('i18n : les répliques du Docteur et du Responsable qualité ont leur version anglaise', async () => {
  const { AIOS_EN } = await load('en');
  const src = await readFile(new URL('public/office-view.js', import.meta.url), 'utf8');
  for (const name of ['DOCTOR_QUIPS', 'DOCTOR_ROUNDS', 'QUALITY_QUIPS', 'QUALITY_ROUNDS']) {
    const list = JSON.parse(src.match(new RegExp(`const ${name} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'));
    for (const q of list) assert.ok(AIOS_EN[q], q);
  }
});

test('i18n : les horaires et les refus des tâches d’AIOS se disent en anglais', async () => {
  const window = await load('en'), en = window.aiosI18n; vm.runInContext(await readFile(new URL('public/map-view.js', import.meta.url), 'utf8'), vm.createContext({ window, document: { addEventListener() {} }, addEventListener() {} }));
  const say = w => en.t(window.aiosMap.describeWhen(w)), two = ['08:00', '14:30'];
  assert.equal(say({ every: 'day', times: ['08:00'] }), 'Every day at 8 h'); assert.equal(say({ every: 'day', times: two }), 'Every day at 8 h and at 14 h 30'); assert.equal(say({ every: 'week', days: [1, 2, 3, 4, 5], times: two }), 'Monday to Friday at 8 h and at 14 h 30');
  for (const w of [{ every: 'week', days: [6, 7], times: two }, { every: 'week', days: [1, 3, 5], times: [...two, '18:00'] }, { every: 'week', days: [2], times: two }, { every: 'month', day: 1, times: two }, { every: 'month', day: 31, times: two }, { every: 'day', times: Array.from({ length: 12 }, (_, i) => `${String(i * 2).padStart(2, '0')}:00`) }]) assert.doesNotMatch(` ${say(w)} `, / (à|et|le|chaque|fois|entre|de|du|au|tous|les|lundi|mardi|mercredi|vendredi) /i, say(w));
  const src = await readFile(new URL('agent-tasks.mjs', import.meta.url), 'utf8'); for (const [, text] of src.matchAll(/Error\(['`]([^'`]+)['`]\)/g)) assert.notEqual(en.t(text), text, text);
});
