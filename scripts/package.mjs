import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import './terminal-assets.mjs';
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const outputs = await packager({
  dir: '.', out: `dist/v${version}`, name: 'Compagnon-AIOS', platform: 'win32', arch: 'x64',
  overwrite: false, prune: true,
  asar: { unpack: '**/node_modules/node-pty/**' },
  ignore: [/^\/(?:\.git|\.local|dist|docs|scripts|app-claude|assets|build|responsable-qualite)(?:\/|$)/, /^\/config\.local\.json$/, /^\/.*\.log$/, /^\/.*\.test\.mjs$/],
  executableName: 'Compagnon-AIOS', appVersion: version, icon: 'assets/compagnon-aios.ico',
  win32metadata: { ProductName: 'Compagnon AIOS', FileDescription: 'Supervision locale en lecture seule' }
});
// Mêmes verrous que le paquet du Store : l'exe ne sert qu'à lancer AIOS, depuis app.asar.
for (const output of outputs) await flipFuses(path.join(output, 'Compagnon-AIOS.exe'), {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true
});
console.log(outputs.join('\n'));
console.warn('PROTOTYPE NON SIGNÉ : cette génération ne valide pas la distribution Windows. Voir docs/DISTRIBUTION-WINDOWS.md avant toute publication.');
