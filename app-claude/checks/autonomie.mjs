// L'équipe plus autonome, de bout en bout dans Chromium, avec un faux CLI Claude : la salle d'attente ne montre que les vraies
// décisions, un choix réglé s'annule d'un clic, et la file « _a-integrer/ » se vide seule, sans toucher une délégation retirée.
// Usage : node checks/autonomie.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readdir, readFile, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { healthProfile } from '../../health.mjs';

const shots = process.argv[2], home = await mkdtemp(path.join(os.tmpdir(), 'aios-autonomie-')), root = path.join(home, 'Claude'), bin = path.join(home, 'bin');
await mkdir(bin, { recursive: true });
await writeFile(path.join(bin, 'claude'), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi
printf '%s\\n' "$@" >> "$PWD/../../demandes-$(basename "$PWD").txt"
case "$*" in *"intégration de la file"*) mkdir -p _archive/a-integrer/2027-01; mv ai-memory/_a-integrer/*.md _archive/a-integrer/2027-01/;; esac
code=$(printf '%s' "$*" | sed -n 's/.*AIOS, FINI et \\([0-9]*\\).*/\\1/p'); [ -n "$code" ] && echo "AIOS-FINI-$code"
while read line; do echo "recu: $line"; done
`);
await chmod(path.join(bin, 'claude'), 0o755);
const caps = (queue = 'active') => `# Capacités\n\n### Grades actuels\n\nCompétence : C01 : Revue · Grade : stagiaire · Depuis le : 01/12/2026 · Accordé par : activation\n\n## Délégations\n\n| Délégation | Seuil | Ce que l'agent fait seul | État | Où en est |\n|---|---|---|---|---|\n| Intégration de la file | 1 dépôt dans \`_a-integrer/\` | Intègre | ${queue} | |\n| Choix courants | 1 choix | Règle | active | |\n`;
const points = rows => `# État\n\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n${rows.map((r, i) => `| ${i + 1} | ${r[0]} | JC | décision | 30/12/2026 | ${r[1]} |`).join('\n')}\n`;
const settled = '# Choix\n\n## Choix réglés\n\n| # | Date | Choix | Ce qui a été fait | Pour revenir en arrière | Par | État |\n|---|---|---|---|---|---|---|\n' + `| CC001 | ${new Date().toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' })} | Où ranger les comptes rendus ? | Un dossier par mois | Remettre le dossier unique | agent | appliqué |\n`;
const make = async (name, files = {}, drops = 0) => {
  const memory = path.join(root, name, 'ai-memory'); await mkdir(path.join(memory, 'noyau'), { recursive: true }); await mkdir(path.join(memory, '_a-integrer'), { recursive: true });
  for (const f of healthProfile('0.60.0').required) { await mkdir(path.dirname(path.join(memory, f)), { recursive: true }); await writeFile(path.join(memory, f), `# ${f}\n${f === 'VERSION.md' ? '\nVersion courante : 0.60.0\n' : ''}\n[fin de ${f.split('/').at(-1)}]\n`); }
  for (const [f, text] of Object.entries(files)) await writeFile(path.join(memory, f), `${text}\n[fin de ${f}]\n`);
  for (let i = 1; i <= drops; i++) await writeFile(path.join(memory, '_a-integrer', `2026-12-2${i}-1000-run.md`), `# Dépôt ${i}\n`);
  return path.join(root, name);
};
const alice = await make('Alice', { 'capabilities.md': caps(), 'operational-state.md': points([['Qui cherche les pièces manquantes ?', 'Alice, en lecture seule'], ['Comment noter un créneau fait ?', 'Ajouter « fait le » en fin de ligne']]), 'choix-courants.md': settled });
const bruno = await make('Bruno', { 'capabilities.md': caps('retirée'), 'operational-state.md': points([['Tarif de la nouvelle offre', 'Garder le tarif actuel']]) }, 2);
const chloe = await make('Chloé', { 'capabilities.md': caps() }, 3);
const vincent = await make('Vincent', { 'capabilities.md': caps(), 'equipe.md': `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Tâche programmée | Passage attendu | Relançable | Décisions | Consignes | Ce qu'il m'adresse | Depuis le |\n|---|---|---|---|---|---|---|---|---|---|\n${[['Alice', alice], ['Bruno', bruno], ['Chloé', chloe]].map(([n, d]) => `| ${n} | ${n}, ${d} | report.md | aucune | aucun | non | oui | oui | | 01/12/2026 |`).join('\n')}\n` });
const age = async dir => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await age(p); await utimes(p, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000)); } };
await age(root);
await writeFile(path.join(home, '.profile'), `PATH="${bin}:$PATH"; export PATH\n`);
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, HOME: home, ENV: path.join(home, '.profile'), SHELL: '/bin/sh', XDG_CONFIG_HOME: path.join(home, '.config') });

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
const asked = name => readFile(path.join(home, `demandes-${name}.txt`), 'utf8').catch(() => ''), queue = async dir => (await readdir(path.join(dir, 'ai-memory', '_a-integrer'))).length;
const shot = async (name, target) => { if (shots) { await page.waitForTimeout(1200); await (target ? page.locator(target) : page).screenshot({ path: path.join(shots, `${name}.png`) }); } };
const waiting = () => page.evaluate(() => snapshot.agents.filter(a => waitsForOperator(a).length).map(a => a.name).join());
await page.waitForSelector('#office .office-root', { timeout: 20000 });
await step('sans la case, tout ce qui est ouvert attend l’opérateur', async () => { const w = await waiting(); if (w !== 'Alice,Bruno') throw Error(w); await shot('plateau-avant'); });
await page.evaluate(async ([p, m]) => { const r = await window.aios.setPilotMaintenance(p, m, 'granted'); if (!r.ok) throw Error(r.error); await window.aios.savePilotRound(p, { enabled: false, recos: true }); await reload(); }, [vincent, [alice, bruno, chloe]]);
await age(root);
await step('avec la case, seul Bruno (un tarif) reste en salle d’attente', async () => {
  await page.waitForFunction(() => snapshot.agents.filter(a => waitsForOperator(a).length).map(a => a.name).join() === 'Bruno', null, { timeout: 20000 });
  await page.evaluate(d => { go('office'); officeFocus = d; renderOffice(); }, alice); const side = await page.textContent('.office-side');
  for (const part of ['2 points que l’agent va trier lui-même', 'Réglé sans toi (1)', 'Où ranger les comptes rendus ?']) if (!side.includes(part)) throw Error('absent : ' + part);
  await page.click('.office-side-settled summary'); await shot('plateau-apres');
});
await step('« Annuler ce choix » ouvre le terminal de l’agent avec la demande', async () => {
  await page.click('.office-side-choice button');
  for (let i = 0; i < 20 && !(await asked('Alice')).includes('J’annule ton choix CC001'); i++) await page.waitForTimeout(500);
  if (!(await asked('Alice')).includes('J’annule ton choix CC001')) throw Error('rien demandé');
});
await step('file : décochée au départ, puis confiée à cet ordinateur', async () => {
  await page.evaluate(d => go('desktop', d), vincent); await page.click('#companionCog'); await page.locator('#pilotQueueEnabled').scrollIntoViewIfNeeded();
  if (await page.isChecked('#pilotQueueEnabled')) throw Error('cochée d’avance');
  await page.click('#pilotQueueEnabled'); await page.waitForFunction(() => document.querySelector('#pilotQueueEnabled')?.checked && !document.querySelector('#pilotQueueEnabled').disabled);
  const text = await page.textContent('#pilotQueue'); for (const part of ['Chloé : 3 dépôts', 'délégation retirée : AIOS n’y touche pas']) if (!text.includes(part)) throw Error(text);
  await shot('reglage-file', '#pilotQueue'); await page.keyboard.press('Escape');
});
await age(root);
await step('file : Chloé est vidée et archivée, Bruno (délégation retirée) n’est pas touché', async () => {
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 16 * 60000; return reload().then(autoQueue); });
  for (let i = 0; i < 30 && await queue(chloe); i++) await page.waitForTimeout(500);
  if (await queue(chloe) || (await readdir(path.join(chloe, '_archive', 'a-integrer', '2027-01'))).length !== 3) throw Error('file pas vidée');
  const text = await asked('Chloé'); for (const part of ['dontAsk', '"mcp__*"', '2026-12-21-1000-run.md', 'Ne crée aucun dépôt']) if (!text.includes(part)) throw Error('absent : ' + part);
  if (await queue(bruno) !== 2 || (await asked('Bruno')).includes('intégration de la file')) throw Error('Bruno a été touché');
});
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close(); process.exit();
