// Essai des vues Missions et Coordination dans Chromium, avec des compagnons fictifs : agir sur une mission, en ouvrir une.
// node app-claude/checks/missions.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { agentDisplayKey } from '../../config.mjs';

const home = await mkdtemp(path.join(os.tmpdir(), 'aios-missions-')), bin = path.join(home, 'bin'), studio = path.join(home, 'Claude'), client = path.join(home, 'Client Dupont'), config = path.join(home, '.config', 'Compagnon-AIOS', 'config.local.json');
await mkdir(bin, { recursive: true });
// Le faux Claude garde la demande reçue : c'est elle qu'on contrôle.
await writeFile(path.join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi\nprintf '%s' "$*" > "${home}/recu-$(basename "$PWD").txt"\necho pret\nwhile read line; do echo "recu: $line"; done\n`); await chmod(path.join(bin, 'claude'), 0o755);
await writeFile(path.join(bin, 'sh'), '#!/bin/sh\ncase "$1" in -l|-i) shift;; -lc) shift; set -- -c "$@";; esac\nexec /bin/sh "$@"\n'); await chmod(path.join(bin, 'sh'), 0o755);

const at = (root, name) => path.join(root, name);
async function companion(root, name, skills, { team = null, pairs = null } = {}) {
  const memory = path.join(at(root, name), 'ai-memory'); await mkdir(memory, { recursive: true });
  const put = (file, text) => writeFile(path.join(memory, file), `${text}\n\n[fin de ${file}]\n`);
  await put('VERSION.md', '# Version\n\n| Champ | Valeur |\n|---|---|\n| Version courante | 0.58.0 |'); await put('operational-state.md', '# État'); await put('mistakes.md', '# Erreurs'); await put('objectives.md', '# Objectifs'); await put('principles.md', '# Principes'); await put('learned-rules.md', '# Règles');
  await put('capabilities.md', `# Capacités\n\n### Grades actuels\n\n${skills.map(([s, g], i) => `Compétence : C0${i + 1} : ${s} · Grade : ${g} · Depuis le : 01/12/2026 · Accordé par : JC`).join('\n')}`);
  if (team) await put('equipe.md', `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n${team.map(m => `| ${m} | ${m}, ${at(root, m)} | report.md | oui |`).join('\n')}`);
  if (pairs) await put('paire.md', `# Paires\n\n## Mes paires\n| Collègue | Son projet | Ce qu'il m'adresse | Mon rôle | Chantier | Relais | Depuis le |\n|---|---|---|---|---|---|---|\n${pairs.map(([m, role]) => `| ${m} | ${m}, ${at(root, m)} | ${at(root, m)}/handoff/${name}/ | ${role} | aucun | aucun | 01/12/2026 |`).join('\n')}`);
}
const p2 = n => String(n).padStart(2, '0'), ago = days => { const d = new Date(Date.now() - days * 86400000); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`; };
async function drop(from, to, days, name, text) { const dir = path.join(at(studio, from), 'handoff', to); await mkdir(dir, { recursive: true }); const file = path.join(dir, `${ago(days)}_${name}.md`); await writeFile(file, text); return file; }

const team = ['Damien', 'Alice', 'Bruno', 'Chloé', 'David', 'Emma'];
await companion(studio, 'Vincent', [['Coordination', 'senior'], ['Suivi des clients', 'medior']], { team, pairs: [['Damien', 'pilote'], ['Alice', 'pilote'], ['Bruno', 'pilote'], ['Emma', 'pilote']] });
await companion(studio, 'Damien', [['Site web', 'senior'], ['Référencement', 'medior'], ['Images', 'junior']], { pairs: [['Vincent', 'exécutant']] });
await companion(studio, 'Alice', [['Rédaction', 'expert'], ['Relecture', 'senior']], { pairs: [['Vincent', 'exécutant']] });
await companion(studio, 'Bruno', [['Compta', 'medior']], { pairs: [['Vincent', 'exécutant']] });
await companion(studio, 'Chloé', [['Support client', 'junior']]);
await companion(studio, 'David', [['Veille', 'stagiaire']], { pairs: [['Hugo', 'exécutant']] });
await companion(studio, 'Emma', [['Agenda', 'medior']], { pairs: [['Vincent', 'exécutant']] });
await companion(studio, 'Hugo', [['Études', 'medior']], { pairs: [['David', 'pilote']] });
await companion(client, 'Zoé', [['Devis', 'junior']]); await companion(client, 'Yann', [['Planning', 'medior']]);

const plan = (step, total) => `\nPlan : Refonte du site\nÉtape : ${step} sur ${total}\n## Le plan\n1. Alice : les textes validés\n2. Damien : la maquette\n3. Damien : la mise en ligne\n`;
await drop('Vincent', 'Damien', 14, '16-demande-formulaire', '# 16 · Demande : formulaire de contact\nMission : 16\n'); await drop('Damien', 'Vincent', 13, '16-reponse-formulaire', '# 16 · Réponse : formulaire de contact en place\nMission : 16\n');
await drop('Vincent', 'Damien', 1, '18-demande-maquette', `# 18 · Demande : maquette de la page d’accueil\nMission : 18\n${plan(2, 3)}\n## But\nUne page claire.\n`);
await drop('Vincent', 'Damien', 2, '17-demande-vitesse', '# 17 · Demande : vitesse des pages\nMission : 17\n');
await drop('Vincent', 'Alice', 9, '04-demande-lettre', '# 04 · Demande : lettre de janvier\nMission : 04\n');
await drop('Vincent', 'Alice', 6, '03-demande-close', '# 03 · Demande : déjà finie\n'); await drop('Alice', 'Vincent', 5, '03-reponse-close', '# 03 · Réponse\n'); await drop('Vincent', 'Alice', 4, '03-revue-close', '# 03 · Revue\nMission : 03\nVerdict : accepté\n');
await drop('Vincent', 'Bruno', 3, '07-demande-factures', '# 07 · Demande : factures en retard\nMission : 07\n'); await drop('Bruno', 'Vincent', 2, '07-reponse-factures', '# 07 · Réponse : quatre relances prêtes\nMission : 07\n');
await drop('Vincent', 'Bruno', 1, '07-revue-factures', '# 07 · Revue : quatre relances prêtes\nMission : 07\nVerdict : décision opérateur nécessaire\n\nFaut-il relancer aussi le client qui a promis de payer vendredi ?\n');
await drop('Hugo', 'David', 1, '01-demande-veille', '# 01 · Demande : veille des concurrents\nMission : 01\n');
// Ni tournée ni réunion automatiques : elles ouvriraient le terminal de Vincent pendant l'essai.
const off = Object.fromEntries([agentDisplayKey(at(studio, 'Vincent')), at(studio, 'Vincent').toLowerCase()].map(k => [k, { enabled: false }]));
await mkdir(path.dirname(config), { recursive: true }); await writeFile(config, JSON.stringify({ roots: [studio], preferredTool: 'claude', pilotRounds: off, teamMeetings: off }));
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, SHELL: path.join(bin, 'sh') });

const { page, browser, server, errors } = await import('./emulate.mjs');
const shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const shot = async name => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n').slice(0, process.env.DETAIL ? 30 : 1).join('\n')); process.exitCode = 1; if (shots) await page.screenshot({ path: path.join(shots, `echec-${label.slice(0, 20).replace(/\W+/g, '-')}.png`) }); } };
const need = (value, what) => { if (!value) throw Error(what); }, side = () => page.textContent('.team-side'), stage = () => page.textContent('.team-stage');
const go = name => page.locator('#navigation button', { hasText: name }).click(), act = text => page.locator('.team-side .team-act', { hasText: text }).first();
const received = async name => { for (let i = 0; i < 80; i++) { const t = await readFile(path.join(home, `recu-${name}.txt`), 'utf8').catch(() => ''); if (t) return t; await page.waitForTimeout(100); } throw Error(`${name} n’a rien reçu`); };
const quiet = async () => {
  for (const s of await page.evaluate(() => window.aiosTerminal.runningSessions())) await page.evaluate(id => window.aios.terminalStop(id), s.id);
  for (let i = 0; i < 80 && await page.evaluate(() => window.aiosTerminal.runningSessions().length); i++) await page.waitForTimeout(100);
  for (const n of [...team, 'responsable-qualite', 'Vincent', 'Hugo', 'Zoé']) await rm(path.join(home, `recu-${n}.txt`), { force: true });
};
const reload = () => page.evaluate(async () => { while (busy) await new Promise(r => setTimeout(r, 20)); await load(); }), home_ = async () => { while (await page.locator('.team-side .is-back').count()) await page.locator('.team-side .is-back').first().click(); };
const fits = async what => { const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); need(w[0] <= w[1], `${what} : la page déborde (${w})`); };
await page.emulateMedia({ reducedMotion: 'reduce' }); page.setDefaultTimeout(8000); await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForSelector('#office .office-root', { timeout: 20000 });

await step('Missions : chaque dossier est chez celui qui doit avancer, les closes ont disparu', async () => {
  await go('Missions'); await page.waitForSelector('.team-missions'); const t = await stage(), s = await side();
  need(s.includes('6 missions ouvertes'), s.slice(0, 80)); need(!t.includes('déjà finie') && s.indexOf('déjà finie') > s.indexOf('Missions terminées'), 'mission close parmi les ouvertes'); need(t.includes('Vincent doit répondre') && t.includes('Tu dois répondre'), 'zones absentes');
  need(await page.locator('.team-folder').count() === 6, `${await page.locator('.team-folder').count()} dossiers`); await shot('1-missions'); await fits('Missions');
});
await step('ouvrir la mission 16 montre ses actions sans défiler, et la relance part chez Vincent', async () => {
  await page.locator('.team-row', { hasText: 'formulaire' }).click(); const s = await side(); need(s.includes('C’est à Vincent d’avancer') && s.includes('Rien n’a bougé depuis 13 jours'), s);
  const box = await act('Relancer Vincent').boundingBox(), stop = await act('Arrêter la mission').boundingBox(); need(box && stop && stop.y + stop.height < 900, 'il faut défiler pour agir'); await shot('2-mission-16');
  await act('Relancer Vincent').click(); const t = await received('Vincent'); need(/16/.test(t) && /Damien/.test(t), t.slice(0, 200)); await shot('2b-relance'); await quiet();
});
await step('arrêter demande une confirmation, puis part chez celui qui conduit', async () => {
  await go('Missions'); await act('Arrêter la mission').click(); need((await side()).includes('Rien n’est effacé'), 'pas de confirmation'); need(!(await page.evaluate(() => window.aiosTerminal.runningSessions().length)), 'parti sans confirmation');
  await act('Confirmer').click(); need(/abandon/i.test(await received('Vincent')), 'abandon absent'); await quiet();
  await drop('Vincent', 'Damien', 0, '16-complement-abandon', '# 16 · Complément : mission abandonnée\nMission : 16\n'); await reload(); await go('Missions'); need(!(await stage()).includes('formulaire') && await page.locator('.team-folder').count() === 5, 'la mission arrêtée reste affichée');
});
await step('répondre à une question montre la question et envoie mes mots', async () => {
  await home_(); await page.locator('.team-row', { hasText: 'relances' }).click(); await page.waitForFunction(() => document.querySelector('.team-question')?.textContent.includes('promis de payer')); await shot('3-repondre');
  await page.locator('.team-side textarea').fill('Non, attends lundi.'); await reload(); need(await page.locator('.team-side textarea').inputValue() === 'Non, attends lundi.', 'saisie perdue à la relecture');
  await act('Répondre à Vincent').click(); { const t = await received('Vincent'); need(t.includes('Non, attends lundi.'), `réponse absente : ${t.slice(0, 300)}`); }; await quiet();
});
await step('un plan montre son étape', async () => { await go('Missions'); await home_(); await page.locator('.team-row', { hasText: 'maquette' }).click(); const s = await side(); need(s.includes('Étape 2 sur 3 · Refonte du site') && await page.locator('.team-plan li').count() === 4, s); await shot('4-plan'); });
const compose = async (who, text) => { await go('Missions'); await home_(); await act('Nouvelle mission').click(); await page.locator('.team-side select').selectOption({ label: who }); await page.locator('.team-side textarea').fill(text); };
await step('nouvelle mission, agent déjà en paire : seul le terminal de Vincent s’ouvre', async () => {
  await compose('Emma', 'Prépare l’agenda de janvier.'); await shot('5-nouvelle'); await act('Envoyer à Vincent').click(); const t = await received('Vincent');
  need(t.includes('Prépare l’agenda de janvier.') && t.includes('J\'approuve ce plan une seule fois') && !t.includes('Mes paires'), 'demande'); need(await page.evaluate(() => window.aiosTerminal.runningSessions().length) === 1, 'un seul terminal attendu'); await quiet();
});
await step('nouvelle mission, paire à créer ou autre pilote : toujours Vincent, et la paire est dictée aux deux', async () => {
  for (const who of ['Chloé', 'David']) {
    await compose(who, 'Range la boîte de réception.'); need((await side()).includes('ne sont pas encore en paire'), 'limite non dite'); if (who === 'Chloé') await shot('6-sans-paire'); await act('Envoyer à Vincent').click();
    need((await received('Vincent')).includes(`handoff/Vincent/ | pilote |`), 'côté Vincent'); need((await received(who)).includes(`handoff/${who}/ | exécutant |`), `côté ${who}`); await go('Missions'); need((await side()).includes('Demande envoyée'), await side()); await quiet();
  }
});
await step('terminal déjà ouvert : la demande y est écrite, sans la touche Entrée', async () => {
  await page.evaluate(async p => { const r = await window.aios.openClaude(p); if (!r.ok) throw Error(r.error); await window.aiosTerminal.open(r.session); }, at(studio, 'Vincent')); await compose('Emma', 'Range les photos.'); need((await side()).includes('tu l’enverras avec Entrée'), await side()); await shot('6b-terminal-ouvert');
  await act('Envoyer à Vincent').click(); await go('Missions'); need((await side()).includes('Appuie sur Entrée dans ce terminal'), await side());
  const s = (await page.evaluate(() => window.aiosTerminal.runningSessions())), state = await page.evaluate(id => window.aios.terminalState(id), s[0].id); need(s.length === 1 && state.output.includes('Range les photos.'), 'demande absente du terminal'); await quiet();
});
await step('Coordination : l’organigramme, l’opérateur en haut', async () => {
  await go('Coordination'); await page.waitForSelector('.team-org'); const t = await stage(); need(t.indexOf('Toi') < t.indexOf('Vincent') && t.includes('Chloé') && t.includes('Hugo'), t); await shot('7-coordination'); await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await shot('7b-clair'); await page.evaluate(() => go('missions')); await shot('1b-clair'); await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; go('coordination'); }); await fits('Coordination');
  await page.locator('.team-members .team-who', { hasText: 'Damien' }).click(); const s = await side(); need(s.includes('Référencement') && s.includes('Dans l’équipe de Vincent'), s); await shot('8-membre'); await act('Voir ses missions').click(); need((await side()).includes('Confier une mission à Damien'), 'missions du membre');
});
// Un plan mené jusqu'au bout : le faux Responsable qualité rend son avis, Vincent est réveillé, le livrable s'ouvre.
const badge = () => page.locator('#navigation .nav-news').textContent({ timeout: 500 }).catch(() => '');
const ended = async (from, to, name, text, clos = '') => { const f = `${ago(0)}_${name}.md`, dir = path.join(at(studio, from), 'handoff', to, clos); await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, f), `${text}\n[fin de ${f}]\n`); };
await step('plan : la relecture du Responsable qualité part seule, puis Vincent reçoit l’avis', async () => {
  await go('Missions'); await home_(); const before = +await badge(); need(before === 0, `pastille au départ : ${before}`);
  await page.locator('.team-row', { hasText: 'maquette' }).click(); need(await act('Transmettre la relecture finale à Vincent').count(), 'règle à transmettre absente'); await shot('4b-regle');
  await act('Transmettre la relecture').click(); need((await received('Vincent')).includes('livrables/relecture/'), 'règle absente'); await quiet();
  await ended('Vincent', 'Alice', '20-demande-textes', `# 20 · Demande : textes\n${plan(1, 3)}`, '_clos'); await ended('Vincent', 'Alice', '20-revue-textes', '# 20\nVerdict : accepté', '_clos');
  await ended('Vincent', 'Damien', '18-revue-maquette', '# 18\nVerdict : accepté'); await ended('Vincent', 'Damien', '21-demande-ligne', `# 21 · Demande : mise en ligne\n${plan(3, 3)}`); await page.waitForTimeout(1100); await ended('Damien', 'Vincent', '21-reponse-ligne', '# 21 · Réponse : en ligne'); await page.waitForTimeout(1100);
  const f = `${ago(0)}_refonte.md`, dir = path.join(at(studio, 'Vincent'), 'livrables', 'relecture'); await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, '..', 'refonte.md'), '# La refonte, en entier\n'); await writeFile(path.join(dir, f), `Plan : Refonte du site\nÉtape : 3 sur 3\nMoment : livrable\nÀ relire : livrables/refonte.md\n## Demande de départ\nUn site.\n[fin de ${f}]\n`);
  await page.evaluate(async p => { const r = await window.aios.openClaude(p); await window.aiosTerminal.open(r.session, { background: true }); }, at(studio, 'Vincent')); await reload(); await quiet(); await reload(); await page.evaluate(() => autoReviews());
  const asked = await received('responsable-qualite'), target = /dans : (.+\.md)/.exec(asked)[1]; need(asked.includes('livrables/refonte.md') || asked.includes('refonte.md'), asked); await reload(); await go('Missions'); await home_(); await page.locator('.team-row', { hasText: 'en ligne' }).click(); need((await side()).includes('Le Responsable qualité relit.') && !await act('Relancer').count(), await side()); await shot('4c-relecture'); await page.evaluate(() => { go('office'); officeFocus = QUALITY_FOCUS; renderOffice(); }); await shot('4d-plateau');
  // Sur le Plateau, Vincent est assis à la table du Responsable qualité le temps de la relecture, même avec son terminal ouvert.
  await go('Plateau'); const seat = () => page.locator('.office-pilot').evaluate(n => n._goal.join()), said = () => page.locator('.office-quality .office-talk').textContent();
  need(await seat() === '17.85,15.7', `Vincent est resté en ${await seat()}`); need(await said() === 'Je relis ton plan. En entier.', await said()); await page.locator('.office-pilot').click(); need((await page.textContent('.office-side')).includes('Chez le Responsable qualité'), 'volet'); await shot('4f-chez-le-responsable-qualite');
  await writeFile(target, `Verdict : à corriger\nAvis : La refonte répond à ta demande. Un délai différait entre deux étapes, il est corrigé.\n[fin de ${path.basename(target)}]\n`); await reload(); need(await seat() === '13.6,0.95', `Vincent n’est pas rentré : ${await seat()}`); await shot('4g-retour-au-bureau'); await page.evaluate(() => autoReviews()); const t = await received('Vincent'); need(t.includes('Corrige une seule fois') && t.includes('mission 21') && t.includes('livrables/**'), t.slice(0, 600)); await quiet();
});
await step('plan terminé : une pastille, et le livrable s’ouvre depuis Missions', async () => {
  await page.waitForTimeout(1100); await ended('Vincent', 'Damien', '21-revue-ligne', '# 21\nPlan : Refonte du site\nLivrable : livrables/refonte.md\nVerdict : accepté'); await ended('Vincent', 'Damien', '17-revue-vitesse', '# 17\nVerdict : accepté'); await ended('Damien', 'Vincent', '17-reponse-vitesse', '# 17 · Réponse : deux fois plus vite'); await reload();
  need(await badge() === '2', `pastille : ${await badge()}`); await go('Missions'); await home_(); await shot('4e-pastille'); await page.locator('.team-row', { hasText: 'Refonte du site' }).first().click(); const s = await side(); need(s.includes('Avis du Responsable qualité') && s.includes('Un délai différait'), s); need(await badge() === '1', 'pastille après ouverture'); await shot('4f-livrable');
  await act('Lire le livrable').click(); await page.waitForFunction(() => document.querySelector('#sourceText').textContent.includes('La refonte, en entier')); await page.locator('#close').click();
  await home_(); await page.locator('.team-row', { hasText: 'vitesse' }).click(); need(await badge() === '', 'pastille encore là'); await act('Lire la réponse de Damien').click(); await page.waitForFunction(() => document.querySelector('#sourceText').textContent.includes('deux fois plus vite')); await page.locator('#close').click(); await reload(); await page.reload(); await page.waitForSelector('#office .office-root', { timeout: 20000 }); await page.waitForTimeout(500); need(await badge() === '', 'pastille revenue'); await go('Missions');
});
await step('voix : une phrase par nouveauté, coupée d’un clic, et la dictée n’est pas interrompue', async () => {
  await page.evaluate(() => { window.dit = []; window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true }); Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [{ name: 'Hortense', lang: 'fr-FR', localService: true }], cancel() { window.coupe = true; }, speak(u) { window.dit.push(u.text); setTimeout(() => u.onend(), 20); } } }); });
  await reload(); await go('Missions'); await home_(); await act('Nouvelle mission').click(); need((await side()).includes('Windows + H'), 'consigne de dictée absente'); const area = page.locator('.team-side textarea'); await area.focus(); await shot('9b-dicter');
  await page.evaluate(() => { window.champ = document.activeElement; }); await page.keyboard.insertText('Prépare le '); await ended('Vincent', 'Emma', '30-revue-agenda', '# 30\nVerdict : accepté'); await ended('Emma', 'Vincent', '30-reponse-agenda', '# 30 · Réponse : agenda rangé'); await reload();
  need(await page.evaluate(() => document.activeElement === window.champ && window.champ.isConnected), 'champ remplacé pendant la dictée'); need(!(await page.evaluate(() => window.dit.length)), 'AIOS parle pendant la dictée'); await page.keyboard.insertText('bilan.'); need(await area.inputValue() === 'Prépare le bilan.', await area.inputValue());
  await page.locator('.team-side select').focus(); await reload(); for (let i = 0; i < 60 && !await page.evaluate(() => window.dit.length); i++) await page.waitForTimeout(100); const said = await page.evaluate(() => window.dit); need(said.length === 1 && said[0].includes('Vincent a terminé une mission avec Emma'), JSON.stringify(said)); need(await area.inputValue() === 'Prépare le bilan.', 'texte dicté perdu'); need(await badge() === '1', 'affichage pas rattrapé');
  await page.locator('#headerVoice').click(); need(await page.evaluate(() => window.coupe && localStorage.getItem('aios-voice') === 'off'), 'voix pas coupée'); await shot('9c-voix-coupee'); await page.locator('#headerVoice').click(); await home_();
});
await step('voix : choisie dans les Réglages, écoutée d’un clic, gardée ensuite', async () => {
  await page.evaluate(() => { const names = ['Hortense', 'Julie', 'Paul'].map(n => ({ name: `Microsoft ${n} - French (France)`, lang: 'fr-FR', localService: true })); window.speechSynthesis.getVoices = () => [...names, { name: 'En ligne', lang: 'fr-FR', localService: false }]; window.speechSynthesis.speak = u => { window.dit.push(`${u.voice.name}|${u.text}`); setTimeout(() => u.onend(), 20); }; window.dit = []; go('settings'); });
  const pick = page.locator('#voicePick'), labels = await pick.locator('option').allTextContents(); need(labels.join() === 'Par défaut (Hortense),Hortense,Julie,Paul', labels.join());
  await pick.selectOption({ label: 'Paul' }); need((await page.textContent('#settings')).includes('Voix enregistrée.'), 'pas de retour'); await page.locator('#voiceListen').click(); const said = await page.evaluate(() => window.dit); need(said.length === 1 && said[0].startsWith('Microsoft Paul') && said[0].includes('voici ma voix'), JSON.stringify(said));
  await page.locator('#voicePick').scrollIntoViewIfNeeded(); await shot('9d-choix-voix'); await page.evaluate(() => { go('missions'); go('settings'); }); need(await pick.inputValue() === 'Microsoft Paul - French (France)', 'choix oublié');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); await fits('Réglages'); await shot('9e-telephone-voix'); await page.setViewportSize({ width: 1440, height: 900 }); await go('Missions');
});
await step('petit écran : rien ne déborde', async () => { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await fits('Missions'); await shot('9-telephone-missions'); await page.evaluate(() => go('coordination')); await page.waitForTimeout(300); await fits('Coordination'); await shot('10-telephone-coordination'); await page.setViewportSize({ width: 1440, height: 900 }); });
await step('deux départements : l’agent sans responsable ne reçoit rien', async () => {
  const c = JSON.parse(await readFile(config, 'utf8').catch(() => '{}')); await writeFile(config, JSON.stringify({ ...c, roots: [studio, client], preferredTool: 'claude' })); await page.reload(); await page.waitForSelector('#office .office-root', { timeout: 20000 });
  await compose('Zoé', 'Un devis'); need((await side()).includes('Aucun responsable ne suit Zoé'), await side()); need(!await act('Envoyer').count(), 'envoi possible'); await shot('11-sans-responsable'); await go('Coordination'); await shot('12-deux-departements');
});
await step('en anglais : aucun texte français dans les deux vues', async () => {
  const c = JSON.parse(await readFile(config, 'utf8')); await writeFile(config, JSON.stringify({ ...c, language: 'en' })); await page.evaluate(() => localStorage.setItem('aios-language', 'en')); await page.reload(); await page.waitForSelector('#office .office-root', { timeout: 20000 });
  const french = / (le|la|les|des|une|est|chez|pour|dans|qui|depuis|pas|ses|ton|tu|sur|aux?|et) |[’' ]a bougé|é(e|s)?\b|Aucun|Étape/i, own = /finie|Études|Rédaction|Référencement|Chloé|Zoé|formulaire|maquette|relances|lettre|vitesse|veille|Relecture|Suivi|Refonte|textes|mise en ligne/;
  const scan = async what => { const bad = (await page.evaluate(() => { const out = [], w = document.createTreeWalker(document.querySelector('#planned'), NodeFilter.SHOW_TEXT); while (w.nextNode()) if (!w.currentNode.parentElement.closest('pre,textarea,style,title,.team-opinion')) out.push(w.currentNode.nodeValue); for (const e of document.querySelectorAll('#planned [title],#planned [placeholder],#planned [aria-label]')) out.push(e.title, e.placeholder || '', e.getAttribute('aria-label') || ''); return out; })).filter(t => french.test(t) && !own.test(t)); need(!bad.length, `${what} : ${[...new Set(bad)].join(' | ')}`); };
  await page.evaluate(() => go('missions')); await shot('13-anglais'); await scan('Missions');
  for (const w of ['Refonte du site', 'relances', 'lettre', 'vitesse']) { await page.locator('.team-row', { hasText: w }).first().click(); await page.waitForTimeout(300); await scan(w); await page.locator('.team-side .is-back').click(); }
  await page.locator('.team-side .team-act.is-main').first().click(); await scan('nouvelle'); for (const who of ['Emma', 'Chloé', 'Zoé']) { await page.locator('.team-side select').selectOption({ label: who }); await scan(`nouvelle pour ${who}`); }
  await page.evaluate(() => go('coordination')); await scan('Coordination'); await page.locator('.team-members .team-who', { hasText: 'Damien' }).click(); await scan('membre');
});
need(!errors?.length, `erreurs de page : ${errors}`);
await browser.close(); server.close(); await rm(home, { recursive: true, force: true }); process.exit();
