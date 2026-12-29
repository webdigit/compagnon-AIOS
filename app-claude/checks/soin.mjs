// Le soin demandé par le pilote, de bout en bout dans Chromium : Alice (cas simple) est réparée par un faux
// CLI Claude et sa session se ferme ; Bruno (fichier de mémoire absent) attend l'opérateur à l'infirmerie.
// Usage : node checks/soin.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readdir, readFile, utimes, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { healthProfile } from '../../health.mjs';

const shots = process.argv[2], home = await mkdtemp(path.join(os.tmpdir(), 'aios-soin-')), root = path.join(home, 'Claude'), bin = path.join(home, 'bin');
await mkdir(bin, { recursive: true });
// Le faux CLI répare le marqueur quand la demande l'y autorise, comme le ferait l'agent.
await writeFile(path.join(bin, 'claude'), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi
printf '%s\\n' "$@" >> "$PWD/../../demandes-$(basename "$PWD").txt"
case "$PWD" in *David*) code=$(printf '%s' "$*" | sed -n 's/.*ALERTE et \\([0-9]*\\),.*/\\1/p'); sleep 2; echo "Fausse alerte."; echo "AIOS-FAUSSE-ALERTE-$code"; while read line; do :; done ;; esac
case "$*" in *"RÉPARER MAINTENANT"*) sleep 2; printf '\\n[fin de report.md]\\n' >> ai-memory/report.md; touch -d '1 hour ago' ai-memory/report.md; echo "Réparé." ;; *) echo "Je propose un correctif. Réponds oui pour l'appliquer." ;; esac
while read line; do case "$line" in *oui*) sleep 2; printf '# learned-rules.md\\n\\n[fin de learned-rules.md]\\n' > ai-memory/learned-rules.md; echo "Corrige." ;; esac; echo "recu: $line"; done
`);
await chmod(path.join(bin, 'claude'), 0o755);
const make = async (name, broken) => {
  const memory = path.join(root, name, 'ai-memory'); await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const f of healthProfile('0.48.0').required) await writeFile(path.join(memory, f), `# ${f}\n${f === 'VERSION.md' ? '\nVersion courante : 0.48.0\n' : ''}\n[fin de ${f.split('/').at(-1)}]\n`);
  await writeFile(path.join(memory, 'report.md'), '# Rapport\n\n[fin de report.md]\n');
  await broken?.(memory); return path.join(root, name);
};
const { rm } = await import('node:fs/promises');
const alice = await make('Alice', m => writeFile(path.join(m, 'report.md'), '# Rapport\n')), bruno = await make('Bruno', m => rm(path.join(m, 'learned-rules.md'))), david = await make('David', m => writeFile(path.join(m, 'report.md'), '# Rapport\n')), carla = await make('Carla', m => writeFile(path.join(m, 'report.md'), '# Rapport\n'));
const vincent = await make('Vincent', m => writeFile(path.join(m, 'equipe.md'), `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n| Alice | Alice, ${alice} | report.md | non |\n| Bruno | Bruno, ${bruno} | report.md | non |\n\n[fin de equipe.md]\n`));
const age = async dir => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await age(p); await utimes(p, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000)); } };
await age(root);
// Le faux CLI doit passer devant un vrai « claude » installé sur la machine, même après le profil du shell.
await writeFile(path.join(home, '.profile'), `PATH="${bin}:$PATH"; export PATH\n`);
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, HOME: home, ENV: path.join(home, '.profile'), SHELL: '/bin/sh' });
// Des constats vus il y a une heure : le délai de dix minutes est passé.
const config = path.join(process.env.XDG_CONFIG_HOME = path.join(home, '.config'), 'Compagnon-AIOS'), seen = new Date(Date.now() - 3_600_000).toISOString();
await mkdir(config, { recursive: true });
await writeFile(path.join(config, 'doctor-state.json'), JSON.stringify({ schema: 1, agents: [[alice, 'END_MARKER|report.md|'], [bruno, 'FILE_MISSING|learned-rules.md|']].map(([agentPath, key]) => ({ agentPath, events: [], pendingUpdate: null, autoCare: { [key]: { seenAt: seen } } })) }));

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
const exists = f => access(f).then(() => true, () => false), asked = name => path.join(home, `demandes-${name}.txt`);
await page.waitForSelector('#office .office-root', { timeout: 20000 });
// Délais raccourcis pour l'essai ; en vrai, une minute de calme, deux si quelqu'un a tapé.
await page.evaluate(() => { CARE_CLOSE.quiet = 12000; CARE_CLOSE.typed = 15000; });
const tab = name => page.evaluate(n => [...document.querySelectorAll('#terminalDock button, .terminal-tabs button')].some(b => b.textContent.startsWith(`${n} ·`)), name);
const place = d => page.evaluate(d => officeState(snapshot.agents.find(a => a.path === d), window.aiosTerminal.runningSessions()).state, d);
await step('sans accord de maintenance, rien ne part', async () => { await page.waitForTimeout(11000); if (await exists(asked('Alice')) || await exists(asked('Bruno'))) throw Error('demande partie'); });
await step('Carla, sans pilote : le clic l’ausculte, « Soigner maintenant » lance le vrai soin et le Docteur opère', async () => {
  const pose = () => page.evaluate(() => [...document.querySelectorAll('.office-op [data-pose]')].filter(g => g.style.display !== 'none' && g.closest('svg').style.display !== 'none').map(g => g.dataset.pose).join());
  const until = async p => { for (let i = 0; i < 60 && await pose() !== p; i++) await page.waitForTimeout(250); if (await pose() !== p) throw Error(`pose « ${await pose()} » au lieu de « ${p} »`); };
  await page.evaluate(d => { officeFocus = d; renderOffice(); }, carla); await until('listen');
  if (await exists(asked('Carla'))) throw Error('le clic a lancé un soin');
  if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, 'auscultation.png') }); }
  await page.click('.office-treat'); await until('operate');
  if (shots) await page.screenshot({ path: path.join(shots, 'operation.png') });
  const text = await readFile(asked('Carla'), 'utf8'); if (!text.includes('soin demandé par l’opérateur') || !text.includes('"Edit(ai-memory/report.md)"')) throw Error('demande inattendue : ' + text.slice(0, 200));
  await page.waitForFunction(d => !window.aiosTerminal.runningSessions().some(s => s.directory === d), carla, { timeout: 60000 });
  await until(''); if (await place(carla) !== 'rest') throw Error('pas libérée : ' + await place(carla));
});
await step('David : l’agent conclut à une fausse alerte, son terminal se clôture et il quitte l’infirmerie', async () => {
  await page.evaluate(d => { officeFocus = d; renderOffice(); }, david); await page.click('.office-treat');
  await page.waitForFunction(d => window.aiosTerminal.runningSessions().some(s => s.directory === d), david, { timeout: 20000 });
  await page.waitForFunction(d => !window.aiosTerminal.runningSessions().some(s => s.directory === d), david, { timeout: 60000 });
  if (await place(david) !== 'rest') throw Error('pas libéré : ' + await place(david));
  if (await readFile(path.join(david, 'ai-memory', 'report.md'), 'utf8') !== '# Rapport\n') throw Error('fichier modifié');
});
await page.evaluate(async ([p, m]) => { const r = await window.aios.setPilotMaintenance(p, m, 'granted'); if (!r.ok) throw Error(r.error); await window.aios.savePilotRound(p, { enabled: false }); }, [vincent, [alice, bruno]]);
// Les reçus viennent d'être posés : ils ne doivent pas faire passer les membres pour des agents au travail.
await age(root);
await step('Alice : réparée seule, session refermée, copie gardée', async () => {
  for (let i = 0; i < 70 && !(await readFile(path.join(alice, 'ai-memory', 'report.md'), 'utf8')).includes('[fin de report.md]'); i++) await page.waitForTimeout(1000);
  const text = await readFile(asked('Alice'), 'utf8'); if (!text.includes('"Edit(ai-memory/report.md)"')) throw Error('droits absents : ' + text.slice(0, 200));
  await page.waitForFunction(d => !window.aiosTerminal.runningSessions().some(s => s.directory === d), alice, { timeout: 60000 });
  if (await tab('Alice')) throw Error('onglet encore ouvert'); if (await place(alice) !== 'rest') throw Error('pas libérée : ' + await place(alice));
  const [saved] = await readdir(path.join(config, 'soins-archives')); if (await readFile(path.join(config, 'soins-archives', saved, 'avant', 'report.md'), 'utf8') !== '# Rapport\n') throw Error('copie différente');
});
await step('Bruno : proposition seulement, à l’infirmerie avec son bouton', async () => {
  for (let i = 0; i < 60 && !(await exists(asked('Bruno'))); i++) await page.waitForTimeout(1000);
  const text = await readFile(asked('Bruno'), 'utf8'); if (text.includes('--settings') || !text.includes('Attends mon accord explicite')) throw Error('demande inattendue');
  await page.waitForFunction(d => window.aiosTerminal.runningSessions().some(s => s.directory === d), bruno);
  await page.evaluate(d => { officeFocus = d; renderOffice(); }, bruno);
  const side = await page.textContent('.office-side'); if (!side.includes('Voir la proposition et répondre')) throw Error(side);
  if (shots) { await page.waitForTimeout(5000); await page.screenshot({ path: path.join(shots, 'infirmerie.png') }); }
});
await step('Bruno : tant que l’accord manque, son terminal reste ouvert ; après « oui », il se clôture et l’agent est libéré', async () => {
  await page.waitForTimeout(16000);
  if (!await page.evaluate(d => window.aiosTerminal.runningSessions().some(s => s.directory === d), bruno)) throw Error('fermé avant l’accord');
  await page.evaluate(async d => { await window.aios.terminalInput(window.aiosTerminal.runningSessions().find(s => s.directory === d).id, 'oui\r'); }, bruno);
  await page.waitForFunction(d => !window.aiosTerminal.runningSessions().some(s => s.directory === d), bruno, { timeout: 60000 });
  // Le fichier vient d'être écrit : sans la libération, AIOS le dirait « au travail » pendant dix minutes.
  if (await tab('Bruno')) throw Error('onglet encore ouvert'); if (await place(bruno) !== 'rest') throw Error('pas libéré : ' + await place(bruno));
});
await step('une seule demande par problème', async () => {
  await rm(path.join(bruno, 'ai-memory', 'learned-rules.md')); await age(root); await page.waitForTimeout(28000);
  const n = ((await readFile(asked('Bruno'), 'utf8')).match(/soin demandé par le pilote/g) || []).length; if (n !== 1) throw Error(`${n} demandes`);
  if (!(await page.textContent('.office-side')).includes('Correctif déjà demandé')) throw Error('rappel absent');
});
await step('réglages : les deux cases', async () => {
  await page.evaluate(d => go('desktop', d), vincent); await page.click('#companionCog');
  await page.locator('#pilotCareEnabled').scrollIntoViewIfNeeded(); if (!await page.isChecked('#pilotRepairEnabled')) throw Error('case décochée');
  if (shots) await page.locator('#pilotRound').screenshot({ path: path.join(shots, 'reglages.png') });
  await page.click('#pilotCareEnabled'); await page.waitForFunction(() => document.querySelector('#pilotRepairEnabled').disabled);
  const saved = JSON.parse(await readFile(path.join(config, 'config.local.json'), 'utf8')); if (Object.values(saved.pilotRounds)[0].care !== false) throw Error('réglage non enregistré');
});
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close(); process.exit();
