// État partagé entre les shims : l'API desktop et ce que Node fournirait (env, dossier personnel...).
// Rempli une fois par boot() avant que les modules d'AIOS ne soient appelés.
export const host = { desktop: null, platform: 'win32', arch: 'x64', env: {}, homedir: '', tmpdir: '', username: '', hostname: '' };

// L'API desktop rejette avec un message « CODE: détail ». Les modules d'AIOS testent e.code comme sous Node.
export function nodeError(error, path) {
  const message = String(error?.message || error);
  const match = /^([A-Z][A-Z0-9_]+):?\s/.exec(message);
  const e = new Error(message);
  if (match) e.code = match[1];
  if (path) e.path = path;
  return e;
}

export async function call(fn, path) {
  try { return await fn(); } catch (error) { throw nodeError(error, path); }
}
