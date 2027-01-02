// Les échanges entre paires menés par AIOS, de bout en bout dans Chromium, avec un faux CLI Claude : rien sans la case ;
// cochée, Damien répond, sa session se ferme, Vincent accepte, sa session se ferme, puis plus personne n'est réveillé.
// L'horloge de la page est avancée : AIOS laisse deux minutes à un fichier avant de réveiller quelqu'un, une avant de fermer.
// Usage : node checks/paires.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readdir, readFile, utimes, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { healthProfile } from '../../health.mjs';

const shots = process.argv[2], home = await mkdtemp(path.join(os.tmpdir(), 'aios-paires-')), root = path.join(home, 'Claude'), bin = path.join(home, 'bin');
await mkdir(bin, { recursive: true });
await writeFile(path.join(bin, 'claude'), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi
case "$*" in *"Relève de paire"*) ;; *)
  code=$(printf '%s' "$*" | sed -n 's/.*AIOS, FINI, \\([0-9]*\\).*/\\1/p'); echo "manuel $code" >> "$PWD/../../manuel.txt"; echo "Bonjour."
  while read line; do case "$line" in
    fini) printf '\\033[2J\\033[5;1HAIOS-FI\\033[5;50H| panneau\\033[1;1Htitre\\033[5;8HNI-%s-1-OK\\033[20;1H' "$code";;
    *) printf '\\033[2J\\033[1;1HQuel client ?\\033[3;1H';; esac; done; exit 0;; esac
me=$(basename "$PWD"); printf '%s\\n' "$@" >> "$PWD/../../demandes-$me.txt"; echo passage >> "$PWD/../../passages.txt"
now=$(date +%Y-%m-%d_%H%M%S)
if [ "$me" = Damien ]; then f=$now"_16-reponse-liens.md"; printf '# 16 · Réponse : liens prêts\\n\\nMission : 16\\n\\n[fin de %s]\\n' "$f" > "handoff/Vincent/$f"
else f=$now"_16-revue-liens.md"; printf '# 16 · Revue : liens\\n\\nMission : 16\\nVerdict : accepté\\n\\n[fin de %s]\\n' "$f" > "handoff/Damien/$f"; fi
echo "Mission 16 : $f déposé."
code=$(printf '%s' "$*" | sed -n 's/.*AIOS, FINI et \\([0-9]*\\).*/\\1/p'); echo "AIOS-FINI-$code"
while read line; do echo "recu: $line"; done
`);
await chmod(path.join(bin, 'claude'), 0o755);
const table = (name, folder, role) => `# Paires\n\n## Mes paires\n| Collègue | Son projet | Ce qu'il m'adresse | Mon rôle | Chantier | Relais | Depuis le |\n|---|---|---|---|---|---|---|\n| ${name} | ${name}, ${folder} | ${path.join(folder, 'handoff')} | ${role} | aucun | aucun | 01/12/2026 |\n`;
const make = async (name, files = {}) => {
  const memory = path.join(root, name, 'ai-memory'); await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const f of healthProfile('0.48.0').required) await writeFile(path.join(memory, f), `# ${f}\n${f === 'VERSION.md' ? '\nVersion courante : 0.48.0\n' : ''}\n[fin de ${f.split('/').at(-1)}]\n`);
  for (const [f, text] of Object.entries(files)) await writeFile(path.join(memory, f), `${text}\n[fin de ${f}]\n`);
  return path.join(root, name);
};
const vincent = await make('Vincent', { 'paire.md': table('Damien', path.join(root, 'Damien'), 'pilote') });
const damien = await make('Damien', { 'paire.md': table('Vincent', path.join(root, 'Vincent'), 'exécutant').replace(/\| Vincent, [^|]*\|/, '| `C:\\\\Users\\\\JC\\\\Mon Drive (jc@exemple.be)\\\\Claude\\\\Vincent` (Drive 1qAJ) |') }); // comme chez JC : un chemin Windows sans nom, lu ici sur un autre système
await mkdir(path.join(vincent, 'handoff', 'Damien'), { recursive: true }); await mkdir(path.join(damien, 'handoff', 'Vincent'), { recursive: true });
await writeFile(path.join(vincent, 'handoff', 'Damien', '2026-12-28_090000_16-demande-liens.md'), '# 16 · Demande : liens\n\nMission : 16\n\n[fin de 2026-12-28_090000_16-demande-liens.md]\n');
const age = async dir => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await age(p); await utimes(p, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000)); } };
await age(root);
await writeFile(path.join(home, '.profile'), `PATH="${bin}:$PATH"; export PATH\n`);
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, HOME: home, ENV: path.join(home, '.profile'), SHELL: '/bin/sh' });
process.env.XDG_CONFIG_HOME = path.join(home, '.config');

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
const exists = f => access(f).then(() => true, () => false), asked = name => path.join(home, `demandes-${name}.txt`);
const passages = async () => (await readFile(path.join(home, 'passages.txt'), 'utf8').catch(() => '')).split('\n').filter(Boolean).length;
const until = async (test, seconds, what) => { for (let i = 0; i < seconds; i++) { if (await test()) return; await page.waitForTimeout(1000); } throw Error(what); };
const relaying = () => page.evaluate(() => window.aiosTerminal.runningSessions().some(s => s.mode === 'pair'));
const settings = async () => { await page.evaluate(d => go('desktop', d), vincent); await page.click('#companionCog'); await page.locator('#pairRelay').scrollIntoViewIfNeeded(); };
await page.waitForSelector('#office .office-root', { timeout: 20000 });
await page.evaluate(() => { const real = Date.now.bind(Date); window.skew = 0; Date.now = () => real() + window.skew; });
// Une lecture, un passage, avec l'horloge avancée d'autant de secondes entre les deux lectures.
const later = async seconds => { await page.evaluate(() => load()); await page.evaluate(async s => { window.skew += s * 1000; await reload(); await autoPairs(); }, seconds); };
await step('case décochée au départ : personne n’est réveillé', async () => {
  await later(140); await later(140); await page.waitForTimeout(2000); if (await passages()) throw Error('un agent est parti');
});
await step('la case s’enregistre, et la paire dit où elle en est', async () => {
  await settings(); const box = page.locator('#pairRelay input[type=checkbox]'); if (await box.isChecked()) throw Error('cochée d’avance');
  await box.click(); await page.waitForFunction(() => /Une mission à faire avancer|y travaille/.test(document.querySelector('#pairRelay').textContent), null, { timeout: 20000 });
  if (!await page.locator('#pairRelay input[type=checkbox]').isChecked()) throw Error('case perdue');
  if (shots) await page.locator('#pairRelay').screenshot({ path: path.join(shots, 'paires-reglage.png') });
});
await step('Damien est réveillé, avec la relève du gabarit et des droits bornés', async () => {
  await later(130); await until(() => exists(asked('Damien')), 20, 'aucune demande');
  const text = await readFile(asked('Damien'), 'utf8'); for (const part of ['Relève de paire', 'Vincent, mission 16', 'handoff/Vincent/**', 'additionalDirectories']) if (!text.includes(part)) throw Error('absent : ' + part);
  if (/capabilities\.md\)/.test(text)) throw Error('droits trop larges');
  await until(relaying, 10, 'pas de terminal');
  if (shots) { await page.waitForFunction(() => /y travaille/.test(document.querySelector('#pairRelay').textContent), null, { timeout: 20000 }); await page.locator('#pairRelay').screenshot({ path: path.join(shots, 'paires-en-cours.png') }); await page.keyboard.press('Escape'); await page.screenshot({ path: path.join(shots, 'paires-terminal.png') }); }
});
await step('sa session se ferme seule', async () => { await page.waitForTimeout(2000); await later(1); await later(70); await until(async () => !await relaying(), 10, 'encore ouverte'); });
await step('Vincent est réveillé à son tour et clôt', async () => {
  await later(130); await until(() => exists(asked('Vincent')), 20, 'Vincent n’a pas été réveillé');
  if ((await readdir(path.join(vincent, 'handoff', 'Damien'))).length !== 2) throw Error('revue absente');
  await page.waitForTimeout(2000); await later(1); await later(70); await until(async () => !await relaying(), 10, 'encore ouverte');
});
await step('mission close : plus personne n’est réveillé', async () => {
  await later(150); await later(4000); await page.waitForTimeout(2000); if (await passages() !== 2) throw Error(`${await passages()} passages`);
  await page.keyboard.press('Escape'); await settings(); if (!(await page.textContent('#pairRelay')).includes('Rien à traiter.')) throw Error(await page.textContent('#pairRelay'));
});
const ask = async (id, stamp) => { const f = `${stamp}_${id}-demande-suite.md`; await writeFile(path.join(vincent, 'handoff', 'Damien', f), `# ${id} · Demande : suite\n\nMission : ${id}\n\n[fin de ${f}]\n`); };
const manual = async text => { await page.evaluate(async d => { const r = await window.aios.openClaude(d, 'session'); if (!r.ok) throw Error(r.error); await window.aiosTerminal.open(r.session); window.manual = r.session.id; }, damien); await page.waitForTimeout(1500); await page.evaluate(t => window.aios.terminalInput(window.manual, t + '\r'), text); await page.waitForTimeout(1500); };
const opened = () => page.evaluate(() => window.aiosTerminal.runningSessions().some(s => s.id === window.manual));
await step('terminal ouvert à la main et fini : il l’annonce, se ferme 30 secondes plus tard, et Damien est réveillé pour la suite', async () => {
  await age(root); await manual('fini'); await page.waitForTimeout(2500); await page.evaluate(async () => { for (const d of ['\x1b[<0;10;5M', '\x1b[<0;10;5m', '\x1b[200~\x1b[201~']) await window.aios.terminalInput(window.manual, d); }); if (!/manuel \d{6}/.test(await readFile(path.join(home, 'manuel.txt'), 'utf8'))) throw Error('consigne de fin absente');
  if (!/se ferme dans 30 secondes/.test(await page.textContent('#terminalStatus'))) throw Error('rien d’annoncé'); if (shots) { await page.keyboard.press('Escape'); await page.screenshot({ path: path.join(shots, 'terminal-fini.png') }); }
  await page.waitForTimeout(22_000); if (!await opened()) throw Error('fermé trop tôt'); await until(async () => !await opened(), 15, 'encore ouvert');
  await ask(17, '2026-12-29_090000'); await age(root); await later(130); await later(1); await until(async () => await passages() === 3, 20, 'Damien pas réveillé');
  await page.waitForTimeout(2000); await later(1); await later(70); await later(130); await page.waitForTimeout(2000); await later(1); await later(70);
});
await step('brouillon pas encore envoyé : le terminal reste ouvert', async () => {
  await manual('fini\rattends'); await page.waitForTimeout(36_000); if (!await opened()) throw Error('brouillon perdu');
  await page.evaluate(() => window.aios.terminalStop(window.manual)); await until(async () => !await opened(), 10, 'encore ouvert');
});
await step('terminal qui pose une question : il reste, un message le dit, et le bouton le libère', async () => {
  await age(root); const before = await passages(); await manual('bonjour'); await ask(18, '2026-12-29_100000'); await age(root); await later(130); await later(700); await page.evaluate(() => reload());
  if (!await opened()) throw Error('fermé pendant la question'); const text = await page.textContent('#heldAgents'); if (!/Damien est retenu/.test(text) || !/n’a pas dit avoir fini/.test(text)) throw Error(text);
  await page.keyboard.press('Escape'); if (shots) await page.locator('#heldAgents').screenshot({ path: path.join(shots, 'terminal-retenu.png') });
  await page.click('[data-free]'); await until(async () => !await opened(), 10, 'encore ouvert'); await later(1); await until(async () => await passages() > before, 20, 'Damien pas réveillé'); await page.waitForFunction(() => document.querySelector('#heldAgents').hidden, null, { timeout: 5000 });
});
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close(); process.exit();
