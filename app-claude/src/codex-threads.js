// schedules.mjs lit la base SQLite de Codex avec node:sqlite, absent de la page. On demande la même
// requête à un programme local : Node (souvent présent avec Codex), sinon sqlite3. Sans eux, la lecture
// des tâches Codex est signalée incomplète, comme dans Electron en cas d'échec.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lstat } from 'node:fs/promises';
import { host } from './host.js';

const run = promisify(execFile);
const script = "const {DatabaseSync}=require('node:sqlite');const [f,...ids]=process.argv.slice(1);const db=new DatabaseSync(f,{readOnly:true,timeout:1500});const s=db.prepare('SELECT cwd FROM threads WHERE id = ?');const out={};for(const id of ids){const r=s.get(id);if(typeof r?.cwd==='string')out[id]=r.cwd}db.close();process.stdout.write(JSON.stringify(out))";

export async function codexThreadCwds(stateFile, ids) {
  const wanted = [...new Set(ids)].filter(id => /^[0-9A-Za-z-]{8,80}$/.test(id));
  if (!wanted.length) return new Map();
  let info;
  try { info = await lstat(stateFile); } catch (e) { if (e.code === 'ENOENT') return new Map(); throw e; }
  if (!info.isFile() || info.isSymbolicLink()) return new Map();
  const win = host.platform === 'win32';
  const attempts = [
    [win ? 'node.exe' : 'node', ['-e', script, stateFile, ...wanted], out => JSON.parse(out)],
    [win ? 'sqlite3.exe' : 'sqlite3', ['-readonly', '-json', stateFile, `SELECT id, cwd FROM threads WHERE id IN (${wanted.map(id => `'${id}'`).join(',')})`], out => Object.fromEntries((out.trim() ? JSON.parse(out) : []).map(r => [r.id, r.cwd]))]
  ];
  for (const [program, args, parse] of attempts) {
    for (const executable of await candidates(program)) {
      try {
        const { stdout } = await run(executable, args, { timeout: 8000, env: host.env });
        return new Map(Object.entries(parse(stdout)).filter(([, cwd]) => typeof cwd === 'string'));
      } catch { /* programme suivant */ }
    }
  }
  throw Error('Ni Node ni sqlite3 ne sont disponibles pour lire les tâches Codex.');
}

async function candidates(program) {
  const { default: path } = await import('node:path');
  const dirs = (host.env.PATH || host.env.Path || '').split(path.delimiter).map(d => d.replace(/^"|"$/g, '')).filter(d => d && path.isAbsolute(d));
  const found = [];
  for (const dir of dirs) {
    const file = path.join(dir, program);
    try { if ((await lstat(file)).isFile()) found.push(file); } catch {}
    if (found.length >= 2) break;
  }
  return found;
}
