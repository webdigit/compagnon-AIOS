// Produit la disposition (layout) d'un paquet MSIX non signé destiné au Microsoft Store,
// puis le paquet .msix lui-même si MakeAppx (Windows SDK) est présent.
// Le Store signe le paquet après soumission : aucun certificat n'est utilisé ici.
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { readFile, writeFile, rm, cp, mkdir } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import './terminal-assets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
// Règle Store : 4 nombres de 0 à 65535, le premier ne peut pas être 0, le 4e est réservé au Store (0).
// package.json 0.a.b devient 1.a.b.0 ; « packageVersion » dans .local/msix-identity.json peut l'imposer.
const [maj = 0, min = 0, pat = 0] = version.split('-')[0].split('.').map(Number);
const defaultPackageVersion = `${Math.max(1, maj)}.${min}.${pat}.0`;
const outRoot = path.join(root, 'dist', `v${version}-msix`);
const layout = path.join(outRoot, 'layout');
const exeName = 'Compagnon-AIOS.exe';

// 1. Identité du paquet : .local/msix-identity.json (ignoré par git), sinon valeurs de test.
const TEST_IDENTITY = { name: 'WEBDIGIT.CompagnonAIOS.Dev', publisher: 'CN=WEBDIGIT-DEV', publisherDisplayName: 'WEBDIGIT SRL', displayName: 'Compagnon AIOS' };
const identityFile = path.join(root, '.local', 'msix-identity.json');
let identity, testIdentity = false;
if (existsSync(identityFile)) {
  identity = { ...TEST_IDENTITY, ...JSON.parse(await readFile(identityFile, 'utf8')) };
  for (const key of ['name', 'publisher', 'publisherDisplayName']) if (!identity[key]) throw Error(`.local/msix-identity.json : champ « ${key} » manquant.`);
} else {
  identity = TEST_IDENTITY; testIdentity = true;
}
const packageVersion = identity.packageVersion || defaultPackageVersion;
if (!/^[1-9]\d{0,4}\.\d{1,5}\.\d{1,5}\.0$/.test(packageVersion) || packageVersion.split('.').some(n => Number(n) > 65535)) throw Error(`Version de paquet invalide pour le Store : ${packageVersion}`);

// 2. Application Electron empaquetée (mêmes options que scripts/package.mjs, mais sortie dédiée et écrasable).
await rm(outRoot, { recursive: true, force: true });
const [built] = await packager({
  dir: root, out: path.join(outRoot, 'build'), name: 'Compagnon-AIOS', platform: 'win32', arch: 'x64',
  overwrite: true, prune: true,
  asar: { unpack: '**/node_modules/node-pty/**' },
  ignore: [/^\/(?:\.git|\.local|dist|docs|scripts|app-claude|assets|build|responsable-qualite)(?:\/|$)/, /^\/config\.local\.json$/, /^\/.*\.log$/, /^\/.*\.test\.mjs$/],
  executableName: 'Compagnon-AIOS', appVersion: version,
  ...(existsSync(path.join(root, 'assets', 'compagnon-aios.ico')) ? { icon: path.join(root, 'assets', 'compagnon-aios.ico') } : {}),
  win32metadata: { ProductName: 'Compagnon AIOS', FileDescription: 'Supervision locale en lecture seule' }
});
// Verrouille les options de développeur d'Electron dans l'exe livré : pas de mode Node (ELECTRON_RUN_AS_NODE),
// pas de NODE_OPTIONS, pas d'inspecteur --inspect, et chargement de l'application depuis app.asar seulement.
await flipFuses(path.join(built, exeName), {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true
});
await cp(built, layout, { recursive: true });
await rm(path.join(outRoot, 'build'), { recursive: true, force: true });

// 3. Logos requis. Le dépôt n'a pas d'icône : on génère des PNG simples (à remplacer avant soumission).
function png(size) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size / 2, inner = size * 0.32;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r);
      const ring = d <= inner && d >= inner * 0.55;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      [raw[o], raw[o + 1], raw[o + 2], raw[o + 3]] = ring ? [255, 255, 255, 255] : [31, 78, 121, 255];
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const assets = path.join(layout, 'Assets');
await mkdir(assets, { recursive: true });
const logos = { 'Square44x44Logo.png': 44, 'Square150x150Logo.png': 150, 'StoreLogo.png': 50 };
const repoIcons = path.join(root, 'build', 'msix');
let generatedLogos = [];
for (const [file, size] of Object.entries(logos)) {
  const own = path.join(repoIcons, file);
  if (existsSync(own)) await cp(own, path.join(assets, file));
  else { await writeFile(path.join(assets, file), png(size)); generatedLogos.push(file); }
}
const wideLogo = existsSync(path.join(repoIcons, 'Wide310x150Logo.png'));
// Toutes les autres images de build/msix (logo large, variantes .targetsize-NN / .altform-unplated, .scale-NNN).
const extraLogos = existsSync(repoIcons) ? readdirSync(repoIcons).filter(f => f.endsWith('.png') && !(f in logos)) : [];
for (const f of extraLogos) await cp(path.join(repoIcons, f), path.join(assets, f));

// 4. Manifeste. Virtualisation des écritures désactivée : les CLI (Claude, Codex) lancés dans le
// terminal intégré doivent écrire leurs vrais fichiers de configuration dans %APPDATA%, %USERPROFILE%, HKCU.
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const manifest = `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  xmlns:desktop6="http://schemas.microsoft.com/appx/manifest/desktop/windows10/6"
  IgnorableNamespaces="uap rescap desktop6">
  <Identity Name="${xml(identity.name)}" Publisher="${xml(identity.publisher)}" Version="${packageVersion}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>${xml(identity.displayName)}</DisplayName>
    <PublisherDisplayName>${xml(identity.publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
    <desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization>
    <desktop6:RegistryWriteVirtualization>disabled</desktop6:RegistryWriteVirtualization>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.18362.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="fr-fr" />
  </Resources>
  <Applications>
    <Application Id="CompagnonAIOS" Executable="${exeName}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${xml(identity.displayName)}" Description="Supervision locale des compagnons et accords explicites"
        BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png"${wideLogo ? '>\n        <uap:DefaultTile Wide310x150Logo="Assets\\Wide310x150Logo.png" />\n      </uap:VisualElements>' : ' />'}
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
    <rescap:Capability Name="unvirtualizedResources" />
  </Capabilities>
</Package>
`;
await writeFile(path.join(layout, 'AppxManifest.xml'), manifest, 'utf8');
if (!existsSync(path.join(layout, exeName))) throw Error(`Exécutable ${exeName} absent du layout.`);

// 5. MakeAppx pack, si le Windows SDK est installé.
// AIOS_MAKEAPPX : chemin complet de makeappx.exe (par ex. extrait du paquet NuGet Microsoft.Windows.SDK.BuildTools),
// prioritaire sur le Windows SDK installé. makepri.exe est cherché dans le même dossier.
function findMakeAppx() {
  if (process.env.AIOS_MAKEAPPX) { if (!existsSync(process.env.AIOS_MAKEAPPX)) throw Error(`AIOS_MAKEAPPX introuvable : ${process.env.AIOS_MAKEAPPX}`); return process.env.AIOS_MAKEAPPX; }
  try { return execFileSync('where.exe', ['makeappx.exe'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[0].trim(); } catch {}
  const kits = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (!existsSync(kits)) return null;
  return readdirSync(kits).filter(v => /^10\./.test(v)).sort().reverse().map(v => path.join(kits, v, 'x64', 'makeappx.exe')).find(existsSync) || null;
}
const makeappx = findMakeAppx();
const msix = path.join(outRoot, `Compagnon-AIOS-${packageVersion}.msix`);
console.log(`Layout : ${layout}`);
if (makeappx) {
  // resources.pri : nécessaire pour que Windows choisisse les variantes qualifiées des logos (targetsize, scale…).
  const makepri = path.join(path.dirname(makeappx), 'makepri.exe');
  if (extraLogos.some(f => /\.(targetsize|scale|altform)-/.test(f)) && existsSync(makepri)) {
    const priconfig = path.join(outRoot, 'priconfig.xml');
    execFileSync(makepri, ['createconfig', '/cf', priconfig, '/dq', 'fr-FR', '/pv', '10.0.0', '/o'], { stdio: 'inherit' });
    execFileSync(makepri, ['new', '/pr', layout, '/cf', priconfig, '/mn', path.join(layout, 'AppxManifest.xml'), '/of', path.join(layout, 'resources.pri'), '/o'], { stdio: 'inherit' });
  }
  execFileSync(makeappx, ['pack', '/d', layout, '/p', msix, '/o'], { stdio: 'inherit' });
  console.log(`Paquet non signé : ${msix}`);
} else {
  console.warn('MakeAppx introuvable (Windows SDK absent) : paquet .msix non produit. Le layout reste utilisable avec Add-AppxPackage -Register (mode développeur).');
}
if (generatedLogos.length) console.warn(`Logos générés provisoires (aucune icône dans build/msix/) : ${generatedLogos.join(', ')}.`);
if (testIdentity) console.warn('IDENTITÉ DE TEST (WEBDIGIT.CompagnonAIOS.Dev / CN=WEBDIGIT-DEV) : ce paquet N\'EST PAS soumissible au Store. Renseigner .local/msix-identity.json (voir scripts/msix-identity.example.json).');
