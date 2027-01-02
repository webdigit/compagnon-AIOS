// Point d'entrée de l'app Claude installable. Remplace desktop/preload.cjs + la fenêtre Electron :
// 1. vérifie que la page tourne dans son app installée, avec l'accès complet ;
// 2. renseigne ce que Node fournirait (système, variables d'environnement, dossier personnel) ;
// 3. expose window.aios avec la même forme que preload.cjs, puis charge l'interface inchangée (public/).
import { Buffer } from 'buffer';
import { host } from './host.js';
import { createBackend } from './backend.mjs';
import { chooseDirectory } from './folder-picker.js';
import { checkAiosRelease } from './aios-release.js';
import { ensurePath } from './posix.js';

globalThis.Buffer = Buffer;
const AIOS_VERSION = __AIOS_VERSION__;
const gate = document.getElementById('aios-gate');
const say = (title, text, actions = []) => {
  gate.hidden = false;
  gate.replaceChildren();
  const box = document.createElement('div');
  const h = document.createElement('h1'); h.textContent = title;
  const p = document.createElement('p'); p.textContent = text;
  box.append(h, p);
  for (const [label, action] of actions) {
    const b = document.createElement('button'); b.textContent = label;
    b.onclick = async () => { b.disabled = true; try { await action(); } finally { b.disabled = false; } };
    box.append(b);
  }
  gate.append(box);
};

// Icône de l'app (même logo que l'exe Electron, assets/compagnon-aios-256.png).
async function appIcon() {
  const blob = await (await fetch('./icon.png')).blob();
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
}

async function installGate(desktop) {
  const state = await desktop?.install?.state().catch(() => 'unavailable');
  if (state === 'available') return say('Compagnon AIOS', 'AIOS lit vos dossiers de compagnons et ouvre un terminal : il fonctionne installé comme app, depuis l’app Claude pour ordinateur.', [['Installer comme app', async () => {
    const r = await desktop.install.request().catch(e => e.message);
    if (r === 'installed') say('Compagnon AIOS est installé', 'Ouvrez « Compagnon AIOS » depuis vos applications (menu Démarrer sous Windows, Launchpad sous macOS).');
    else if (r !== 'cancelled') say('Installation impossible', String(r));
  }]]);
  if (state === 'installed' && desktop.install.open) return say('Compagnon AIOS', 'L’app est installée sur ce poste.', [['Ouvrir l’app', () => desktop.install.open()]]);
  say('Compagnon AIOS', 'AIOS lit vos dossiers de compagnons et ouvre un terminal : il ne fonctionne qu’installé comme app. Ouvrez cette page dans l’app Claude pour ordinateur (Windows ou macOS), puis choisissez « Install as app » dans le menu de l’artifact.');
}

// L'API desktop ne donne pas les variables d'environnement : on les demande au système.
// Sous Windows, PowerShell en UTF-8 (cmd « set » sortirait les accents dans la page de code OEM).
async function readEnvironment(desktop, platform) {
  const command = platform === 'win32'
    ? 'powershell.exe -NoLogo -NoProfile -NonInteractive -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-ChildItem env: | ForEach-Object { $_.Name + \'=\' + $_.Value }"'
    : platform === 'darwin' ? '"${SHELL:-/bin/zsh}" -lc env' : '"${SHELL:-/bin/sh}" -lc env';
  let { stdout, code } = await desktop.childProcess.exec(command, { timeout: 15000 });
  if (platform === 'win32' && (code !== 0 || !/^Path=/im.test(stdout))) ({ stdout } = await desktop.childProcess.exec('set', { timeout: 10000 }));
  const env = {};
  for (const line of stdout.split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
  }
  return env;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(Error(`Chargement impossible : ${src}`));
    document.body.append(s);
  });
}

async function boot(desktop) {
  const [platform, arch, info] = await Promise.all([desktop.os.platform(), desktop.os.arch(), desktop.os.info()]);
  Object.assign(host, { desktop, platform, arch, homedir: info.homedir, tmpdir: info.tmpdir, username: info.username, hostname: info.hostname || '' });
  host.env = await readEnvironment(desktop, platform);
  // macOS et Linux : PATH complet (shell interactif, Homebrew, ~/.local/bin...) pour trouver claude, codex, node.
  if (platform !== 'win32') await ensurePath();
  const { api } = await createBackend({ copyText: text => navigator.clipboard.writeText(text) });
  window.aios = Object.freeze({ ...api, chooseDirectory: () => chooseDirectory(desktop, host) });
  gate.hidden = true;
  // Interface d'AIOS inchangée, dans l'ordre de public/index.html.
  for (const src of ['./theme.js', './i18n-en.js', './i18n.js', './vendor/xterm.js', './vendor/addon-fit.js', './terminal-panel.js', './office-view.js', './map-view.js', './team-view.js', './map-settings.js', './voice.js', './app.js']) await loadScript(src);
  checkAiosRelease(AIOS_VERSION).catch(() => {});
}

async function start() {
  const desktop = await globalThis.claude?.use?.('desktop').catch(() => null);
  if (desktop?.app?.dock) appIcon().then(icon => desktop.app.dock.setIcon(icon)).catch(() => {});
  if (!desktop?.fs) return installGate(desktop);
  const state = await desktop.permissions.state('full-access').catch(() => 'unavailable');
  const go = () => boot(desktop).catch(e => say('AIOS n’a pas pu démarrer', e.message, [['Réessayer', () => location.reload()]]));
  if (state === 'granted') return go();
  if (state === 'denied') return say('Accès refusé', 'AIOS a besoin de l’accès complet pour lire vos compagnons et ouvrir le terminal.', [['Gérer les permissions', async () => { await desktop.permissions.manage(); location.reload(); }]]);
  if (state === 'unavailable') return say('Accès complet indisponible', 'Claude n’accorde l’accès complet qu’aux apps publiées dans votre propre organisation. Si cette copie vient de quelqu’un d’autre, publiez la vôtre depuis votre compte Claude (voir le guide d’installation d’AIOS). Si l’app vient de démarrer, réessayez dans un instant.', [['Réessayer', () => location.reload()]]);
  say('Compagnon AIOS', 'AIOS va lire vos dossiers de compagnons, écrire ses reçus d’accord et ouvrir un terminal pour Claude CLI, Codex ou Gemini. Claude vous demande d’abord votre accord.', [['Autoriser et démarrer', async () => {
    const r = await desktop.permissions.request(['full-access']).catch(() => ({}));
    if (r['full-access'] === 'granted') go(); else start();
  }]]);
}

start();
