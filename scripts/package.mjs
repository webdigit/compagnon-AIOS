import { packager } from '@electron/packager';
const outputs = await packager({
  dir: '.', out: 'dist', name: 'Compagnon-AIOS', platform: 'win32', arch: 'x64',
  overwrite: true, prune: true,
  ignore: [/^\/(?:\.git|\.local|dist|docs|scripts)(?:\/|$)/, /^\/config\.local\.json$/, /^\/.*\.log$/, /^\/lib\.test\.mjs$/],
  executableName: 'Compagnon-AIOS', appVersion: '0.1.0',
  win32metadata: { ProductName: 'Compagnon AIOS', FileDescription: 'Supervision locale en lecture seule' }
});
console.log(outputs.join('\n'));
