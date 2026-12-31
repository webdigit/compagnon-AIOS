import * as win32 from '@std/path/windows';
import * as posix from '@std/path/posix';
import { host } from '../host.js';
// node:path choisit son implémentation selon la plateforme. Ici, on la choisit à l'appel,
// une fois que boot() connaît le système de l'utilisateur.
// Comme sous Node, un chemin relatif se résout depuis le dossier courant (ici le dossier personnel) au lieu de
// lever une erreur : c'est le cas d'un chemin Windows lu sur un Mac, et inversement (accords d'un disque partagé).
const wrap = impl => ({
  join: (...p) => impl.join(...p),
  resolve: (...p) => impl.resolve(host.homedir || '', ...p),
  dirname: p => impl.dirname(p),
  basename: (p, ext) => impl.basename(p, ext),
  extname: p => impl.extname(p),
  relative: (a, b) => impl.relative(a, b),
  isAbsolute: p => impl.isAbsolute(p),
  normalize: p => impl.normalize(p),
  parse: p => impl.parse(p),
  format: p => impl.format(p),
  sep: impl.SEPARATOR,
  delimiter: impl.DELIMITER
});
const w = wrap(win32), p = wrap(posix);
const current = () => host.platform === 'win32' ? w : p;
const path = new Proxy({}, { get: (_t, key) => key === 'win32' ? w : key === 'posix' ? p : current()[key] });
export default path;
export const join = (...a) => current().join(...a), resolve = (...a) => current().resolve(...a), dirname = a => current().dirname(a),
  basename = (a, e) => current().basename(a, e), extname = a => current().extname(a), relative = (a, b) => current().relative(a, b),
  isAbsolute = a => current().isAbsolute(a), normalize = a => current().normalize(a);
