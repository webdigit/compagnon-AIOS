// Signale une version d'AIOS plus récente publiée sur GitHub. La mise à jour elle-même se fait en
// republiant l'app depuis Claude (voir app-claude/README.md) : la page ne télécharge ni n'exécute
// de code venu du réseau.
import { curlFetch } from './network.js';
import { compareVersions } from '../../releases.mjs';

export async function checkAiosRelease(current) {
  const response = await curlFetch('https://api.github.com/repos/webdigit/compagnon-AIOS/tags?per_page=100', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Compagnon-AIOS' } });
  if (!response.ok) return null;
  let latest = null;
  for (const tag of await response.json()) if (compareVersions(tag.name, latest || '0.0.0') > 0) latest = tag.name.replace(/^v/, '');
  if (!latest || compareVersions(latest, current) <= 0) return null;
  const bar = document.createElement('div');
  bar.className = 'aios-update';
  bar.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = `AIOS ${latest} est disponible (vous avez ${current}). Pour mettre à jour, demandez à Claude : « Mets à jour mon app Compagnon AIOS depuis GitHub ».`;
  const copy = document.createElement('button'); copy.textContent = 'Copier la demande';
  copy.onclick = () => navigator.clipboard.writeText('Mets à jour mon app Compagnon AIOS depuis GitHub (webdigit/compagnon-AIOS, dossier app-claude/artifact).').then(() => { copy.textContent = 'Copié'; }, () => {});
  const close = document.createElement('button'); close.textContent = 'Plus tard'; close.onclick = () => bar.remove();
  bar.append(text, copy, close);
  document.body.append(bar);
  return latest;
}
