// Remplace dialog.showOpenDialog d'Electron : l'API desktop n'a pas de sélecteur natif qui rende un
// chemin absolu. Petite fenêtre dans la page : on navigue dans les dossiers, ou on colle un chemin.
// Rend une liste de chemins, comme Electron (vide si l'utilisateur annule).
export function chooseDirectory(desktop, host) {
  const sep = host.platform === 'win32' ? '\\' : '/';
  const join = (a, b) => (a.endsWith(sep) ? a : a + sep) + b;
  const parent = p => {
    const trimmed = p.replace(/[\\/]+$/, '');
    const at = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
    if (at < 0) return p;
    const up = trimmed.slice(0, at);
    return /^[A-Za-z]:$/.test(up) ? up + '\\' : up || '/';
  };
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'aios-picker';
    dialog.innerHTML = `<div class="dialoghead"><div><p class="label">EMPLACEMENT</p><h2>Choisir un répertoire à parcourir</h2></div></div>
      <div class="aios-picker-path"><button type="button" data-up title="Dossier parent">↑</button><input aria-label="Chemin du dossier" spellcheck="false" autocomplete="off"><button type="button" data-go>Aller</button></div>
      <div class="aios-picker-list" role="listbox" aria-label="Sous-dossiers"></div>
      <p class="aios-picker-error" role="status"></p>
      <div class="aios-picker-actions"><button type="button" data-cancel>Annuler</button><button type="button" data-ok class="primary">Choisir ce dossier</button></div>`;
    document.body.append(dialog);
    const input = dialog.querySelector('input'), list = dialog.querySelector('.aios-picker-list'), error = dialog.querySelector('.aios-picker-error');
    let current = '';
    const close = value => { dialog.close(); dialog.remove(); resolve(value); };
    async function open(dir) {
      error.textContent = '';
      try {
        const entries = (await desktop.fs.readdir(dir)).filter(e => e.isDirectory && !e.name.startsWith('.') && !e.name.startsWith('$')).sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
        current = dir; input.value = dir; list.replaceChildren();
        if (!entries.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Aucun sous-dossier.'; list.append(p); }
        for (const e of entries) {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = e.name;
          b.ondblclick = b.onclick = () => open(join(dir, e.name));
          list.append(b);
        }
      } catch (e) { error.textContent = `Dossier illisible : ${e.message}`; }
    }
    dialog.querySelector('[data-up]').onclick = () => open(parent(current));
    dialog.querySelector('[data-go]').onclick = () => open(input.value.trim());
    input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); open(input.value.trim()); } };
    dialog.querySelector('[data-cancel]').onclick = () => close([]);
    dialog.querySelector('[data-ok]').onclick = () => close(current ? [current] : []);
    dialog.addEventListener('cancel', e => { e.preventDefault(); close([]); });
    dialog.showModal();
    open(host.homedir);
  });
}
