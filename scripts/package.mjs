import { packager } from '@electron/packager';
import { readFile } from 'node:fs/promises';
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const outputs = await packager({
  dir: '.', out: `dist/v${version}`, name: 'Compagnon-AIOS', platform: 'win32', arch: 'x64',
  overwrite: false, prune: true,
  ignore: [/^\/(?:\.git|\.local|dist|docs|scripts)(?:\/|$)/, /^\/config\.local\.json$/, /^\/.*\.log$/, /^\/lib\.test\.mjs$/],
  executableName: 'Compagnon-AIOS', appVersion: version,
  win32metadata: { ProductName: 'Compagnon AIOS', FileDescription: 'Supervision locale en lecture seule' }
});
console.log(outputs.join('\n'));
