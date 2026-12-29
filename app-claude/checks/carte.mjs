// Essai de la Carte dans Chromium, avec des compagnons fictifs : une équipe, puis deux départements.
// node app-claude/checks/carte.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const home = await mkdtemp(path.join(os.tmpdir(), 'aios-carte-')), bin = path.join(home, 'bin'), studio = path.join(home, 'Claude'), client = path.join(home, 'Client Dupont'), config = path.join(home, '.config', 'Compagnon-AIOS', 'config.local.json');
await mkdir(bin, { recursive: true });
for (const [name, version] of [['claude', '2.1.0 (Claude Code)'], ['codex', 'codex-cli 0.90.0']]) { await writeFile(path.join(bin, name), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "${version}"; exit 0; fi\nif [ "$1 $2" = "debug models" ]; then echo '{"models":[{"slug":"gpt-a","display_name":"GPT A","visibility":"list"},{"slug":"gpt-b","display_name":"GPT B","visibility":"list"}]}'; exit 0; fi\necho "FAUX-${name} pret, options : $*"\ncode=$(printf '%s' "$*" | sed -n 's/.*FINI et \\([0-9]*\\),.*/\\1/p')\nif [ -n "$code" ]; then sleep 1; echo "AIOS-FINI-$code"; fi\nif [ "$2" = "vieux-1" ]; then echo "Switched to Opus because vieux-1 is not available"; fi\nwhile read line; do echo "recu: $line"; done\n`); await chmod(path.join(bin, name), 0o755); }
async function companion(root, name, skill, { rules = [], procedures = [], team = null, drops = 5 } = {}) {
  const dir = path.join(root, name), memory = path.join(dir, 'ai-memory'); await mkdir(memory, { recursive: true });
  const put = (file, text) => writeFile(path.join(memory, file), `${text}\n\n[fin de ${file}]\n`);
  await put('VERSION.md', '# Version\n\n| Champ | Valeur |\n|---|---|\n| Version courante | 0.55.0 |'); await put('operational-state.md', '# État'); await put('mistakes.md', '# Erreurs'); await put('objectives.md', '# Objectifs');
  await put('capabilities.md', `# Capacités\n\n### Grades actuels\n\nCompétence : C01 : ${skill} · Grade : junior · Depuis le : 01/12/2026 · Accordé par : JC\n\n## Délégations\n\n| Délégation | Seuil | Ce que l'agent fait seul | État | Où en est |\n|---|---|---|---|---|\n| Intégration | ${drops} dépôts consécutifs intégrés sans correction | Range seul les notes qu'on lui dépose | active | 3 sur 5 |\n| Tri de volume | Un fichier à +100 % de son plafond | Allège un fichier trop lourd | retirée | |`);
  await put('learned-rules.md', `# Règles\n\n${rules.map((r, i) => `## R00${i + 1} : ${r}\nOrigine : correction\nStatut : ${i ? 'provisoire' : 'actif'}\n`).join('\n')}\n## R### : \`<titre>\`\nStatut : hypothèse`);
  await put('principles.md', '# Principes\n\n**P001 : Ne jamais envoyer.** Aucun message ne part seul.\n\n**P002 : Ne jamais engager.** Pas de prix.\n\n**P003 : Ne jamais citer un client sans accord.** Règle maison.');
  if (procedures.length) await put('procedures.md', `# Procédures\n\n| ID | Procédure | Déclencheur |\n|---|---|---|\n${procedures.map((p, i) => `| PR00${i + 1} | ${p} | demande de JC |`).join('\n')}`);
  if (team) await put('equipe.md', `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n${team.map(m => `| ${m} | ${m}, ${path.join(root, m)} | report.md | oui |`).join('\n')}`);
  return dir;
}
const members = ['Alice', 'Bruno', 'Chloé', 'David', 'Emma', 'Farid'];
for (const [i, name] of members.entries()) await companion(studio, name, ['Rédaction', 'Compta', 'Support client', 'Veille', 'Site web', 'Agenda'][i], { rules: ['Toujours proposer deux versions', 'Écrire court'], procedures: i ? [] : ['Publier un article'], drops: name === 'Farid' ? 8 : 5 });
await companion(studio, 'Hector', 'Coordination', { rules: ['Relancer après deux jours'], team: members });
await companion(client, 'Zoé', 'Devis', { rules: ['Arrondir à la dizaine'] }); await companion(client, 'Yann', 'Planning');
// Les tâches planifiées de l'app Claude, telles qu'elle les range sur l'ordinateur.
const plan = (id, folder, cron, enabled, more = {}) => ({ id: id.replace(/\W+/g, '-'), displayName: id, cronExpression: cron, enabled, userSelectedFolders: [folder], ...more });
await mkdir(path.join(home, '.config', 'Claude', 'local-agent-mode-sessions', 'compte'), { recursive: true });
await writeFile(path.join(home, '.config', 'Claude', 'local-agent-mode-sessions', 'compte', 'scheduled-tasks.json'), JSON.stringify({ scheduledTasks: [
  plan('Tri des e-mails', path.join(studio, 'Alice'), '0 8,14 * * 1-5', true, { lastRunAt: '2026-12-01T07:00:00.000Z' }), plan('Bilan du mois', path.join(studio, 'Alice'), '0 9 1 * *', false),
  plan('Relance des factures', path.join(studio, 'Bruno'), '30 9 * * 1,4', true), plan('Veille du secteur', path.join(studio, 'David'), '0 */2 * * *', false, { migratedToRemote: { triggerId: 'x' } }), plan('Planning', path.join(client, 'Yann'), '0 7 * * 1', true)
] }));
const skill = path.join(home, '.claude', 'scheduled-tasks', 'Tri-des-e-mails'); await mkdir(skill, { recursive: true }); await writeFile(path.join(skill, 'SKILL.md'), '---\nname: tri\ndescription: tri\n---\n\nTrie les e-mails et prépare les réponses.\n');
// Un shell qui ne lit pas les profils du poste : ils remettraient le vrai Claude devant le faux.
await writeFile(path.join(bin, 'sh'), '#!/bin/sh\ncase "$1" in -l|-i) shift;; -lc) shift; set -- -c "$@";; esac\nexec /bin/sh "$@"\n'); await chmod(path.join(bin, 'sh'), 0o755);
// Un gabarit publié, réduit à ce que la création contrôle, servi par un faux curl (AIOS_TEST_CURL, emulate.mjs).
const seed = path.join(home, 'compagnon-0.55.0'); await mkdir(path.join(seed, 'template'), { recursive: true }); await mkdir(path.join(seed, 'entrees'));
for (const f of ['VERSION.md', 'NOYAU-instructions-projet.md', 'equipe.md', 'principles.md', 'capabilities.md', 'learned-rules.md', 'operational-state.md', 'mistakes.md', 'objectives.md']) await writeFile(path.join(seed, 'template', f), `# ${f}\n\n[fin de ${f}]\n`);
for (const f of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']) await writeFile(path.join(seed, 'entrees', f), '# entrée\n');
execFileSync('tar', ['-czf', path.join(home, 'gabarit.tgz'), '-C', home, 'compagnon-0.55.0']);
await writeFile(path.join(bin, 'curl'), `#!/bin/sh\nout=""; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift;; http*) url="$1";; esac; shift; done\ncase "$url" in\n*codeload*) cp "${home}/gabarit.tgz" "$out"; printf 200;;\n*compagnon/tags*) printf '[{"name":"v0.55.0"}]\\n__AIOS_HTTP_STATUS__200';;\n*) printf '[]\\n__AIOS_HTTP_STATUS__200';;\nesac\n`); await chmod(path.join(bin, 'curl'), 0o755);
Object.assign(process.env, { AIOS_TEST_CURL: path.join(bin, 'curl'), PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, SHELL: path.join(bin, 'sh') });

const { page, browser, server, errors } = await import('./emulate.mjs');
const shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const shot = async name => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
const need = (value, what) => { if (!value) throw Error(what); }, body = () => page.textContent('#map'), saved = async () => JSON.parse(await readFile(config, 'utf8'));
const node = text => page.locator('#map button.map-node').filter({ has: page.locator('strong', { hasText: new RegExp(`(^|· )${text}`) }) }).first(), here = () => page.textContent('.map-crumb.is-here');
// La relecture automatique (15 s) peut être en cours : load() ne ferait alors rien. On attend sa fin.
const reload = () => page.evaluate(async () => { while (busy) await new Promise(r => setTimeout(r, 20)); await load(); });
const open = async () => { await page.locator('#navigation button', { hasText: /Carte|Map/ }).click(); await page.waitForSelector('#map .map-node'); }, top = async () => { while (await page.locator('.map-crumbs button').count()) await page.locator('.map-crumbs button').first().click(); };
// Un élément qui bat n'est jamais « stable » pour Playwright, qui renonce à cliquer : mouvements coupés, sauf dans l'essai des billes.
await page.emulateMedia({ reducedMotion: 'reduce' }); page.setDefaultTimeout(8000); await page.setViewportSize({ width: 1440, height: 940 });
await page.waitForSelector('#office .office-root', { timeout: 20000 });

await step('une équipe : IA, agents, règles, et pas un mot de département', async () => {
  await open(); const t = await body(); need(await page.locator('.map-node.is-agent').count() === 7, 'sept agents attendus');
  for (const w of ['Claude', 'Codex', 'Toi', 'Hector', 'Socle commun', 'Procédures', 'Mon équipe']) need(t.includes(w), `${w} absent`); need(!/département/i.test(t), 'département affiché avec un seul dossier'); await shot('1-equipe');
  await node('Chloé').hover(); need(await page.locator('.map-link.is-lit').count() === 3, 'liens de l’agent non allumés'); need((await node('Règles').textContent()).includes('2 règles · 3 interdits'), 'résumé de l’agent absent');
});
await step('plongée : agent, thème, règle et sa ligne de fichier, puis remontée', async () => {
  await node('Alice').click(); need(await here() === 'Alice', 'agent'); await shot('2-agent'); await node('Procédures').click(); need((await body()).includes('Publier un article'), 'procédure absente');
  await page.locator('[data-key="up"]').click(); await node('Règles').click(); need((await body()).includes('Socle commun'), 'origine absente'); need(await page.locator('.map-node', { hasText: 'R###' }).count() === 0, 'ligne de gabarit lue comme une règle'); await shot('3-regles');
  await node('Écrire court').click(); need((await page.textContent('.map-file')).includes('learned-rules.md'), 'fichier absent'); need((await body()).includes('provisoire'), 'statut absent');
  await page.locator('[data-key="file"]').click(); need(await page.evaluate(() => document.querySelector('#source').open), 'fichier non ouvert'); await page.evaluate(() => document.querySelector('#source').close()); await top(); need(await here() === 'Mon équipe', 'remontée');
});
await step('tâches planifiées : sous Mémoire, toutes d’un coup, puis chez un agent, puis une seule', async () => {
  const own = await page.locator('.map-node[data-theme] strong').allTextContents(); need(own.at(-1) === 'Tâches planifiées' && own.at(-2) === 'Mémoire', own.join()); await node('Alice').hover(); need((await node('Tâches planifiées').textContent()).includes('1 activée sur 2'), 'résumé au survol');
  await node('Tâches planifiées').click(); const t = await body(); for (const w of ['Tri des e-mails', 'Du lundi au vendredi à 8 h et à 14 h', 'Bilan du mois', 'Le 1er de chaque mois à 9 h', 'Chaque lundi et jeudi à 9 h 30', 'Toutes les 2 heures', 'dans le cloud', 'désactivée', 'Tournée du pilote', '1 fois par jour', 'Sans tâche lisible ici']) need(t.includes(w), `${w} absent`); need(!t.includes('Planning'), 'tâche d’un dossier non parcouru'); await shot('27-taches-equipe');
  await node('Bilan du mois').click(); need(await here() === 'Bilan du mois', await here()); need((await page.textContent('.map-card')).includes('désactivée'), 'état absent'); await page.locator('[data-key="up"]').click(); need(await here() === 'Tâches planifiées' && (await body()).includes('Alice'), 'retour chez l’agent'); await shot('28-taches-agent');
  await page.locator('[data-key="up"]').click(); await shot('29-agent'); await node('Tâches planifiées').click(); await node('Tri des e-mails').click(); need((await page.textContent('.map-card')).includes('Dernier passage'), 'dernier passage absent'); await shot('30-une-tache');
  await top(); await node('Hector').click(); await node('Tâches planifiées').click(); await node('Tournée du pilote').click(); need(await page.locator('.map-card select').count() === 1, 'la tournée ne se règle pas'); await top();
});
const tasksFile = path.join(home, '.config', 'Compagnon-AIOS', 'taches-aios.json'), aiosTasks = async () => JSON.parse(await readFile(tasksFile, 'utf8')).tasks, cardSays = text => page.waitForFunction(t => document.querySelector('.map-card')?.textContent.includes(t), text), k = name => page.locator(`[data-key="task-${name}"]`);
const chloes = () => page.evaluate(d => window.aiosTerminal.runningSessions().filter(s => s.directory === d), path.join(studio, 'Chloé')), closeChloe = async () => { for (const s of await chloes()) await page.evaluate(id => window.aios.terminalStop(id), s.id); };
const calm = () => page.evaluate(() => { for (const a of snapshot.agents) a.background = null; });
await step('nouvelle tâche d’AIOS : une phrase, un horaire, puis elle part et se note finie', async () => {
  await top(); await node('Chloé').click(); await node('Tâches planifiées').click(); await shot('31-sans-tache'); await page.locator('[data-key="new"]').click(); need(await k('save').isDisabled(), 'créée sans consigne'); await shot('32-nouvelle-tache');
  await k('text').fill('Réponds aux avis clients. N’envoie rien.'); await k('week').click(); await k('day4').click(); await k('addtime').click(); need((await body()).includes('Chaque lundi et jeudi à 8 h et à 12 h'), 'phrase'); await reload(); need(await k('text').inputValue() === 'Réponds aux avis clients. N’envoie rien.', 'saisie perdue'); await shot('33-tache-remplie');
  await k('month').click(); need((await body()).includes('Le 1er de chaque mois à 8 h et à 12 h'), 'mois'); await k('day').click(); await k('off1').click(); await k('save').click(); await cardSays('Tâche créée.'); need(await here() === 'Réponds aux avis clients', await here()); await shot('34-tache-creee');
  await k('run').click(); await cardSays('en cours'); need((await chloes())[0]?.mode === 'task', 'terminal'); await page.waitForTimeout(1500); await page.evaluate(() => autoTasks()); await reload(); await cardSays('terminé'); await shot('35-tache-finie');
  const out = await page.evaluate(async id => (await window.aios.terminalState(id)).output, (await chloes())[0].id); need(out.includes('Réponds aux avis clients.') && out.includes('aucun droit de plus'), 'demande incomplète');
  await closeChloe();
});
await step('passage manqué : rattrapé une seule fois ; pause, changement et suppression', async () => {
  const [t] = await aiosTasks(); t.since = t.last.due = t.last.at = Date.now() - 3 * 86400000; const d = new Date(Date.now() - 7200000); t.when = { every: 'day', times: [`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`] }; await writeFile(tasksFile, JSON.stringify({ version: 1, tasks: [t] }));
  await reload(); await calm(); const chloe = path.join(studio, 'Chloé'); await page.evaluate(async d => { const wait = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 40 && !window.aiosTerminal.runningSessions().some(s => s.directory === d); i++) { for (const a of snapshot.agents) a.background = null; await autoTasks(); await wait(250); } }, chloe);
  need((await aiosTasks())[0].last.late, 'rattrapage non noté'); await reload(); await cardSays('rattrapé'); need((await chloes()).length === 1, 'deux départs'); await closeChloe();
  await k('toggle').click(); await cardSays('En pause.'); need(!(await aiosTasks())[0].enabled, 'pause'); await page.locator('[data-key="task-more"]').click(); await k('text').fill('Autre consigne'); await k('save').click(); await cardSays('Autre consigne'); need(!await k('text').count(), 'formulaire rouvert après l’enregistrement'); need((await aiosTasks())[0].text === 'Autre consigne', 'changement'); await shot('36-tache-en-pause');
  await k('remove').click(); await k('remove').click(); await page.waitForFunction(() => document.querySelector('.map-crumb.is-here')?.textContent === 'Tâches planifiées'); need(!(await aiosTasks()).length, 'suppression');
  // Partir ailleurs pendant la relecture qui suit : la carte ne ramène pas en arrière.
  await page.evaluate(() => { const r = reload; window.__reload = r; reload = async f => { await r(f); await new Promise(ok => setTimeout(ok, 1500)); }; });
  await page.locator('[data-key="new"]').click(); await k('text').fill('Tâche brève'); await k('save').click(); await page.waitForFunction(() => snapshot.agents.some(a => a.tasks?.some(t => t.text === 'Tâche brève'))); await top(); await node('Alice').click(); await page.waitForFunction(() => !mapBusy); need(await here() === 'Alice', `ramené à ${await here()} après la création`);
  await top(); await node('Chloé').click(); await node('Tâches planifiées').click(); await node('Tâche brève').click(); await k('remove').click(); await k('remove').click(); await page.waitForFunction(() => !snapshot.agents.some(a => a.tasks?.length)); await top(); await node('Alice').click(); await page.waitForFunction(() => !mapBusy); need(await here() === 'Alice', `ramené à ${await here()} après la suppression`);
  await page.evaluate(() => { reload = window.__reload; });
});
await step('reprendre une tâche de Claude : copiée, en attente, puis active quand l’ancienne est coupée', async () => {
  await top(); await node('Alice').click(); await node('Tâches planifiées').click(); await node('Tri des e-mails').click(); await k('take').click(); await k('text').waitFor(); need(await k('text').inputValue() === 'Trie les e-mails et prépare les réponses.', 'consigne non lue'); need((await body()).includes('Du lundi au vendredi à 8 h et à 14 h'), 'horaire'); await shot('37-reprise'); await k('save').click(); await cardSays('désactive l’ancienne tâche'); need((await page.textContent('.map-card .map-state')) === 'en attente', 'état'); await shot('38-reprise-attente');
  const file = path.join(home, '.config', 'Claude', 'local-agent-mode-sessions', 'compte', 'scheduled-tasks.json'), doc = JSON.parse(await readFile(file, 'utf8')); doc.scheduledTasks[0].enabled = false; await writeFile(file, JSON.stringify(doc)); await reload(); need((await page.textContent('.map-card .map-state')) === 'activée', 'relais'); await page.locator('[data-key="up"]').click(); await shot('39-taches-alice');
  await top(); await node('Tâches planifiées').click(); await shot('40-toutes'); await top();
});
await step('compétences : ajouter, modifier, retirer, en une phrase et sans écrire chez l’agent', async () => {
  const file = path.join(studio, 'Chloé', 'ai-memory', 'capabilities.md'), before = await readFile(file, 'utf8'), out = async () => (await page.evaluate(async id => (await window.aios.terminalState(id)).output, (await chloes())[0].id)).replace(/\s+/g, ' '), s = name => page.locator(`[data-key="skill-${name}"]`);
  await top(); await node('Chloé').click(); await node('Droits et grades').click(); await shot('41-competences'); await node('C01').click(); need(await s('remove').isDisabled(), 'la seule compétence se retire'); await page.locator('[data-key="up"]').click();
  await page.locator('[data-key="new"]').click(); need(await s('save').isDisabled(), 'envoi sans phrase'); await s('text').fill('Relancer les clients sans réponse.'); await reload(); need(await s('text').inputValue() === 'Relancer les clients sans réponse.', 'saisie perdue'); await shot('42-nouvelle-competence');
  await s('save').click(); await cardSays('Demande transmise'); need(await s('text').inputValue() === '', 'phrase gardée'); await page.waitForTimeout(500); let t = await out(); need(t.includes('Relancer les clients sans réponse.') && t.includes('Edit(ai-memory/capabilities.md)'), 'demande incomplète'); need(await readFile(file, 'utf8') === before, 'AIOS a écrit chez l’agent'); await shot('43-demande-transmise');
  // L'agent l'inscrit : la carte suit.
  await writeFile(file, before.replace(/(Compétence : C01.*\n)/, '$1\nCompétence : C02 : Relance clients · Grade : stagiaire · Depuis le : 29/12/2026 · Accordé par : activation\n')); await reload(); await page.locator('[data-key="up"]').click(); need((await node('C02').textContent()).includes('stagiaire'), 'nouvelle compétence absente');
  // Terminal déjà ouvert : la demande y est écrite, jamais envoyée à la place de la personne.
  await node('C02').click(); await s('text').fill('Aussi les devis.'); await s('save').click(); await cardSays('envoie-la avec Entrée'); await closeChloe(); await page.waitForFunction(d => !window.aiosTerminal.runningSessions().some(s => s.directory === d), path.join(studio, 'Chloé'));
  await s('remove').click(); await cardSays('Il ne l’exercera plus'); await shot('44-retirer'); need(!(await chloes()).length, 'retrait sans confirmation'); await s('remove').click(); await cardSays('Demande transmise'); await page.waitForTimeout(500); need((await out()).includes('Je retire ta compétence « C02 : Relance clients »'), 'retrait non demandé');
  await writeFile(file, before); await reload(); need(await here() === 'Droits et grades', `fiche restée ouverte sur ${await here()}`); await closeChloe();
});
await step('recherche : un réglage en trois mots', async () => { await page.fill('.map-search input', 'nom affiché bruno'); await page.locator('.map-hit').first().click(); need(await here() === 'Nom affiché', await here()); });
await step('nom de l’agent : enregistré par la carte, saisie gardée pendant la relecture', async () => {
  await page.fill('.map-card input', 'Basile'); await reload(); need(await page.inputValue('.map-card input') === 'Basile', 'saisie perdue'); await page.locator('.map-card button.primary').click();
  await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('Nom enregistré.')); need(Object.values((await saved()).agentDisplayNames).includes('Basile'), 'non enregistré'); need((await page.textContent('#agents')).includes('Basile'), 'liste non suivie'); await shot('4-reglage');
});
await step('IA par défaut et tournée du pilote : les mêmes réglages que dans Réglages', async () => {
  await top(); await page.locator('[data-key="app"]').click(); await node('IA par défaut').click(); await page.selectOption('.map-card select', 'codex'); await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('Outil enregistré')); need((await saved()).preferredTool === 'codex', 'IA non enregistrée');
  await top(); await node('Hector').click(); await node('Son équipe').click(); await node('Tournée').click(); await page.selectOption('.map-card select', '48'); await page.waitForTimeout(400); need(Object.values((await saved()).pilotRounds)[0].hours === 48, 'tournée non enregistrée'); need(await page.locator('#map [id]').count() === 0, 'identifiants en double');
});
if (await page.evaluate(() => !!window.aios.saveAgentTool)) await step('IA propre à un agent', async () => { await top(); await node('Emma').click(); await page.locator('[data-key="left2"]').click(); await page.selectOption('.map-card select', 'claude'); await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('garde son IA')); await top(); await node('Claude').click(); need((await body()).includes('Emma'), 'l’agent n’a pas changé d’IA'); });
const modelFile = name => readFile(path.join(studio, name, 'ai-memory', 'modele.md'), 'utf8').catch(() => ''), told = text => page.waitForFunction(t => document.querySelector('.map-card')?.textContent.includes(t), text);
await step('modèle d’un agent : choisi dans la liste de son IA, écrit chez lui', async () => {
  await top(); await node('Chloé').click(); need((await page.textContent('[data-key="left3"]')).includes('Automatique'), 'départ en automatique'); need(await modelFile('Chloé') === '', 'fichier créé sans choix'); await page.locator('[data-key="left3"]').click(); await page.waitForSelector('.map-card select:not([disabled])');
  need((await page.textContent('.map-card select')).includes('GPT B'), 'liste de Codex absente'); await page.selectOption('.map-card select', 'gpt-a'); await told('Enregistré chez l’agent'); need(/^Codex : gpt-a$/m.test(await modelFile('Chloé')), 'non écrit'); need(/^Claude : automatique$/m.test(await modelFile('Chloé')), 'autre IA touchée'); await shot('18-modele-agent');
});
await step('modèle refusé : la session continue, le réglage revient en automatique et la carte le dit', async () => {
  await top(); await node('Emma').click(); await page.locator('[data-key="left3"]').click(); await page.waitForSelector('.map-card select:not([disabled])'); await page.selectOption('.map-card select', '+'); await page.fill('.map-card input[type=text]', '--help'); await page.locator('.map-card button.primary').click(); await told('non reconnu');
  await page.fill('.map-card input[type=text]', 'vieux-1'); await page.locator('.map-card button.primary').click(); await told('Enregistré chez l’agent'); need(/^Claude : vieux-1$/m.test(await modelFile('Emma')), 'non écrit');
  await page.evaluate(async d => { const r = await window.aios.openClaude(d); if (!r.ok) throw Error(r.error); await window.aiosTerminal.open(r.session); }, path.join(studio, 'Emma')); await told('vieux-1 n’était plus disponible'); need((await page.textContent('#terminalStatus')).includes('remis en automatique'), 'terminal muet'); await shot('19-modele-refuse');
  await page.locator('.map-crumbs button', { hasText: 'Emma' }).click(); need((await page.textContent('[data-key="left3"]')).includes('revenu en automatique'), 'fiche muette'); need(/^Claude : automatique$/m.test(await modelFile('Emma')) && /^Remis en automatique : Claude · Modèle : vieux-1/m.test(await modelFile('Emma')), 'réglage non corrigé'); for (const s of await page.evaluate(() => window.aiosTerminal.runningSessions())) await page.evaluate(id => window.aios.terminalStop(id), s.id); await page.waitForFunction(() => !window.aiosTerminal.runningSessions().length);
});
await step('modèle de l’équipe : une règle, une exception qui tient', async () => {
  await top(); await node('Toi').click(); need((await node('Modèle avec Codex').textContent()).includes('automatique · 1 exception'), 'exception absente'); await node('Modèle avec Codex').click(); await page.waitForSelector('.map-card select:not([disabled])'); await page.selectOption('.map-card select', 'gpt-b'); await told('Enregistré chez les agents'); await shot('20-modele-equipe');
  need(/^Codex : gpt-b$/m.test(await modelFile('Alice')), 'équipe non écrite'); need(/^Codex : gpt-a$/m.test(await modelFile('Chloé')), 'exception écrasée'); need(await modelFile('Zoé') === '', 'agent hors équipe touché');
  await page.locator('.map-team li', { hasText: 'Chloé' }).locator('button').click(); await page.waitForFunction(() => !document.querySelector('.map-team .map-exception')); need(/^Codex : gpt-b$/m.test(await modelFile('Chloé')), 'retour à la règle');
});
await step('bonnes pratiques pour toute l’équipe', async () => { await top(); await node('Socle commun').click(); await shot('5-socle'); await node('Bonnes pratiques').click(); await page.locator('[data-key="practices-all"]').click(); await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('6 membres sur 6')); });
const stopAll = async () => { for (const x of await page.evaluate(() => window.aiosTerminal.runningSessions())) await page.evaluate(id => window.aios.terminalStop(id), x.id); await page.waitForFunction(() => !window.aiosTerminal.runningSessions().length); };
await step('réglages pour tous : un accord, une exception, et elle tient', async () => {
  await top(); await node('Toi').click(); await shot('14-pour-tous'); need((await node('Intégration').textContent()).includes('5 dépôts · 1 exception'), 'règle et exception absentes'); await node('Maintenance').click();
  const says = text => page.waitForFunction(t => document.querySelector('.map-card')?.textContent.includes(t) && !document.querySelector('.map-team input').disabled, text), row = name => page.locator('.map-team li', { hasText: name });
  await page.locator('[data-key="maintenance-all"]').click(); await says('6 membres sur 6'); await row('Basile').locator('input').click(); await says('5 membres sur 6'); need((await row('Basile').textContent()).includes('exception'), 'exception non dite'); await shot('15-exception');
  await page.locator('.map-crumbs button', { hasText: 'Réglages pour tous' }).click(); need((await node('Maintenance').textContent()).includes('5 sur 6 · 1 exception'), 'résumé');
});
await step('accord donné pendant la relecture automatique : la carte suit tout de suite', async () => {
  await top(); await node('Toi').click(); await node('Maintenance').click();
  const click = key => page.evaluate(async key => { while (busy) await new Promise(r => setTimeout(r, 20)); load(); document.querySelector(`[data-key="${key}"]`).click(); while (settingPilot) await new Promise(r => setTimeout(r, 20)); return document.querySelector('.map-card').textContent; }, key);
  need((await click('maintenance-none')).includes('0 membre'), 'retrait pas affiché'); need((await click('maintenance-all')).includes('6 membres sur 6'), 'accord pas affiché');
  // Retour à l'état attendu par la suite : Basile en exception.
  await page.locator('.map-team li', { hasText: 'Basile' }).locator('input').click(); await page.waitForFunction(() => document.querySelector('.map-card').textContent.includes('5 membres sur 6')); await page.locator('.map-crumbs button', { hasText: 'Réglages pour tous' }).click();
});
if (await page.evaluate(() => !!window.aios.saveAgentTool)) await step('réglages pour tous : l’IA de l’équipe et ses exceptions', async () => {
  await top(); await node('Toi').click(); await node('IA de l’équipe').click(); await shot('17-ia-pour-tous'); const row = page.locator('.map-team li', { hasText: 'Alice' });
  if (!(await row.textContent()).includes('exception')) { await row.locator('button').click(); need(await here() === 'Son IA', 'fiche de l’agent'); await page.locator('.map-card select').selectOption('claude'); await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('Enregistré')); await top(); await node('Toi').click(); need((await node('IA de l’équipe').textContent()).includes('1 exception'), 'exception absente'); await node('IA de l’équipe').click(); }
  await row.locator('button').click(); await page.waitForFunction(() => !document.querySelector('.map-team .map-exception')); await top(); await node('Toi').click();
});
await step('réglages pour tous : une délégation part chez les agents cochés seulement', async () => {
  await node('Intégration').click(); need(!await page.locator('[data-key$="Farid"] ').isChecked(), 'exception cochée d’avance'); await page.locator('[data-key$="Alice"]').uncheck(); await shot('16-delegation-pour-tous');
  await page.fill('[data-key="team-value"]', '6'); await page.locator('[data-key="team-threshold"]').click(); await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('Demande envoyée à'));
  const t = await page.textContent('.map-card .map-done'); const [sent, left = ''] = t.split('Pas envoyée');
  // Les accords posés juste avant peuvent avoir lancé la tournée d'Hector : son terminal ouvert le laisse de côté, et c'est dit.
  for (const n of ['Basile', 'Chloé', 'David', 'Emma']) need(sent.includes(n), `${n} oublié`); need(sent.includes('Hector') || left.includes('Hector'), 'Hector passé sous silence'); for (const n of ['Farid', 'Alice']) need(!t.includes(n), `${n} dérangé`); need(await page.evaluate(() => window.aiosTerminal.runningSessions().length) === 5, 'cinq terminaux attendus');
  await stopAll();
});
await step('billes : seulement sur les liens des agents au travail, sans repartir de zéro à la relecture', async () => {
  const flows = () => page.locator('.map-flow').count(), openFor = name => page.evaluate(async d => { const r = await window.aios.openClaude(d); if (!r.ok) throw Error(r.error); await window.aiosTerminal.open(r.session); }, path.join(studio, name));
  // Les écritures faites par l'essai comptent comme un travail récent : ici, seuls les terminaux ouverts comptent.
  const quiet = () => page.evaluate(() => { for (const a of snapshot.agents) a.background = null; renderMap(); });
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await top(); await quiet(); need(await flows() === 0, 'billes sans travail'); need(await page.locator('.map-busy').count() === 0, 'légende sans travail');
  await openFor('Alice'); await openFor('David'); await quiet(); need(await flows() === 6, `${await flows()} billes pour deux agents`); need((await page.textContent('.map-busy')).includes('Alice, David'), 'noms absents');
  const at = () => page.locator('.map-flow').first().evaluate(n => parseFloat(getComputedStyle(n).offsetDistance)); let a = await at(); for (let i = 0; i < 20 && !(a > 15 && a < 60); i++) { await page.waitForTimeout(150); a = await at(); }
  await page.evaluate(() => renderMap()); await page.waitForTimeout(60); need(await at() >= a, 'la bille repart du début'); await shot('25-billes');
  const ends = await page.evaluate(() => { const n = document.querySelector('.map-flow:not(.is-small)'), s = document.querySelector('.map-stage').getBoundingClientRect(), box = q => q.getBoundingClientRect(), to = [...document.querySelectorAll('.map-node.is-agent')].find(x => x.dataset.who === n.dataset.who); n.style.animation = 'none'; n.style.offsetDistance = '100%'; const b = box(n), t = box(to); return Math.hypot(b.x + b.width / 2 - t.x, b.y + b.height / 2 - (t.y + t.height / 2)); });
  need(ends < 2, `la bille finit à ${ends} px de l’agent`);
  await page.evaluate(() => renderMap());
  // Le mouvement suit la bille : IA resserrée au départ, agent gonflé à l'arrivée, immobiles entre les deux.
  const sizes = await page.evaluate(() => {
    const ball = document.querySelector('.map-flow:not(.is-small)'), to = [...document.querySelectorAll('.map-node.is-agent')].find(x => x.dataset.who === ball.dataset.who), from = [...document.querySelectorAll('.map-node.is-tool')].find(x => JSON.parse(x.dataset.tools).includes(ball.dataset.who)), all = document.getAnimations(), start = all.find(a => a.effect.target === ball).effect.getComputedTiming().progress, grow = n => n.getBoundingClientRect().width / n.offsetWidth;
    return [0, .4, .79].map(part => { const by = (part - start) * 3200; for (const a of all) { a.pause(); a.t ??= a.currentTime; a.currentTime = a.t + by + 3200; } return [grow(from), grow(to)]; });
  });
  need(sizes[0][0] < .975 && Math.abs(sizes[0][1] - 1) < .002, `départ ${sizes[0]}`); need(Math.abs(sizes[1][1] - 1) < .002, `trajet ${sizes[1]}`); need(sizes[2][1] > 1.03, `arrivée ${sizes[2]}`); await quiet(); need(await page.locator('.map-node.is-agent', { hasText: 'Farid' }).evaluate(n => getComputedStyle(n).animationName) === 'none', 'un agent sans travail bouge');
  await page.evaluate(() => renderMap());
  await page.emulateMedia({ reducedMotion: 'reduce' }); need(await page.locator('.map-node.is-agent', { hasText: 'Alice' }).evaluate(n => getComputedStyle(n).animationName) === 'none', 'battement malgré le réglage du système'); need(await page.locator('.map-flow').first().evaluate(n => getComputedStyle(n).animationName) === 'none', 'animation malgré le réglage du système');
  await node('Alice').click(); await quiet(); need(await flows() > 5, 'fiche de l’agent sans billes'); await shot('26-billes-agent'); await top(); await stopAll(); await quiet(); need(await flows() === 0, 'billes après la fermeture');
});
await step('délégation : la demande part dans le terminal, rien n’est écrit', async () => {
  const file = path.join(studio, 'David', 'ai-memory', 'capabilities.md'), before = await readFile(file, 'utf8'); await top(); await node('David').click(); await node('Autonomie').click(); await node('Intégration').click(); await shot('6-delegation'); await page.fill('.map-card input[type=number]', '8'); await page.locator('[data-key="delegation-change"]').click();
  await page.waitForFunction(() => document.querySelector('.map-card')?.textContent.includes('Demande envoyée dans le terminal')); need(await readFile(file, 'utf8') === before, 'fichier modifié');
  for (const s of await page.evaluate(() => window.aiosTerminal.runningSessions())) await page.evaluate(id => window.aios.terminalStop(id), s.id); await page.waitForFunction(() => !window.aiosTerminal.runningSessions().length);
});
const roots = list => page.evaluate(async list => { const r = await window.aios.saveRoots(list); if (!r.ok) throw Error(r.error); }, list).then(reload);
await step('un second dossier d’agents : la carte devient une entreprise, sans rien configurer d’autre', async () => {
  await roots([studio, client]); await page.waitForTimeout(200); need(await page.locator('.map-crumb').count() === 5, 'le lieu ouvert n’a pas gagné son département'); await top(); const t = await body(); need(await here() === 'Mon entreprise', await here());
  need(t.includes('7 agents · responsable Hector'), 'responsable absent'); need(t.includes('2 agents · sans responsable'), 'département sans responsable'); await shot('7-entreprise');
});
await step('département : ses agents seulement, son nom se change', async () => {
  await node('Client Dupont').click(); need(await page.locator('.map-node.is-agent').count() === 2, 'agents'); need((await body()).includes('Sans responsable'), 'note absente'); await shot('8-departement');
  await page.locator('[data-key="config"]').click(); await shot('9-reglages-departement'); await node('Nom affiché').click(); await page.fill('.map-card input', 'Dupont SA'); await page.locator('.map-card button.primary').click(); await page.waitForFunction(() => document.querySelector('.map-crumbs')?.textContent.includes('Dupont SA')); need(Object.values((await saved()).departmentNames).includes('Dupont SA'), 'non enregistré');
  await page.locator('.map-crumbs button', { hasText: 'Dupont SA' }).click(); await node('Zoé').click(); await node('Règles').click(); need((await body()).includes('Arrondir'), 'plongée');
});
await step('nouvel agent : sa fiche dans un département vide, puis sa première session avec tout dedans', async () => {
  const empty = path.join(home, 'Marketing'), text = () => page.textContent('.map-card'), key = k => page.locator(`[data-key="new-${k}"]`); await mkdir(empty); await roots([studio, client, empty]); await top(); await node('Marketing').click(); await shot('21-departement-vide');
  await page.locator('[data-key="new"]').click(); need(await here() === 'Nouvel agent', await here()); need(await key('create').isDisabled(), 'création possible sans nom ni rôle'); need(await key('root').count() === 0, 'département redemandé'); await shot('22-fiche-vide');
  await key('name').fill('Léa : posts'); await key('role').fill('Rédiger les publications LinkedIn'); await key('mission').fill('Deux publications par semaine pour l’agence.\nUn bon texte se lit en une minute.'); await key('more').click(); await key('limits').fill('Citer un client sans mon accord.'); await key('habits').fill('Il me tutoie et propose deux versions.');
  await reload(); need(await key('name').inputValue() === 'Léa : posts', 'fiche perdue à la relecture'); await key('tool').selectOption('codex'); await page.waitForSelector('[data-key="new-model-select"]:not([disabled])'); await key('model-select').selectOption('gpt-b'); need((await key('mission').inputValue()).includes('une minute'), 'fiche perdue au choix de l’IA'); await shot('23-fiche-remplie');
  await key('create').click(); await page.waitForFunction(() => document.querySelector('.map-crumb.is-here')?.textContent === 'Léa : posts' && window.aiosTerminal.runningSessions().length === 1); await page.waitForFunction(() => document.querySelector('.map-news')?.textContent.includes('Session disponible')); await shot('24-agent-cree');
  const dir = path.join(empty, 'Léa - posts'), [s] = await page.evaluate(() => window.aiosTerminal.runningSessions()), out = (await page.evaluate(id => window.aios.terminalState(id), s.id)).output;
  need(/^Codex : gpt-b$/m.test(await readFile(path.join(dir, 'ai-memory', 'modele.md'), 'utf8')), 'modèle non écrit'); need(await readFile(path.join(dir, 'ai-memory', 'principles.md'), 'utf8') === '# principles.md\n\n[fin de principles.md]\n', 'AIOS a écrit la fiche lui-même');
  for (const w of ['FAUX-codex', '--model gpt-b', 'Nom de l’agent : Léa : posts', 'Rédiger les publications LinkedIn', 'se lit en une minute', 'Citer un client', 'deux versions', '0.55.0']) need(out.includes(w), `${w} absent de la demande`);
  await stopAll(); await page.locator('.map-crumbs button', { hasText: 'Marketing' }).click(); need(await page.locator('.map-node.is-agent').count() === 1, 'agent absent du département');
  await page.locator('[data-key="new"]').click(); need(await key('name').inputValue() === '', 'ancienne fiche gardée'); await key('name').fill('Léa - posts'); await key('role').fill('Doublon'); await key('create').click(); await page.waitForFunction(() => document.querySelector('.map-card .warning')?.textContent.includes('déjà ce nom')); need(await key('role').inputValue() === 'Doublon', 'fiche perdue après une erreur'); await key('name').fill(''); await key('role').fill('');
});
await step('nouvel agent depuis l’entreprise : le département se choisit', async () => {
  await top(); await page.locator('.map-foot [data-key="new"]').click(); await page.locator('[data-key="new-name"]').fill('Noé'); await page.locator('[data-key="new-role"]').fill('Veille'); need(await page.locator('[data-key="new-create"]').isDisabled(), 'créé sans département');
  await page.locator('[data-key="new-root"]').selectOption({ label: 'Marketing' }); need(await page.locator('[data-key="new-create"]').isEnabled(), 'bloqué'); await page.locator('[data-key="new-name"]').fill(''); await page.locator('[data-key="new-role"]').fill(''); await roots([studio, client]); await top();
});
await step('règles par département, puis chez chaque agent', async () => { await top(); await node('Règles').click(); await node('Dupont SA').click(); need((await body()).includes('Yann'), 'agents absents'); need(!(await body()).includes('Hector'), 'autre département mêlé'); });
await step('dossier retiré du disque : signalé, et la carte tient', async () => { const lost = path.join(home, 'Clé USB'); await mkdir(lost); await roots([studio, client, lost]); await rm(lost, { recursive: true }); await reload(); await top(); need((await body()).includes('dossier introuvable'), 'non signalé'); await node('Clé USB').click(); need((await body()).includes('Dossier introuvable pour le moment'), 'vide'); await roots([studio, client]); need(await here() === 'Mon entreprise', 'retour'); });
await step('clavier : entrer et remonter sans souris', async () => { await top(); await page.locator('.map-node.is-agent').first().focus(); need(await page.locator('.map-stage.is-tracing').count(), 'liens au clavier'); await page.keyboard.press('Enter'); need(await page.locator('.map-crumb').count() === 2, 'entrée'); });
await step('thème clair', async () => { await page.locator('#headerTheme').click(); await top(); await shot('10-clair-entreprise'); await node('Claude').click(); await shot('11-clair-departement'); });
await step('en anglais : aucun texte de la carte ne reste en français', async () => {
  await Promise.all([page.waitForEvent('load'), page.locator('#headerLanguage-en').click()]); await page.waitForSelector('#office .office-root', { timeout: 20000 }); await page.waitForFunction(() => typeof snapshot !== 'undefined' && snapshot); await open();
  // Chaque texte affiché par la carte, à chaque niveau, doit avoir changé ou figurer parmi les mots identiques.
  const left = await page.evaluate(async () => {
    const same = /^(Claude|Codex|Gemini|Claude Code|Codex CLI|Autonomy|junior|English|Français|FR|EN|[\d\s.:%+·›←→–—✎●◈◎↺=§≡▸✓▤◷⌘▣∴?/-]+)$/, french = new Set(), seen = new Set();
    const words = / (de|du|des|le|la|les|un|une|et|est|pour|dans|qui|que|ton|tes|son|ses|chez|par|au|aux|sur|pas|ce|cette|aucun|aucune) |[éèêàçùœ’«»]/i;
    const read = () => { const w = document.createTreeWalker(document.querySelector('#map'), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(); if (t && !same.test(t) && !n.parentElement.closest('[data-no-i18n],.path,option') && words.test(` ${t.replace(/\d+ sur \d+/, '')} `)) french.add(t); } };
    const model = window.aiosMap.buildModel(snapshot, { agentTool: true, agentModel: true, createAgent: true, tasks: true }), paths = [[], ['app'], ['common'], ['team'], ...model.tools.map(t => [`tool:${t.id}`]), ...['rules', 'procs', 'autonomy', 'skills', 'memory', 'rhythm'].map(t => [`all:${t}`]), ...model.departments.flatMap(d => [[d.id], [d.id, 'config'], [d.id, 'common'], [d.id, 'team'], [d.id, 'all:rules'], [d.id, 'all:rhythm']]), ...model.leaves().map(l => l.path)];
    for (const l of model.leaves()) paths.push(l.path.slice(0, -1), l.path.slice(0, -2));
    // Les fiches des tâches d'AIOS ne sont pas des feuilles : la fiche vide, chaque rythme, puis une reprise dans chaque état.
    const alice = snapshot.agents.find(a => a.name === 'Alice'), at = `agent:${alice.path}`, mine = alice.tasks[0]; paths.push([at, 'rhythm', 'new'], ...alice.schedules.map(t => [at, 'rhythm', `take:${t.host}:${t.id}`]));
    const wait = () => new Promise(r => setTimeout(r, 60)); window.aiosMap.open([at, 'rhythm', 'new']); renderMap(); for (const b of ['week', 'day1', 'day3', 'month', 'day']) { document.querySelector(`[data-key="task-${b}"]`).click(); await wait(); read(); }
    for (const status of ['active', 'cloud', 'missing', 'unread', '']) for (const state of ['running', 'done', 'stopped', 'interrupted', 'failed']) { mine.state = status ? 'waiting' : 'running'; mine.takeover = { ...mine.takeover, open: !status, status }; mine.last = { at: Date.now(), state, late: true }; window.aiosMap.open([at, 'rhythm', `aios:${mine.id}`]); renderMap(); await wait(); read(); }
    for (const p of paths) { const k = p.join('|'); if (seen.has(k)) continue; seen.add(k); window.aiosMap.open(p); renderMap(); await new Promise(r => setTimeout(r)); read(); }
    window.aiosMap.open([]); renderMap(); return { french: [...french], pages: seen.size };
  });
  console.log(`      ${left.pages} écrans lus`); if (left.french.length) { console.log(left.french.map(t => `      ${t}`).join('\n')); throw Error(`${left.french.length} textes à traduire`); }
  await shot('12-anglais');
});
await step('fenêtre étroite : rien ne sort de l’écran', async () => { await page.setViewportSize({ width: 900, height: 700 }); await page.waitForTimeout(300); need(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'débordement'); await shot('13-etroit'); });
if (errors.length) { console.log('Erreurs de page :', errors); process.exitCode = 1; }
await browser.close(); server.close(); process.exit();
