import { host } from '../host.js';
// Objet process minimal : les modules lisent env, platform et arch au moment de l'appel.
export const process = {
  get env() { return host.env; },
  get platform() { return host.platform; },
  get arch() { return host.arch; },
  pid: 0,
  versions: {},
  cwd: () => host.homedir,
  nextTick: (fn, ...args) => queueMicrotask(() => fn(...args))
};
