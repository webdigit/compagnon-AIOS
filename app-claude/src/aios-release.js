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
  text.textContent = `AIOS ${latest} est disponible (vous avez ${current}).`;
  const request = `Mets à jour mon artifact « Compagnon AIOS » avec la version ${latest} : prends tous les fichiers du dossier app-claude/artifact/ de l'étiquette v${latest} du dépôt GitHub webdigit/compagnon-AIOS (vendor/ compris, en gardant leurs chemins) et republie-les dans le même artifact.`;
  const update = document.createElement('button'); update.textContent = 'Mettre à jour';
  update.onclick = () => navigator.clipboard.writeText(request).then(() => {
    text.textContent = `Demande de mise à jour vers ${latest} copiée. Collez-la dans une conversation Claude (Cowork ou Code) : Claude republie l'app, puis relancez-la.`;
    update.textContent = 'Copiée';
  }, () => { text.textContent = request; });
  const close = document.createElement('button'); close.textContent = 'Plus tard'; close.onclick = () => bar.remove();
  bar.append(text, update, close);
  document.body.append(bar);
  return latest;
}
