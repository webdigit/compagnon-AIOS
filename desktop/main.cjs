const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const os = require('node:os');
const { readFile, mkdir, writeFile } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const base = path.join(__dirname, '..');
const page = pathToFileURL(path.join(base, 'public', 'index.html')).href;
let pending;
let window;
const smoke = process.argv.includes('--smoke-test');
if (smoke) app.setPath('userData', path.join(os.tmpdir(), 'compagnon-aios-smoke'));

async function createWindow() {
  const { discover } = await import('../lib.mjs');
  let config;
  // Packaged builds keep machine-specific configuration outside the application.
  const configFile = app.isPackaged ? path.join(app.getPath('userData'), 'config.local.json') : path.join(base, 'config.local.json');
  try { config = JSON.parse(await readFile(configFile, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const roots = config?.roots || [path.join(os.homedir(), 'Claude'), path.join(os.homedir(), 'Codex')];
  if (!Array.isArray(roots) || roots.some(r => typeof r !== 'string' || !path.isAbsolute(r))) throw Error('Les répertoires doivent être des chemins absolus.');
  ipcMain.handle('aios:snapshot', event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw Error('Origine refusée');
    pending ||= discover(roots).finally(() => { pending = null; });
    return pending;
  });
  window = new BrowserWindow({
    title: 'Compagnon AIOS — lecture seule', width: 1320, height: 900,
    minWidth: 760, minHeight: 560, backgroundColor: '#15181d', show: !smoke,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== page) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  if (smoke) {
    window.webContents.on('did-finish-load', async () => {
      try {
        const report = await window.webContents.executeJavaScript(`(async () => {
          const data = await window.aios.snapshot();
          while (document.querySelectorAll('.agent-card').length !== data.agents.length || !document.querySelector('#navigation button')) await new Promise(r => setTimeout(r, 50));
          return { agents: data.agents.length, cards: document.querySelectorAll('.agent-card').length, modules: document.querySelectorAll('#navigation button').length, bridge: typeof window.aios.snapshot, nodeInRenderer: typeof require, title: document.title };
        })()`);
        console.log('AIOS_SMOKE ' + JSON.stringify(report));
        if (report.nodeInRenderer !== 'undefined' || report.bridge !== 'function') throw Error('Isolation invalide');
        if (report.cards !== report.agents || report.modules !== 9) throw Error('Interface incomplète');
        const screenshotDir = path.join(process.cwd(), '.local');
        await mkdir(screenshotDir, { recursive: true });
        window.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        await writeFile(path.join(screenshotDir, 'desktop-preview.png'), (await window.webContents.capturePage()).toPNG());
        app.exit(0);
      } catch (e) { console.error(e); app.exit(1); }
    });
    setTimeout(() => { console.error('Smoke test expiré'); app.exit(1); }, 30000).unref();
  }
  await window.loadFile(path.join(base, 'public', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(createWindow).catch(e => { console.error(e); if (!smoke) dialog.showErrorBox('AIOS — démarrage impossible', e.message); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
