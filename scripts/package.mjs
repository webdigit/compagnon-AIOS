import { packager } from '@electron/packager';
import { readFile } from 'node:fs/promises';
import './terminal-assets.mjs';
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const outputs = await packager({
  dir: '.', out: `dist/v${version}`, name: 'Compagnon-AIOS', platform: 'win32', arch: 'x64',
  overwrite: false, prune: true,
  asar: { unpack: '**/node_modules/node-pty/**' },
  ignore: [/^\/(?:\.git|\.local|dist|docs|scripts|app-claude|assets)(?:\/|$)/, /^\/config\.local\.json$/, /^\/.*\.log$/, /^\/.*\.test\.mjs$/],
  executableName: 'Compagnon-AIOS', appVersion: version, icon: 'assets/compagnon-aios.ico',
  win32metadata: { ProductName: 'Compagnon AIOS', FileDescription: 'Supervision locale en lecture seule' }
});
console.log(outputs.join('\n'));
console.warn('PROTOTYPE NON SIGNÉ : cette génération ne valide pas la distribution Windows. Voir docs/DISTRIBUTION-WINDOWS.md avant toute publication.');
