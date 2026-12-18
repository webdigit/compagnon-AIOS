import { host } from '../host.js';
// node-pty au-dessus de desktop.pty : même forme (onData, onExit, write, resize, kill).
// Les appels de l'API sont asynchrones ; on les lance sans attendre, comme node-pty le fait.
function spawn(file, args, options = {}) {
  if (!host.desktop?.pty) throw Error('Terminal indisponible : accès complet non accordé.');
  const p = host.desktop.pty.spawn(file, args, {
    cols: Math.min(500, Math.max(2, options.cols || 100)),
    rows: Math.min(300, Math.max(1, options.rows || 28)),
    cwd: options.cwd,
    env: options.env
  });
  const exitListeners = [];
  let exited = false;
  const exit = code => { if (exited) return; exited = true; exitListeners.forEach(fn => fn({ exitCode: code })); };
  p.onExit(({ exitCode }) => exit(exitCode));
  p.onError(error => { console.error('pty', error); exit(-1); });
  return {
    get pid() { return 0; },
    onData: fn => p.onData(fn),
    onExit: fn => exitListeners.push(fn),
    write: data => { p.write(data).catch(() => {}); },
    resize: (cols, rows) => { p.resize(cols, rows).catch(() => {}); },
    kill: () => { p.kill().catch(() => {}); }
  };
}
export default { spawn };
export { spawn };
