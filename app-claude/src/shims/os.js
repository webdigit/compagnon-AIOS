import { host } from '../host.js';
const os = {
  homedir: () => host.homedir,
  tmpdir: () => host.tmpdir,
  platform: () => host.platform,
  arch: () => host.arch,
  hostname: () => host.hostname || '',
  userInfo: () => ({ username: host.username, homedir: host.homedir }),
  get EOL() { return host.platform === 'win32' ? '\r\n' : '\n'; }
};
export default os;
export const { homedir, tmpdir, platform, arch, hostname, userInfo } = os;
