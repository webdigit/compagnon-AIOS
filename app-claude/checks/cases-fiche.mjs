// Les trois cases de la fiche du Plateau, dans Chromium, quand l'agent garde des accords donnés sur un ordinateur
// d'un autre système (chemins Windows lus sur un Mac, disque partagé) : le clic coche, le second clic décoche.
// Usage : node checks/cases-fiche.mjs [capture.png]
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const home = await mkdtemp(path.join(os.tmpdir(), 'aios-cases-')), root = path.join(home, 'Claude'), alice = path.join(root, 'Alice'), vincent = path.join(root, 'Vincent');
for (const a of [alice, vincent]) { await mkdir(path.join(a, 'ai-memory', 'decisions-operateur-aios'), { recursive: true }); await writeFile(path.join(a, 'ai-memory', 'VERSION.md'), '# Version\n\nVersion courante : 0.59.0\n\n[fin de VERSION.md]\n'); }
await writeFile(path.join(vincent, 'ai-memory', 'equipe.md'), `# Équipe\n\n## Les membres\n| Membre | Projet | Rapport | Décisions |\n|---|---|---|---|\n| Alice | Alice, ${alice} | report.md | non |\n\n[fin de equipe.md]\n`);
const old = { schema: 'compagnon-aios.pilot-maintenance.v1', status: 'granted', id: 'essai', pilot: 'Vincent', pilotPath: 'G:\\Mon Drive\\Vincent', member: 'Alice', memberPath: 'G:\\Mon Drive\\Alice', at: '2026-12-19T12:27:00.000Z', operator: 'jc', recordedBy: 'AIOS' };
for (const a of [alice, vincent]) await writeFile(path.join(a, 'ai-memory', 'decisions-operateur-aios', 'maintenance-pilote-2026-12-19T122700-abcdef12.json'), JSON.stringify(old));
Object.assign(process.env, { AIOS_TEST_HOME: home, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), SHELL: '/bin/sh' });

const { page, browser, server, errors } = await import('./emulate.mjs');
const step = async (label, fn) => { try { await fn(); console.log('ok   ', label); } catch (e) { console.log('ÉCHEC', label, '-', e.message.split('\n')[0]); process.exitCode = 1; } };
await page.waitForSelector('#office .office-root', { timeout: 20000 });
await page.evaluate(p => { officeFocus = p; renderOffice(); }, alice);
const box = kind => `.office-side input[data-accord="${kind}"]`;
const click = async (kind, checked) => {
  await page.click(box(kind)); await page.waitForFunction(() => /C’est fait/.test(document.querySelector('.office-side').textContent), null, { timeout: 10000 });
  await page.waitForFunction(([s, want]) => { const i = document.querySelector(s); return !i.disabled && i.checked === want; }, [box(kind), checked], { timeout: 10000 });
};
await step('anciens accords lus sans erreur', async () => { const issues = await page.evaluate(() => snapshot.agents.flatMap(a => a.issues).filter(i => /maintenance/.test(i))); if (issues.length) throw Error(issues.join(' | ')); });
for (const kind of ['maintenance', 'practices', 'update']) await step(`${kind} : le clic coche la case`, () => click(kind, true));
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
await step('les trois cases restent cochées après une relecture', async () => { await page.click('#refresh'); await page.waitForTimeout(1500); if (await page.locator('.office-side input[data-accord]:checked').count() !== 3) throw Error('case décochée'); });
await step('un second clic décoche', () => click('update', false));
if (errors.length) console.log('Erreurs de page :', errors.slice(0, 5));
await browser.close(); server.close(); process.exit();
