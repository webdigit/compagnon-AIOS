// Le réseau de la page est bloqué par la politique de sécurité des artifacts : AIOS passe par curl,
// présent sur Windows 10+ (System32) et sur macOS, comme le ferait n'importe quel outil local.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { host } from './host.js';
import { tarExecutable } from '../../companion-create.mjs';

const run = promisify(execFile);
const MARK = '\n__AIOS_HTTP_STATUS__';
export const curlExecutable = () => host.platform === 'win32' ? path.join(host.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe') : '/usr/bin/curl';

// Remplaçant de fetch() pour releases.mjs : mêmes champs utiles (ok, status, json(), text()).
export async function curlFetch(url, { headers = {} } = {}) {
  if (!/^https:\/\/(api\.github\.com|codeload\.github\.com|github\.com|raw\.githubusercontent\.com)\//.test(url)) throw Error('Adresse non autorisée.');
  const args = ['-sS', '-L', '--max-time', '15', '-w', `${MARK}%{http_code}`];
  for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
  args.push(url);
  let stdout;
  try { ({ stdout } = await run(curlExecutable(), args, { timeout: 20000, maxBuffer: 20_000_000 })); }
  catch (e) { const error = Error(e.code === 'ETIMEDOUT' ? 'GitHub ne répond pas dans le délai prévu.' : `curl : ${(e.stderr || e.message).trim()}`); error.name = e.code === 'ETIMEDOUT' ? 'TimeoutError' : 'Error'; throw error; }
  const at = stdout.lastIndexOf(MARK);
  const body = at >= 0 ? stdout.slice(0, at) : stdout, status = at >= 0 ? Number(stdout.slice(at + MARK.length)) : 0;
  return { ok: status >= 200 && status < 300, status, text: async () => body, json: async () => JSON.parse(body) };
}

// Télécharge l'archive du gabarit Compagnon à la version publiée et la décompresse dans un dossier
// temporaire, puis laisse installCompanion() faire la copie (mêmes contrôles que dans Electron).
export async function downloadTemplate(version, install) {
  const tag = /^\d+\.\d+\.\d+/.exec(String(version || ''))?.[0];
  if (!tag) throw Error('La version publiée du gabarit n’est pas confirmée.');
  const work = await mkdtemp(path.join(host.tmpdir, 'aios-gabarit-'));
  try {
    const archive = path.join(work, 'gabarit.tar.gz');
    let status;
    try {
      const { stdout } = await run(curlExecutable(), ['-sS', '-L', '--max-time', '60', '-o', archive, '-w', '%{http_code}', `https://codeload.github.com/webdigit/compagnon/tar.gz/refs/tags/v${tag}`], { timeout: 70000 });
      status = Number(stdout.trim());
    } catch (e) { throw Error(e.code === 'ETIMEDOUT' ? 'Le gabarit ne répond pas dans le délai prévu.' : `Téléchargement impossible : ${(e.stderr || e.message).trim()}`); }
    if (status !== 200) throw Error(status === 404 ? `La version ${tag} du gabarit n’est pas publiée.` : `Gabarit inaccessible : HTTP ${status}`);
    await run(tarExecutable(), ['-xzf', archive, '-C', work], { timeout: 60000 });
    const folders = (await readdir(work, { withFileTypes: true })).filter(entry => entry.isDirectory());
    if (folders.length !== 1) throw Error('Archive du gabarit inattendue.');
    await install(path.join(work, folders[0].name));
    return tag;
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}
