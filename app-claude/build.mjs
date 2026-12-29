// Construit app-claude/artifact/ : les fichiers à publier comme artifact Claude (voir README.md).
// Les modules d'AIOS sont regroupés tels quels ; node:* et node-pty sont remplacés par src/shims.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';

const here = new URL('./', import.meta.url), root = new URL('../', import.meta.url), out = new URL('artifact/', here);
const shim = name => new URL(`src/shims/${name}`, here).pathname;
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));

await rm(out, { recursive: true, force: true });
await mkdir(new URL('vendor/', out), { recursive: true });
await build({
  entryPoints: [new URL('src/main.js', here).pathname],
  outfile: new URL('aios-app.js', out).pathname,
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', charset: 'utf8',
  legalComments: 'eof', minify: false,
  define: { __AIOS_VERSION__: JSON.stringify(version) },
  inject: [shim('globals.js')],
  alias: {
    'node:fs/promises': shim('fs-promises.js'),
    'node:fs': shim('unsupported.js'),
    'node:path': shim('path.js'),
    'node:os': shim('os.js'),
    'node:crypto': shim('crypto.js'),
    'node:child_process': shim('child_process.js'),
    'node:util': shim('util.js'),
    'node:url': shim('url.js'),
    'node:stream': shim('unsupported.js'),
    'node:stream/promises': shim('unsupported.js'),
    'node:sqlite': shim('unsupported.js'),
    'node-pty': shim('node-pty.js')
  },
  banner: { js: `// Compagnon AIOS ${version} — app Claude installable. Fichier généré par app-claude/build.mjs depuis github.com/webdigit/compagnon-AIOS : ne pas modifier à la main.` }
});

// Interface d'AIOS inchangée (public/), avec xterm.
for (const file of ['app.js', 'terminal-panel.js', 'theme.js', 'i18n-en.js', 'i18n.js', 'office-view.js', 'map-view.js', 'team-view.js', 'map-settings.js', 'voice.js', 'style.css']) await copyFile(new URL(`public/${file}`, root), new URL(file, out));
for (const [from, to] of [['@xterm/xterm/lib/xterm.js', 'xterm.js'], ['@xterm/xterm/css/xterm.css', 'xterm.css'], ['@xterm/addon-fit/lib/addon-fit.js', 'addon-fit.js'], ['@xterm/xterm/LICENSE', 'LICENSE-xterm.txt'], ['@xterm/addon-fit/LICENSE', 'LICENSE-addon-fit.txt']])
  await copyFile(new URL(`node_modules/${from}`, here), new URL(`vendor/${to}`, out));
await copyFile(new URL('src/app-claude.css', here), new URL('app-claude.css', out));
await copyFile(new URL('assets/compagnon-aios-256.png', root), new URL('icon.png', out));

// index.html : celui d'Electron, sans sa politique de sécurité (l'artifact a la sienne) ni ses scripts,
// que main.js charge une fois window.aios prêt.
let html = await readFile(new URL('public/index.html', root), 'utf8');
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  .replace(/<script src="[^"]*"( defer)?><\/script>/g, '')
  .replace('<title>Compagnon AIOS</title>', `<title>Compagnon AIOS</title><meta name="claude:search" content="Compagnon AIOS : app de bureau qui supervise des compagnons IA (agents Claude CLI ou Codex dont la mémoire vit dans des dossiers ai-memory en Markdown). Elle liste décisions en attente, erreurs, santé de la mémoire et tâches planifiées, enregistre les accords de l'opérateur et ouvre un terminal intégré pour parler à chaque agent. Interface sombre façon console d'administration."><script type="application/json" id="claude-artifacts-manifest">{"permissions": ["full-access"]}</script>`)
  .replace('</head>', '<link rel="icon" href="./icon.png"><link rel="stylesheet" href="./app-claude.css"><script type="module" src="./aios-app.js"></script></head>')
  .replace('<body>', '<body><div id="aios-gate"><div><h1>Compagnon AIOS</h1><p>Démarrage…</p></div></div>');
if (!html.includes('aios-app.js') || html.includes('Content-Security-Policy') || /<script src="\.\/app\.js"/.test(html)) throw Error('index.html inattendu : vérifier build.mjs');
await writeFile(new URL('index.html', out), html);
console.log(`app-claude/artifact/ construit pour AIOS ${version}`);
