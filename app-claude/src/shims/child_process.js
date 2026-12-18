import { host, nodeError } from '../host.js';
import { promisify } from './util.js';
// execFile au-dessus de desktop.childProcess.spawn. Rend { stdout, stderr } comme la version promisifiée de Node.
function run(file, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const cp = host.desktop?.childProcess;
    if (!cp) return reject(Object.assign(Error('EPERM: commandes indisponibles'), { code: 'EPERM' }));
    let stdout = '', stderr = '', done = false, timer;
    const child = cp.spawn(file, args, { cwd: options.cwd, env: options.env });
    const finish = (error, value) => { if (done) return; done = true; clearTimeout(timer); error ? reject(error) : resolve(value); };
    const limit = options.maxBuffer || 10_000_000;
    child.stdout.on('data', d => { stdout += d; if (stdout.length > limit) { child.kill().catch(() => {}); finish(Object.assign(Error('maxBuffer dépassé'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', stdout, stderr })); } });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', e => finish(nodeError(e)));
    child.on('close', (code, signal) => {
      if (code === 0) finish(null, { stdout, stderr });
      else finish(Object.assign(Error(`Commande en échec (${code ?? signal}) : ${file}`), { code, signal, stdout, stderr }));
    });
    if (options.timeout) timer = setTimeout(() => { child.kill().catch(() => {}); finish(Object.assign(Error(`Délai dépassé : ${file}`), { code: 'ETIMEDOUT', killed: true, stdout, stderr })); }, options.timeout);
    if (options.input != null) child.stdin.write(options.input).then(() => child.stdin.end()).catch(() => {});
  });
}
export function execFile(file, args, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  run(file, args, options).then(r => callback?.(null, r.stdout, r.stderr), e => callback?.(e, e.stdout, e.stderr));
}
execFile[promisify.custom] = run;
export function spawn() { throw Error('spawn n’est pas utilisé dans l’app Claude.'); }
export function execFileSync() { throw Error('execFileSync n’est pas disponible dans l’app Claude.'); }
export default { execFile, spawn, execFileSync };
