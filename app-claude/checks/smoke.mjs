// Essai de bout en bout dans Chromium : un compagnon de test, un faux CLI Claude, l'app construite.
import { mkdtemp, mkdir, writeFile, chmod, readdir, readFile, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const home = await mkdtemp(path.join(os.tmpdir(), 'aios-home-'));
const bin = path.join(home, 'bin'), root = path.join(home, 'Claude'), agent = path.join(root, 'Alice'), memory = path.join(agent, 'ai-memory');
await mkdir(bin, { recursive: true }); await mkdir(memory, { recursive: true });
await writeFile(path.join(bin, 'claude'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi\necho "FAUX-CLAUDE pret dans $(pwd)"\nwhile read line; do echo "recu: $line"; done\n');
await chmod(path.join(bin, 'claude'), 0o755);
await writeFile(path.join(bin, 'agy'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "1.6.4"; exit 0; fi\necho "FAUX-AGY option=$1 dans $(pwd)"\nwhile read line; do echo "recu: $line"; done\n');
await chmod(path.join(bin, 'agy'), 0o755);
await writeFile(path.join(memory, 'VERSION.md'), '# Version\n\nLa version de cette instance de test reste volontairement non déclarée.\n\n[fin de VERSION.md]\n');
await writeFile(path.join(memory, 'operational-state.md'), '# État\n## Points chauds\n| # | Sujet | Attente | Type | Depuis | Recommandation |\n|---|---|---|---|---|---|\n| 7 | Faut-il publier la note ? | Opérateur | décision | 01/12/2026 | Publier vendredi : relecture faite. |\n');
for (const f of ['mistakes.md', 'objectives.md']) await writeFile(path.join(memory, f), `# ${f}\n`);
await writeFile(path.join(memory, 'capabilities.md'), "# capabilities.md\n\n## Délégations : ce que <OPÉRATEUR> accorde d'avance\n\n| Délégation | Seuil | Ce que l'agent fait seul | État | Où en est |\n|---|---|---|---|---|\n| Intégration | 5 dépôts consécutifs intégrés sans correction | Ouvre la capacité | active | 3 sur 5 · 18/12/2026 |\n| Tri de volume | Un fichier de mémoire à +100 % de son plafond | Trie jusqu'à repasser sous le plafond | active |\n\n[fin de capabilities.md]\n");
await writeFile(path.join(memory, 'NOYAU-instructions-projet.md'), "# NOYAU : Mode d'emploi exécutoire de Alice\n\nRègles.\n\n[fin de NOYAU-instructions-projet.md]\n");
await writeFile(path.join(memory, 'noyau-local.md'), '# Spécificités de cette instance\n\nRien.\n');
await mkdir(path.join(memory, '_a-integrer'), { recursive: true }); await writeFile(path.join(memory, '_a-integrer', 'depot-2026-12-18.md'), '# Dépôt\n');
await writeFile(path.join(memory, 'learned-rules.md'), '# learned-rules.md\n' + 'r'.repeat(52000) + '\n');
// Un pilote, Vincent, dont Alice est membre (equipe.md), pour les deux accords du pilote.
const vincent = path.join(root, 'Vincent');
await mkdir(path.join(vincent, 'ai-memory'), { recursive: true });
await writeFile(path.join(vincent, 'ai-memory', 'VERSION.md'), '# Version\n\nLa version de ce pilote de test reste volontairement non déclarée.\n\n[fin de VERSION.md]\n');
await writeFile(path.join(vincent, 'ai-memory', 'equipe.md'), `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n| Alice | Alice, ${agent} | report.md | non |\n\n[fin de equipe.md]\n`);
// Des compagnons qui n'écrivent pas en ce moment : sans ça, le Plateau les mettrait au travail.
const age = async dir => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await age(p); await utimes(p, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000)); } };
await age(root);
process.env.PATH = `${bin}:${process.env.PATH}`;
process.env.AIOS_TEST_HOME = home;
process.env.SHELL = '/bin/sh';

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
await step('Plateau affiché à l’arrivée', () => page.waitForSelector('#office .office-root', { timeout: 20000 }));
const shot = process.argv[2];
if (shot) await page.screenshot({ path: shot });
await step('volet du Plateau : décision et accord à portée de clic', async () => {
  await page.waitForSelector('.office-side .accept-recommendation', { timeout: 10000 });
  const t = await page.textContent('.office-side'); if (!t.includes('Faut-il publier la note')) throw Error('décision absente du volet');
  if (!await page.locator('.office-side-open').isVisible()) throw Error('lien vers la fiche absent');
});
await step('interface chargée et compagnon listé', async () => { await page.locator('#navigation button', { hasText: 'Bureau' }).click(); await page.waitForSelector('.agent-card', { timeout: 20000 }); });
await step('aucun écran d’accueil restant', async () => { if (await page.locator('#aios-gate').isVisible()) throw Error('écran visible'); });
await step('menu sans entrée inutile, fichiers ouverts depuis le compagnon', async () => {
  const menu = await page.locator('#navigation button').allTextContents();
  if (menu.length !== 8 || /Dossiers|Apprentissage|Catalogue|Historique|À venir/.test(menu.join(' '))) throw Error('menu inattendu : ' + menu.join(' | '));
  if (menu.findIndex(t => t.includes('Coordination')) !== menu.findIndex(t => t.includes('Missions')) - 1) throw Error('Coordination doit précéder Missions : ' + menu.join(' | '));
  await page.locator('.agent-nav', { hasText: 'Alice' }).click();
  await page.locator('#inspector button', { hasText: 'Voir les fichiers' }).click();
  await page.waitForSelector('#details .file-row', { timeout: 10000 });
  if (process.env.FILES_SHOT) await page.screenshot({ path: process.env.FILES_SHOT });
  await page.locator('#breadcrumb .crumb', { hasText: 'Alice' }).click();
  await page.waitForSelector('#agentActions .launch-claude');
  if (!await page.locator('#details .file-row').first().isVisible()) throw Error('fichiers absents de la fiche');
  await page.locator('#navigation button', { hasText: 'Bureau' }).click();
});
await step('décision en attente lue', async () => { const t = await page.textContent('body'); if (!t.includes('Faut-il publier la note')) throw Error('décision absente'); });
await step('délégations dans les réglages du compagnon, demande envoyée au terminal', async () => {
  await page.locator('.agent-card').first().click();
  await page.locator('#companionCog').click();
  await page.waitForSelector('#companionDelegations .delegation-row', { timeout: 10000 });
  const t = await page.textContent('#companionDelegations');
  if (!t.includes('Intégration') || !t.includes('+100 %')) throw Error('délégations absentes : ' + t);
  if (!t.includes('notée par l’agent : 3 sur 5') || !t.includes('1 dépôt en attente d’intégration') || !t.includes('learned-rules.md')) throw Error('compteurs absents : ' + t);
  if (process.env.DELEG_SHOT) await page.locator('#companionSettings').screenshot({ path: process.env.DELEG_SHOT });
  await page.locator('#companionSettingsClose').click();
  if (await page.evaluate(() => document.querySelector('#companionSettings').open)) throw Error('la croix ne ferme pas les réglages');
  await page.locator('#companionCog').click();
  await page.mouse.click(5, 5);
  if (await page.evaluate(() => document.querySelector('#companionSettings').open)) throw Error('un clic hors de la fenêtre ne la ferme pas');
  await page.locator('#companionCog').click();
  await page.waitForSelector('#companionDelegations .delegation-row');
  await page.locator('#companionDelegations [data-delegation="Intégration"] button', { hasText: 'Retirer' }).click();
  await page.waitForFunction(() => !document.querySelector('#companionSettings').open, null, { timeout: 10000 });
  const running = await page.evaluate(() => window.aiosTerminal.runningSessions());
  const session = running.find(s => s.directory === agent);
  if (!session) throw Error('aucun terminal ouvert');
  await page.evaluate(id => window.aios.terminalStop(id), session.id);
  for (let i = 0; i < 50 && (await page.evaluate(() => window.aiosTerminal.runningSessions().length)); i++) await page.waitForTimeout(100);
});
await step('instructions du projet : pointeur copié, copie complète refusée sans marqueur', async () => {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => { window.__copied = text; return Promise.resolve(); } } }));
  await page.locator('#companionCog').click();
  await page.waitForSelector('#copyInstructionsPointer');
  await page.locator('#copyInstructionsPointer').click();
  await page.waitForFunction(() => /Pointeur copié/.test(document.querySelector('#companionInstructions').textContent), null, { timeout: 10000 });
  const copied = await page.evaluate(() => window.__copied);
  if (!copied?.startsWith('# Alice\n') || !copied.includes(agent) || !copied.includes('ai-memory/noyau-local.md')) throw Error('pointeur inattendu : ' + copied);
  await page.evaluate(() => { window.__copied = null; });
  await page.locator('#copyInstructionsFull').click();
  await page.waitForFunction(() => /noyau-local\.md ne finit pas/.test(document.querySelector('#companionInstructions').textContent), null, { timeout: 10000 });
  if (await page.evaluate(() => window.__copied)) throw Error('copie faite malgré le marqueur manquant');
  await writeFile(path.join(memory, 'noyau-local.md'), '# Spécificités de cette instance\n\nRien.\n\n[fin de noyau-local.md]\n');
  await page.locator('#copyInstructionsFull').click();
  await page.waitForFunction(() => /marqueurs contrôlés/.test(document.querySelector('#companionInstructions').textContent), null, { timeout: 10000 });
  const full = await page.evaluate(() => window.__copied);
  if (!full?.includes('[fin de NOYAU-instructions-projet.md]') || !full.endsWith('[fin de noyau-local.md]\n')) throw Error('copie complète inattendue');
  if (process.env.INSTR_SHOT) await page.locator('#companionSettings').screenshot({ path: process.env.INSTR_SHOT });
  await page.locator('#companionSettingsClose').click();
});
await step('suppression du compagnon : code et nom exigés, rien d’effacé sans eux', async () => {
  await page.locator('#companionCog').click();
  await page.locator('.delete-companion').click();
  await page.waitForSelector('.delete-code');
  const code = (await page.locator('.delete-code').textContent()).trim();
  if (!/^\d{4}$/.test(code)) throw Error('code inattendu : ' + code);
  await page.fill('#deleteFolder', path.basename(agent)); await page.fill('#deleteCode', code === '0000' ? '0001' : '0000');
  if (!(await page.locator('.delete-confirm').isDisabled())) throw Error('bouton actif avec un mauvais code');
  if (process.env.DELETE_SHOT) await page.locator('#companionDelete').screenshot({ path: process.env.DELETE_SHOT });
  // Même en forçant l'appel, un mauvais code ne supprime rien et consomme le code.
  const forced = await page.evaluate(async ([dir, folder]) => { const p = await window.aios.prepareAgentDeletion(dir); return window.aios.deleteAgent(dir, p.token, folder, 'xxxx'); }, [agent, path.basename(agent)]);
  if (forced.ok || !/code recopié/.test(forced.error)) throw Error(JSON.stringify(forced));
  await readFile(path.join(memory, 'noyau-local.md'));
  await page.locator('#companionSettingsClose').click();
});
await step('CLI Claude détecté', async () => { const tools = await page.evaluate(async () => (await window.aios.snapshot()).tools); if (!tools.find(t => t.id === 'claude')?.available) throw Error(JSON.stringify(tools)); });
await step('accord enregistré (reçu JSON écrit)', async () => {
  const data = await page.evaluate(() => window.aios.snapshot());
  const item = data.agents[0].items?.find?.(i => i.decisionKey) || data.items?.find(i => i.decisionKey);
  if (!item) throw Error('aucun élément acceptable');
  const r = await page.evaluate(([d, k, v]) => window.aios.acceptDecision(d, k, v), [data.agents[0].path, item.decisionKey, item.revision]);
  if (!r.ok) throw Error(r.error);
  const files = await readdir(path.join(memory, 'decisions-operateur-aios'));
  const receipt = JSON.parse(await readFile(path.join(memory, 'decisions-operateur-aios', files[0]), 'utf8'));
  if (receipt.recordedBy !== 'AIOS' || receipt.source.sha256 !== item.revision) throw Error('reçu inattendu');
});
let openedSession = null;
await step('terminal ouvert sur le compagnon', async () => {
  const data = await page.evaluate(() => window.aios.snapshot());
  const r = await page.evaluate(d => window.aios.openClaude(d), data.agents[0].path);
  if (!r.ok) throw Error(r.error);
  openedSession = r.session.id;
  for (let i = 0; i < 50; i++) { const s = await page.evaluate(id => window.aios.terminalState(id), r.session.id); if (s.output.includes('FAUX-CLAUDE pret') || (s.output && s.directory === agent)) return; /* le shell de connexion peut préférer le vrai CLI installé */ await page.waitForTimeout(100); }
  throw Error('sortie du CLI absente : ' + JSON.stringify(await page.evaluate(id => window.aios.terminalState(id), r.session.id)));
});
await step('Plateau : « Accepter toutes les recos » ouvre le terminal avec un seul message', async () => {
  const open = await page.evaluate(() => window.aiosTerminal.runningSessions());
  if (openedSession) open.push({ id: openedSession });
  for (const s of open) await page.evaluate(id => window.aios.terminalStop(id), s.id);
  for (const s of open) for (let i = 0; i < 80 && (await page.evaluate(id => window.aios.terminalState(id), s.id))?.running; i++) await page.waitForTimeout(100);
  await page.locator('#navigation button', { hasText: 'Plateau' }).click();
  await page.waitForSelector('.office-side .office-accept-all', { timeout: 10000 });
  await page.locator('.office-side .office-accept-all').click();
  await page.locator('.office-side .office-accept-all.is-armed').click();
  await page.waitForFunction(() => /transmis au terminal en un seul message/.test(document.querySelector('.office-side')?.textContent || ''), null, { timeout: 15000 }).catch(async e => { throw Error(await page.textContent('.office-side')); });
  const session = (await page.evaluate(() => window.aiosTerminal.runningSessions())).find(s => s.directory === agent);
  if (!session) throw Error('aucun terminal ouvert');
  await page.evaluate(id => window.aios.terminalStop(id), session.id);
});
await step('coordination : « Ouvrir le canal » envoie la demande dans le terminal du pilote', async () => {
  await page.locator('#navigation button', { hasText: 'Coordination' }).click();
  await page.waitForSelector('.team-channel .channel-open', { timeout: 10000 });
  const t = await page.textContent('.team-channel'); if (!t.includes('Canal de décision pas ouvert') || !t.includes('Alice')) throw Error('avertissement absent : ' + t);
  await page.locator('.team-channel .channel-open').click();
  let sessions = [];
  for (let i = 0; i < 80 && sessions.length < 2; i++) { sessions = (await page.evaluate(() => window.aiosTerminal.runningSessions())).filter(s => s.directory === vincent || s.directory === agent); if (sessions.length < 2) await page.waitForTimeout(100); }
  if (sessions.length < 2) throw Error('terminaux ouverts : ' + sessions.map(s => s.directory).join(', '));
  for (const s of sessions) await page.evaluate(id => window.aios.terminalStop(id), s.id);
  for (let i = 0; i < 50 && (await page.evaluate(() => window.aiosTerminal.runningSessions().length)); i++) await page.waitForTimeout(100);
});
await step('pilote : « Pour toute l’équipe » pose les reçus de mise à jour chez le membre et chez le pilote', async () => {
  await page.locator('#navigation button', { hasText: 'Bureau' }).click();
  await page.locator('.agent-card', { hasText: 'Vincent' }).first().click();
  await page.locator('#companionCog').click();
  await page.waitForSelector('#pilotUpdateGrantAll', { timeout: 10000 });
  const before = await page.textContent('#companionPilot');
  if (!before.includes('met à jour 0 membre sur 1') || !before.includes('Pas à la version de Vincent (version inconnue) : Alice (version inconnue)')) throw Error('compte ou versions absents : ' + before);
  await page.locator('#pilotUpdateGrantAll').click();
  await page.waitForFunction(() => document.querySelector('#companionPilot').textContent.includes('met à jour 1 membre sur 1'), null, { timeout: 10000 });
  if (process.env.PILOT_SHOT) await page.locator('#companionSettings').screenshot({ path: process.env.PILOT_SHOT });
  const at = dir => readdir(path.join(dir, 'ai-memory', 'decisions-operateur-aios')).then(f => f.filter(n => n.startsWith('mise-a-jour-pilote-')), () => []);
  const [m, p] = [await at(agent), await at(vincent)];
  if (m.length !== 1 || p.length !== 1 || m[0] !== p[0]) throw Error(`reçus : membre ${m}, pilote ${p}`);
  if ((await readdir(path.join(agent, 'ai-memory', 'decisions-operateur-aios'))).some(n => n.startsWith('maintenance-pilote-'))) throw Error('la maintenance s’est ouverte aussi');
  await page.locator('#companionSettingsClose').click();
});
await step('tournée du pilote : réglage enregistré, « Tournée maintenant » ouvre son terminal', async () => {
  await page.locator('#companionCog').click();
  await page.waitForSelector('#pilotRound', { timeout: 10000 });
  if (!await page.isChecked('#pilotRoundEnabled')) throw Error('tournée coupée par défaut');
  await page.selectOption('#pilotRoundHours', '48');
  await page.waitForTimeout(300);
  const saved = JSON.parse(await readFile(path.join(home, '.config', 'Compagnon-AIOS', 'config.local.json'), 'utf8').catch(() => '{}'));
  const round = Object.values(saved.pilotRounds || {})[0];
  if (!round || round.hours !== 48) throw Error('réglage non enregistré : ' + JSON.stringify(saved.pilotRounds));
  if (process.env.ROUND_SHOT) await page.locator('#companionPilot').screenshot({ path: process.env.ROUND_SHOT });
  await page.locator('#pilotRoundNow').click();
  let session;
  for (let i = 0; i < 50 && !session; i++) { session = (await page.evaluate(() => window.aiosTerminal.runningSessions())).find(s => s.directory === vincent); if (!session) await page.waitForTimeout(100); }
  if (!session) throw Error('aucun terminal de tournée chez Vincent');
  await page.evaluate(id => window.aios.terminalStop(id), session.id);
  for (let i = 0; i < 50 && (await page.evaluate(() => window.aiosTerminal.runningSessions().length)); i++) await page.waitForTimeout(100);
});
await step('accord inconnu du journal : bandeau, puis une seule confirmation', async () => {
  const dir = path.join(memory, 'decisions-operateur-aios'), at = new Date(Date.now() + 5000).toISOString();
  const receipt = { schema: 'compagnon-aios.pilot-maintenance.v1', status: 'granted', id: 'essai', pilot: 'Vincent', pilotPath: vincent, member: 'Alice', memberPath: agent, at, operator: 'autre', recordedBy: 'AIOS' };
  await writeFile(path.join(dir, `maintenance-pilote-${at.slice(0, 19).replace(/:/g, '')}-abcdef12.json`), JSON.stringify(receipt));
  await page.locator('#refresh').click();
  await page.waitForSelector('#agreementsConfirm', { timeout: 20000 });
  if (process.env.ACCORDS_SHOT) await page.screenshot({ path: process.env.ACCORDS_SHOT });
  if (await page.locator('#unrecordedAgreements li').count() !== 1) throw Error('un seul accord attendu');
  await page.locator('#agreementsConfirm').click();
  await page.waitForFunction(() => !document.querySelector('#agreementsConfirm') && document.querySelector('#unrecordedAgreements').textContent.includes('confirmés'), null, { timeout: 20000 });
});
await step('IA par compagnon : Gemini choisi pour Alice seule, terminal ouvert avec agy', async () => {
  await page.locator('#navigation button', { hasText: 'Bureau' }).click();
  await page.locator('.agent-card', { hasText: 'Alice' }).first().click();
  await page.locator('#companionCog').click();
  await page.selectOption('#companionToolChoice', 'gemini');
  await page.waitForFunction(() => document.querySelector('#companionTool').textContent.includes('Enregistré'), null, { timeout: 10000 });
  const modelSaved = expected => page.waitForFunction(m => document.querySelector('#companionTool').textContent.includes('Enregistré chez l’agent') && (snapshot.agents.find(a => a.name === 'Alice').models?.gemini?.model || '') === m, expected, { timeout: 10000 });
  await page.waitForSelector('[data-key="companionModel-select"]:not([disabled])', { timeout: 10000 }); await page.selectOption('[data-key="companionModel-select"]', '+'); await page.fill('[data-key="companionModel-name"]', 'g-essai'); await page.locator('[data-key="companionModel-ok"]').click(); await modelSaved('g-essai');
  if (!/^Gemini : g-essai$/m.test(await readFile(path.join(memory, 'modele.md'), 'utf8'))) throw Error('modèle non écrit chez l’agent');
  if (process.env.TOOL_SHOT) await page.locator('#companionSettings').screenshot({ path: process.env.TOOL_SHOT });
  await page.locator('#companionSettingsClose').click();
  const outputOf = async (open, expected) => {
    const r = await open; if (!r.ok) throw Error(r.error);
    let state; for (let i = 0; i < 80; i++) { state = await page.evaluate(id => window.aios.terminalState(id), r.session.id); if (state.output.includes(expected)) break; await page.waitForTimeout(100); }
    await page.evaluate(id => window.aios.terminalStop(id), r.session.id);
    for (let i = 0; i < 50 && (await page.evaluate(() => window.aiosTerminal.runningSessions().length)); i++) await page.waitForTimeout(100);
    if (!state.output.includes(expected)) throw Error('sortie inattendue : ' + state.output);
  };
  await outputOf(page.evaluate(d => window.aios.openClaude(d), agent), 'FAUX-AGY option=--model dans');
  const auto = await page.evaluate(d => window.aios.saveAgentModel([d], 'gemini', ''), agent); if (!auto.ok) throw Error(auto.error);
  await outputOf(page.evaluate(d => window.aios.openClaude(d), agent), 'FAUX-AGY option= dans');
  await outputOf(page.evaluate(d => window.aios.changeDelegation(d, { name: 'Intégration', action: 'retire' }), agent), 'FAUX-AGY option=-i dans');
  const plan = await page.evaluate(async d => (await window.aios.snapshot()).agents.find(a => a.path === d).tool, vincent); if (plan) throw Error('Vincent a changé d’IA : ' + plan);
  const back = await page.evaluate(d => window.aios.saveAgentTool(d, ''), agent); if (!back.ok || back.tool) throw Error(JSON.stringify(back));
});
await step('sélecteur de dossier', async () => {
  const p = page.evaluate(() => window.aios.chooseDirectory());
  await page.waitForSelector('.aios-picker-list button');
  await page.click('.aios-picker-list button:has-text("Claude")');
  await page.waitForFunction(() => document.querySelector('.aios-picker input').value.endsWith('Claude'));
  await page.click('[data-ok]');
  const picked = await p; if (picked[0] !== root) throw Error(JSON.stringify(picked));
});
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close();
