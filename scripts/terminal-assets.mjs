import { mkdir, copyFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
await mkdir(new URL('public/vendor/', root), { recursive: true });
for (const [source, destination] of [
  ['@xterm/xterm/lib/xterm.js', 'xterm.js'], ['@xterm/xterm/css/xterm.css', 'xterm.css'],
  ['@xterm/addon-fit/lib/addon-fit.js', 'addon-fit.js'],
  ['@xterm/xterm/LICENSE', 'LICENSE-xterm'], ['@xterm/addon-fit/LICENSE', 'LICENSE-addon-fit']
]) await copyFile(new URL(`node_modules/${source}`, root), new URL(`public/vendor/${destination}`, root));
