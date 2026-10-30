const repository = 'https://github.com/webdigit/compagnon';
const stable = value => /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[\w.-]+)?$/.exec(value || '');
export function compareVersions(left, right) {
  const a = stable(left), b = stable(right);
  if (!a || !b) return null;
  for (let i = 1; i <= 3; i++) { const x = BigInt(a[i]), y = BigInt(b[i]); if (x !== y) return x < y ? -1 : 1; }
  return 0;
}
export function updateStatus(installed, release) {
  if (!installed || !stable(installed)) return 'unknown-version';
  if (!release?.version || release.error) return 'unverified';
  const difference = compareVersions(installed, release.version);
  return difference === null ? 'unverified' : difference < 0 ? 'available' : difference === 0 ? 'current' : 'ahead';
}
export function createReleaseChecker(fetcher = fetch, now = Date.now) {
  let cached, expires = 0, pending;
  return async (force = false) => {
    if (pending) return pending;
    if (!force && cached && now() < expires) return cached;
    pending = (async () => {
      try {
        let latest = null, complete = false;
        for (let page = 1; page <= 20; page++) {
          const response = await fetcher(`https://api.github.com/repos/webdigit/compagnon/tags?per_page=100&page=${page}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Compagnon-AIOS' }, signal: AbortSignal.timeout(5000) });
          if (!response.ok) throw Error(`GitHub HTTP ${response.status}`);
          const tags = await response.json(); if (!Array.isArray(tags)) throw Error('Réponse GitHub non reconnue');
          for (const tag of tags) if (stable(tag.name) && (!latest || compareVersions(tag.name, latest) > 0)) latest = tag.name;
          if (tags.length < 100) { complete = true; break; }
        }
        if (!complete || !latest) throw Error('Liste des versions stables non vérifiable');
        cached = { version: latest.replace(/^v/, ''), repository, checkedAt: new Date(now()).toISOString(), error: null };
        expires = now() + 300000;
      } catch (e) {
        cached = { version: null, repository, checkedAt: new Date(now()).toISOString(), error: e.name === 'TimeoutError' ? 'GitHub ne répond pas dans le délai prévu.' : e.message };
        expires = now() + 30000;
      }
      return cached;
    })();
    try { return await pending; } finally { pending = null; }
  };
}
