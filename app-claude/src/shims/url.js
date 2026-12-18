import * as win32 from '@std/path/windows';
import * as posix from '@std/path/posix';
import { host } from '../host.js';
export const fileURLToPath = url => (host.platform === 'win32' ? win32 : posix).fromFileUrl(url);
export const pathToFileURL = p => (host.platform === 'win32' ? win32 : posix).toFileUrl(p);
export default { fileURLToPath, pathToFileURL };
