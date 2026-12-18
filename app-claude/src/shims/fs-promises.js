import { host, call } from '../host.js';
import path from './path.js';
// node:fs/promises au-dessus de desktop.fs. Mêmes signatures que celles qu'utilisent les modules d'AIOS,
// mêmes codes d'erreur (e.code), objets Stats et Dirent avec méthodes comme sous Node.
const fs = () => {
  if (!host.desktop?.fs) throw Object.assign(Error('EPERM: accès aux fichiers indisponible'), { code: 'EPERM' });
  return host.desktop.fs;
};
const encodingOf = options => typeof options === 'string' ? options : options?.encoding;

const stats = s => ({
  size: s.size, mode: s.mode, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, birthtimeMs: s.birthtimeMs,
  mtime: new Date(s.mtimeMs), ctime: new Date(s.ctimeMs), birthtime: new Date(s.birthtimeMs),
  isFile: () => s.isFile, isDirectory: () => s.isDirectory, isSymbolicLink: () => s.isSymbolicLink
});
const dirent = (e, parent) => ({
  name: e.name, parentPath: parent, path: parent,
  isFile: () => e.isFile, isDirectory: () => e.isDirectory, isSymbolicLink: () => e.isSymbolicLink
});

export async function readFile(p, options) {
  const encoding = encodingOf(options);
  if (encoding === 'utf8' || encoding === 'utf-8') return call(() => fs().readFile(p, 'utf8'), p);
  if (encoding === 'base64') return call(() => fs().readFile(p, 'base64'), p);
  const bytes = await call(() => fs().readFile(p), p);
  return globalThis.Buffer ? globalThis.Buffer.from(bytes) : bytes;
}
export async function writeFile(p, data, options) {
  if (typeof data === 'string') return call(() => fs().writeFile(p, data, 'utf8'), p);
  return call(() => fs().writeFile(p, new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data)), p);
}
export const appendFile = (p, data) => call(() => fs().appendFile(p, data, typeof data === 'string' ? 'utf8' : undefined), p);
export async function readdir(p, options) {
  const entries = await call(() => fs().readdir(p), p);
  return options?.withFileTypes ? entries.map(e => dirent(e, p)) : entries.map(e => e.name);
}
export const stat = async p => stats(await call(() => fs().stat(p), p));
export const lstat = async p => stats(await call(() => fs().lstat(p), p));
export const access = async p => { await stat(p); };
export async function mkdir(p, options) {
  const recursive = typeof options === 'object' && !!options?.recursive;
  if (recursive && await fs().exists(p).catch(() => false)) return undefined;
  await call(() => fs().mkdir(p, { recursive }), p);
  return recursive ? p : undefined;
}
export const rm = (p, options = {}) => call(() => fs().rm(p, { recursive: !!options.recursive, force: !!options.force }), p);
export const unlink = p => call(() => fs().rm(p), p);
export const rmdir = p => call(() => fs().rmdir(p), p);
export const rename = (a, b) => call(() => fs().rename(a, b), a);
export const copyFile = (a, b) => call(() => fs().copyFile(a, b), a);
export const realpath = p => call(() => fs().realpath(p), p);
export async function mkdtemp(prefix) {
  for (let i = 0; i < 5; i++) {
    const candidate = prefix + Math.random().toString(36).slice(2, 8);
    if (await fs().exists(candidate)) continue;
    await mkdir(candidate);
    return candidate;
  }
  throw Object.assign(Error('EEXIST: mkdtemp'), { code: 'EEXIST' });
}
// open(…, 'wx') sert à créer un fichier qui n'existe pas encore (reçu d'accord) : on vérifie, puis on écrit.
export async function open(p, flags = 'r') {
  if (flags.includes('x') && await fs().exists(p)) throw Object.assign(Error(`EEXIST: file already exists, open '${p}'`), { code: 'EEXIST', path: p });
  if (flags.includes('w')) await writeFile(p, '');
  return {
    writeFile: data => writeFile(p, data),
    readFile: options => readFile(p, options),
    sync: async () => {},
    close: async () => {}
  };
}
export async function cp(source, destination, options = {}) {
  if (options.filter && !(await options.filter(source, destination))) return;
  const info = await lstat(source);
  if (info.isDirectory()) {
    if (!options.recursive) throw Object.assign(Error(`EISDIR: ${source}`), { code: 'EISDIR' });
    await mkdir(destination, { recursive: true });
    for (const name of await readdir(source)) await cp(path.join(source, name), path.join(destination, name), options);
  } else if (info.isFile()) await copyFile(source, destination);
}
export default { readFile, writeFile, appendFile, readdir, stat, lstat, access, mkdir, rm, unlink, rmdir, rename, copyFile, realpath, mkdtemp, open, cp };
