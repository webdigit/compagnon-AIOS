// Essai dans Chromium, avec des compagnons fictifs : ajouter un agent à l'équipe d'un pilote depuis Coordination, l'en retirer.
// node app-claude/checks/equipe.mjs [dossier-de-captures]
import { mkdtemp, mkdir, writeFile, chmod, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { agentDisplayKey } from '../../config.mjs';

const home = await mkdtemp(path.join(os.tmpdir(), 'aios-equipe-')), bin = path.join(home, 'bin'), studio = path.join(home, 'Claude'), config = path.join(home, '.config', 'Compagnon-AIOS', 'config.local.json'), at = n => path.join(studio, n);
await mkdir(bin, { recursive: true });
await writeFile(path.join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; exit 0; fi\nprintf '%s' "$*" > "${home}/recu-$(basename "$PWD").txt"\necho pret\nwhile read line; do echo "recu: $line"; done\n`); await chmod(path.join(bin, 'claude'), 0o755);
await writeFile(path.join(bin, 'sh'), '#!/bin/sh\ncase "$1" in -l|-i) shift;; -lc) shift; set -- -c "$@";; esac\nexec /bin/sh "$@"\n'); await chmod(path.join(bin, 'sh'), 0o755);
const put = (name, file, text) => writeFile(path.join(at(name), 'ai-memory', file), `${text}\n\n[fin de ${file}]\n`);
const team = names => put('Vincent', 'equipe.md', `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions | Ce qu'il m'adresse |\n|---|---|---|---|---|\n${names.map(m => `| ${m} | ${m}, ${at(m)} | report.md | oui | ${at(m)}/handoff/Vincent/ |`).join('\n')}`);
for (const [name, skill] of [['Vincent', 'Coordination'], ['Alice', 'Rédaction'], ['Bruno', 'Compta'], ['Hugo', 'Études']]) {
  await mkdir(path.join(at(name), 'ai-memory'), { recursive: true });
  for (const [f, t] of [['VERSION.md', 'Version courante : 0.59.0'], ['operational-state.md', '# État'], ['mistakes.md', '# Erreurs'], ['objectives.md', '# Objectifs'], ['principles.md', '# Principes'], ['learned-rules.md', '# Règles'], ['capabilities.md', `# Capacités\n\n### Grades actuels\n\nCompétence : C01 : ${skill} · Grade : medior · Depuis le : 01/12/2026 · Accordé par : JC`]]) await put(name, f, t);
}
await team(['Alice', 'Bruno']);
const off = Object.fromEntries([agentDisplayKey(at('Vincent')), at('Vincent').toLowerCase()].map(k => [k, { enabled: false }]));
await mkdir(path.dirname(config), { recursive: true }); await writeFile(config, JSON.stringify({ roots: [studio], preferredTool: 'claude', pilotRounds: off, teamMeetings: off }));
Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, AIOS_TEST_HOME: home, SHELL: path.join(bin, 'sh') });

const { page, browser, server, errors } = await import('./emulate.mjs');
const shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const shot = async name => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; await shot('echec'); } };
const need = (value, what) => { if (!value) throw Error(what); }, side = () => page.textContent('.team-side'), act = text => page.locator('.team-side .team-act', { hasText: text }).first();
const received = async name => { for (let i = 0; i < 80; i++) { const t = await readFile(path.join(home, `recu-${name}.txt`), 'utf8').catch(() => ''); if (t) return t; await page.waitForTimeout(100); } throw Error(`${name} n’a rien reçu`); };
const quiet = async () => { for (const s of await page.evaluate(() => window.aiosTerminal.runningSessions())) await page.evaluate(id => window.aios.terminalStop(id), s.id); for (let i = 0; i < 80 && await page.evaluate(() => window.aiosTerminal.runningSessions().length); i++) await page.waitForTimeout(100); for (const n of ['Vincent', 'Alice', 'Bruno', 'Hugo']) await rm(path.join(home, `recu-${n}.txt`), { force: true }); };
const reload = () => page.evaluate(async () => { while (busy) await new Promise(r => setTimeout(r, 20)); await load(); });
const open = async name => { await page.locator('#navigation button', { hasText: 'Coordination' }).click(); await page.evaluate(() => teamSelect({})); await page.locator('.team-stage .team-who', { hasText: name }).first().click(); };
const receipts = async name => Promise.all((await readdir(path.join(at(name), 'ai-memory', 'decisions-operateur-aios')).catch(() => [])).filter(f => f.endsWith('.json')).map(async f => JSON.parse(await readFile(path.join(at(name), 'ai-memory', 'decisions-operateur-aios', f), 'utf8'))));
await page.emulateMedia({ reducedMotion: 'reduce' }); page.setDefaultTimeout(8000); await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForSelector('#office .office-root', { timeout: 20000 });

await step('ajouter : une demande chez Vincent, une chez Hugo', async () => {
  await open('Hugo'); await shot('1-ajouter'); await act('Ajouter à l’équipe de Vincent').click();
  const v = await received('Vincent'), h = await received('Hugo'); need(v.includes('« Membre » : Hugo') && v.includes(`${at('Hugo')}/handoff/Vincent/`), v.slice(0, 200)); need(h.includes('« Coordonné par » : `Vincent`'), h.slice(0, 200));
  await open('Hugo'); need((await side()).includes('Demande envoyée à Vincent et à Hugo.'), await side()); need(!await act('Ajouter à l’équipe').count(), 'bouton encore là');
  await team(['Alice', 'Bruno', 'Hugo']); await quiet(); await reload(); await open('Hugo'); need((await side()).includes('Dans l’équipe de Vincent') && !(await side()).includes('Demande envoyée') && await page.locator('.team-members .team-who').count() === 3, await side()); await shot('2-ajoute');
});
await step('retirer : une confirmation, les cases sont reprises, puis les deux demandes partent', async () => {
  await page.evaluate(async ([p, m]) => { for (const kind of ['maintenance', 'update']) { const r = await window.aios.setPilotMaintenance(p, [m], 'granted', kind); if (!r.ok) throw Error(r.error); } }, [at('Vincent'), at('Hugo')]); await reload(); await page.waitForTimeout(1100);
  await open('Hugo'); await act('Retirer de l’équipe de Vincent').click(); need((await side()).includes('Rien n’est effacé') && !(await page.evaluate(() => window.aiosTerminal.runningSessions().length)), 'parti sans confirmation'); await shot('3-confirmer'); await act('Confirmer').click();
  need((await received('Vincent')).includes('Hugo sort de ton équipe'), 'Vincent'); need((await received('Hugo')).includes('« Coordonné par » : `aucun`'), 'Hugo');
  for (const who of ['Hugo', 'Vincent']) { const r = await receipts(who); need(r.filter(x => x.status === 'withdrawn').length === 2 && r.length === 4, `${who} : ${r.map(x => x.status)}`); }
  await team(['Alice', 'Bruno']); await quiet(); await reload(); await open('Hugo'); need((await side()).includes('Ajouter à l’équipe de Vincent'), await side());
});
await step('terminal de Vincent déjà ouvert : la demande y est écrite, et AIOS dit d’appuyer sur Entrée', async () => {
  await page.evaluate(async p => { const r = await window.aios.openClaude(p); if (!r.ok) throw Error(r.error); await window.aiosTerminal.open(r.session); }, at('Vincent'));
  await open('Bruno'); await act('Retirer de l’équipe').click(); await act('Confirmer').click(); await received('Bruno'); await open('Bruno'); need((await side()).includes('Le terminal de Vincent était déjà ouvert'), await side());
  const id = await page.evaluate(() => window.aiosTerminal.runningSessions().find(s => s.directory.endsWith('Vincent')).id); await page.evaluate(i => window.aios.terminalInput(i, '\r\n'), id); let said = ''; // le faux terminal n'a pas d'écho : Entrée fait relire la ligne
   for (let i = 0; i < 50 && !said.includes('Bruno sort'); i++) { await page.waitForTimeout(100); said = (await page.evaluate(i => window.aios.terminalState(i), id)).output.replace(/\s+/g, ' '); } need(said.includes('Bruno sort'), `demande absente : ${said.slice(-200)}`); await quiet();
});
await step('une demande refusée chez le compagnon se renvoie seule', async () => {
  await page.evaluate(() => { const real = window.aios.moveTeamMember; let n = 0; window.__real = window.aios; window.aios = { ...window.aios, moveTeamMember: (d, r) => ++n === 2 ? Promise.resolve({ ok: false, error: 'essai' }) : real(d, r) }; });
  await open('Hugo'); await act('Ajouter à l’équipe').click(); await received('Vincent'); await open('Hugo'); need((await side()).includes('puis arrêt'), await side()); await act('Renvoyer la demande à Hugo').click(); need((await received('Hugo')).includes('Coordonné par'), 'Hugo'); await quiet();
});
await step('aucune erreur dans la page', async () => need(!errors.length, errors.join(' | ')));
await browser.close(); server.close(); await rm(home, { recursive: true, force: true }); process.exit();
