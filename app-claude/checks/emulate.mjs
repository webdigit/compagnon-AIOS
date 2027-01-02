// Fait tourner app-claude/artifact/ dans Chromium (Playwright) avec une fausse API `desktop` branchée
// sur le vrai Node : fichiers, commandes et terminal (un simple processus, sans pseudo-console).
// Sert à vérifier de bout en bout que l'interface d'AIOS démarre et parle aux modules sans Electron.
// Usage : node checks/emulate.mjs [dossier-racine] [capture.png]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // installé globalement, ou via npm i -D playwright
import http from 'node:http';
import { readFile, writeFile, readdir, stat, lstat, mkdir, rm, rmdir, rename, copyFile, realpath, appendFile, access, mkdtemp } from 'node:fs/promises';
import { spawn, exec } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const artifact = new URL('../artifact/', import.meta.url);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
const server = http.createServer(async (req, res) => {
  try {
    const file = new URL('.' + decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html')), artifact);
    res.writeHead(200, { 'content-type': types[path.extname(file.pathname)] || 'application/octet-stream' }); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;

const home = process.env.AIOS_TEST_HOME || os.homedir();
const err = e => ({ error: `${e.code || 'EIO'}: ${e.message}` });
const ent = (e, s) => ({ name: e.name, isFile: s ? s.isFile() : e.isFile(), isDirectory: s ? s.isDirectory() : e.isDirectory(), isSymbolicLink: e.isSymbolicLink() });
const st = s => ({ size: s.size, mode: s.mode, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, birthtimeMs: s.birthtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink() });
const ptys = new Map(); let nextPty = 1, page;
const handlers = {
  'fs.readFile': async (p, enc) => enc ? readFile(p, enc) : [...await readFile(p)],
  'fs.writeFile': async (p, d, enc) => { await writeFile(p, Array.isArray(d) ? Buffer.from(d) : d, enc); },
  'fs.appendFile': async (p, d) => { await appendFile(p, d); },
  'fs.readdir': async p => (await readdir(p, { withFileTypes: true })).map(e => ent(e)),
  'fs.stat': async p => st(await stat(p)), 'fs.lstat': async p => st(await lstat(p)),
  'fs.exists': async p => access(p).then(() => true, () => false),
  'fs.mkdir': async (p, o) => { await mkdir(p, o); }, 'fs.rm': async (p, o) => { await rm(p, o); }, 'fs.rmdir': async p => { await rmdir(p); },
  'fs.rename': async (a, b) => { await rename(a, b); }, 'fs.copyFile': async (a, b) => { await copyFile(a, b); }, 'fs.realpath': realpath,
  'os.platform': async () => process.platform, 'os.arch': async () => process.arch,
  'os.info': async () => ({ platform: process.platform, arch: process.arch, release: os.release(), hostname: os.hostname(), homedir: home, tmpdir: os.tmpdir(), username: os.userInfo().username, cpus: 1, totalmem: 1, uptime: 1 }),
  // AIOS_TEST_CURL : un faux curl, pour essayer la création d'un agent sans réseau.
  'cp.exec': (command, o = {}) => new Promise(r => exec(process.env.AIOS_TEST_CURL ? command.replaceAll('/usr/bin/curl', process.env.AIOS_TEST_CURL) : command, { cwd: o.cwd, env: { ...process.env, ...(o.env || {}) }, timeout: o.timeout }, (e, stdout, stderr) => r({ stdout, stderr, code: e ? e.code ?? 1 : 0, signal: null, truncated: false }))),
  'cp.spawn': async (id, command, args, o = {}) => {
    const child = spawn(command === '/usr/bin/curl' && process.env.AIOS_TEST_CURL || command, args, { cwd: o.cwd, env: o.env || process.env });
    const emit = (type, ...a) => page.evaluate(([id, type, a]) => window.__child(id, type, a), [id, type, a]).catch(() => {});
    child.stdin.on('error', () => {}); // un CLI déjà fermé ne doit pas arrêter l'essai
    child.stdout.on('data', d => emit('stdout', d.toString())); child.stderr.on('data', d => emit('stderr', d.toString()));
    child.on('error', e => emit('error', e.message)); child.on('close', (c, s) => emit('close', c, s));
    child.stdin.on('error', () => {}); // un programme déjà fini ferme son entrée avant l'écriture (EPIPE) : sans gravité
    ptys.set(id, child);
  },
  'cp.write': async (id, d) => { ptys.get(id)?.stdin.write(d); }, 'cp.end': async id => { ptys.get(id)?.stdin.end(); }, 'cp.kill': async id => { ptys.get(id)?.kill(); },
  'pty.spawn': async (id, file, args, o = {}) => {
    const child = spawn(file || process.env.SHELL || '/bin/bash', args || [], { cwd: o.cwd, env: o.env || process.env });
    const emit = (type, a) => page.evaluate(([id, type, a]) => window.__pty(id, type, a), [id, type, a]).catch(() => {});
    child.stdin.on('error', () => {});
    child.stdout.on('data', d => emit('data', d.toString())); child.stderr.on('data', d => emit('data', d.toString()));
    child.on('error', e => emit('error', e.message)); child.on('close', c => emit('exit', c ?? 0));
    ptys.set(id, child);
  },
  'pty.write': async (id, d) => { ptys.get(id)?.stdin.write(d.replace(/\r/g, '\n')); }, 'pty.resize': async () => {}, 'pty.kill': async id => { ptys.get(id)?.kill(); }
};

const browser = await chromium.launch();
page = await browser.newPage({ viewport: { width: 1320, height: 860 }, deviceScaleFactor: Number(process.env.AIOS_TEST_SCALE) || 1 });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.exposeFunction('__node', async (name, args) => { try { return { value: await handlers[name](...args) }; } catch (e) { return err(e); } });
await page.addInitScript(() => {
  const call = async (name, ...args) => { const r = await window.__node(name, args); if (r.error) throw Error(r.error); return r.value; };
  const fs = new Proxy({}, { get: (_, k) => (...a) => call('fs.' + k, ...a).then(v => k === 'readFile' && Array.isArray(v) ? new Uint8Array(v) : v) });
  const kids = new Map(), ptys = new Map(); let n = 0;
  window.__child = (id, type, a) => kids.get(id)?.[type]?.forEach(fn => fn(...a));
  window.__pty = (id, type, a) => ptys.get(id)?.[type]?.forEach(fn => fn(type === 'exit' ? { exitCode: a } : type === 'error' ? Error(a) : a));
  const desktop = {
    install: { state: async () => 'installed' },
    permissions: { state: async () => 'granted', request: async () => ({ 'full-access': 'granted' }), manage: async () => {} },
    app: { dock: { setIcon: async () => ({ written: false }) } },
    os: { platform: () => call('os.platform'), arch: () => call('os.arch'), info: () => call('os.info') },
    fs,
    childProcess: {
      exec: (c, o) => call('cp.exec', c, o),
      spawn: (command, args, o) => {
        const id = ++n, l = { stdout: [], stderr: [], error: [], close: [] }; kids.set(id, l);
        call('cp.spawn', id, command, args, o).catch(e => l.error.forEach(fn => fn(e)));
        return { pid: Promise.resolve(id), stdout: { on: (_, fn) => l.stdout.push(fn) }, stderr: { on: (_, fn) => l.stderr.push(fn) }, stdin: { write: d => call('cp.write', id, d), end: () => call('cp.end', id) }, on: (t, fn) => (l[t === 'exit' ? 'close' : t] ||= []).push(fn), kill: () => call('cp.kill', id) };
      }
    },
    pty: {
      spawn: (file, args, o) => {
        const id = ++n, l = { data: [], exit: [], error: [] }; ptys.set(id, l);
        call('pty.spawn', id, file, args, o).catch(e => l.error.forEach(fn => fn(e)));
        return { pid: Promise.resolve(id), onData: fn => l.data.push(fn), onExit: fn => l.exit.push(fn), onError: fn => l.error.push(fn), write: d => call('pty.write', id, d), resize: () => call('pty.resize', id), kill: () => call('pty.kill', id) };
      }
    }
  };
  window.claude = { use: async name => name === 'desktop' ? desktop : null };
});
await page.goto(`http://localhost:${port}/`);
export { page, browser, server, errors };
