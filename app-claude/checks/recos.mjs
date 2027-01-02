// Les recommandations d'entretien acceptées au nom du pilote, de bout en bout dans Chromium, avec un faux CLI Claude :
// rien sans la case ; une fois cochée, l'agent règle le point d'entretien, l'autre reste avec ses boutons, la session se ferme.
// Usage : node checks/recos.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readdir, readFile, utimes, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { healthProfile } from '../../health.mjs';

const shots = process.argv[2], home = await mkdtemp(path.join(os.tmpdir(), 'aios-recos-')), root = path.join(home, 'Claude'), bin = path.join(home, 'bin');
await mkdir(bin, { recursive: true });
await writeFile(path.join(bin, 'claude'), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi
printf '%s\\n' "$@" >> "$PWD/../../demandes-$(basename "$PWD").txt"
sed -i '/Volume du journal/d' ai-memory/operational-state.md; touch -d '1 hour ago' ai-memory/operational-state.md; echo "1 réglé, 2 laissé."
code=$(printf '%s' "$*" | sed -n 's/.*AIOS, FINI et \\([0-9]*\\).*/\\1/p'); while [ ! -f "$PWD/../../fin" ]; do sleep 1; done; echo "AIOS-FINI-$code"
while read line; do echo "recu: $line"; done
`);
await chmod(path.join(bin, 'claude'), 0o755);
const make = async (name, files = {}) => {
  const memory = path.join(root, name, 'ai-memory'); await mkdir(path.join(memory, 'noyau'), { recursive: true });
  for (const f of healthProfile('0.48.0').required) await writeFile(path.join(memory, f), `# ${f}\n${f === 'VERSION.md' ? '\nVersion courante : 0.48.0\n' : ''}\n[fin de ${f.split('/').at(-1)}]\n`);
  for (const [f, text] of Object.entries(files)) await writeFile(path.join(memory, f), `${text}\n[fin de ${f}]\n`);
  return path.join(root, name);
};
const state = '# État\n\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 1 | Volume du journal | JC | décision | 28/12/2026 | Archiver les récits |\n| 2 | Réponse au client | JC | décision | 28/12/2026 | Envoyer la réponse |\n';
const alice = await make('Alice', { 'operational-state.md': state });
const vincent = await make('Vincent', { 'operational-state.md': state, 'equipe.md': `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n| Alice | Alice, ${alice} | report.md | non |\n` });
const age = async dir => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await age(p); await utimes(p, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000)); } };
await age(root);
await writeFile(path.join(home, '.profile'), `PATH="${bin}:$PATH"; export PATH\n`);
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, HOME: home, ENV: path.join(home, '.profile'), SHELL: '/bin/sh' });
const config = path.join(process.env.XDG_CONFIG_HOME = path.join(home, '.config'), 'Compagnon-AIOS'), seenAt = new Date(Date.now() - 3_600_000).toISOString();
const autoRecos = { 'operational-state.md|1': { title: 'Volume du journal', seenAt }, 'operational-state.md|2': { title: 'Réponse au client', seenAt } };
await mkdir(config, { recursive: true });
await writeFile(path.join(config, 'doctor-state.json'), JSON.stringify({ schema: 1, agents: [alice, vincent].map(agentPath => ({ agentPath, events: [], pendingUpdate: null, autoRecos })) }));

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
const exists = f => access(f).then(() => true, () => false), asked = name => path.join(home, `demandes-${name}.txt`);
await page.waitForSelector('#office .office-root', { timeout: 20000 });
await page.evaluate(async ([p, m]) => { const r = await window.aios.setPilotMaintenance(p, m, 'granted'); if (!r.ok) throw Error(r.error); await window.aios.savePilotRound(p, { enabled: false }); }, [vincent, [alice]]);
await age(root);
await step('case décochée au départ : rien ne part', async () => { await page.waitForTimeout(18000); if (await exists(asked('Alice'))) throw Error('demande partie'); });
await step('la case s’enregistre', async () => {
  await page.evaluate(d => go('desktop', d), vincent); await page.click('#companionCog');
  await page.locator('#pilotRecosEnabled').scrollIntoViewIfNeeded(); if (await page.isChecked('#pilotRecosEnabled')) throw Error('cochée d’avance');
  await page.click('#pilotRecosEnabled'); await page.waitForFunction(() => document.querySelector('#pilotRecosEnabled').checked);
  if (shots) { await page.waitForTimeout(1500); await page.locator('#pilotRound').screenshot({ path: path.join(shots, 'reglages.png') }); }
  const saved = async () => Object.values(JSON.parse(await readFile(path.join(config, 'config.local.json'), 'utf8')).pilotRounds)[0].recos === true;
  for (let i = 0; i < 10 && !(await saved()); i++) await page.waitForTimeout(300);
  if (!(await saved())) throw Error('réglage non enregistré');
  await page.keyboard.press('Escape');
});
await step('Alice : demande partie avec des droits réduits et un reçu distinct', async () => {
  for (let i = 0; i < 45 && !(await exists(asked('Alice'))); i++) await page.waitForTimeout(1000);
  const text = await readFile(asked('Alice'), 'utf8'); for (const part of ['dontAsk', '"mcp__*"', 'Volume du journal', 'Ne me pose aucune question', 'pilote Vincent']) if (!text.includes(part)) throw Error('absent : ' + part);
  const receipts = await readdir(path.join(alice, 'ai-memory', 'decisions-operateur-aios')); if (receipts.filter(f => f.startsWith('recos-pilote-')).length !== 1) throw Error(receipts.join());
  if (await exists(asked('Vincent'))) throw Error('le pilote s’est servi lui-même');
});
await age(root);
await step('le point réglé disparaît, l’autre garde ses boutons et sa note', async () => {
  await page.waitForFunction(d => { const a = snapshot.agents.find(a => a.path === d); return a.items.length === 1 && a.items[0].pilotAskedAt; }, alice, { timeout: 40000 });
  await page.evaluate(d => { go('office'); officeFocus = d; renderOffice(); }, alice);
  const side = await page.textContent('.office-side'); if (!side.includes('Déjà vu au nom du pilote') || !side.includes('Accepter')) throw Error(side);
  if (shots) await page.screenshot({ path: path.join(shots, 'plateau.png') });
  const doctor = await readFile(path.join(config, 'doctor-state.json'), 'utf8'); if (!doctor.includes('Ne t’attend plus : Volume du journal')) throw Error('historique muet');
});
await step('sans annonce, la session reste ; l’annonce la clôture et l’agent quitte son poste', async () => {
  const open = () => page.evaluate(() => window.aiosTerminal.runningSessions().some(s => s.mode === 'recos'));
  await page.evaluate(() => closeFinishedRecos()); if (!await open()) throw Error('fermée trop tôt');
  await writeFile(path.join(home, 'fin'), '');
  await page.waitForFunction(() => !window.aiosTerminal.runningSessions().some(s => s.mode === 'recos'), null, { timeout: 45000 });
  await page.waitForFunction(d => { const a = snapshot.agents.find(a => a.path === d); return !outsideWork(a); }, alice, { timeout: 20000 });
});
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close(); process.exit();
