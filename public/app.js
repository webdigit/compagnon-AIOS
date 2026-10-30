let snapshot, selected = '', query = '', kind = '', busy = false;
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
function source(agent, file, line) {
  $('sourceTitle').textContent = `${agent.name} · ${file}${line ? ` · ligne ${line}` : ''}`;
  $('sourcePath').textContent = `${agent.path} / ai-memory / ${file}`;
  $('sourceText').textContent = agent.texts[file] || 'Fichier absent ou non lisible.';
  $('source').showModal();
  $('sourceText').scrollTop = line ? Math.max(0, (line - 5) * 21) : 0;
}
function render() {
  const agents = snapshot.agents;
  $('agents').replaceChildren();
  for (const a of agents) {
    const b = el('button', `${a.name}  ·  ${a.items.length}`, `nav ${selected === a.path ? 'active' : ''}`);
    b.onclick = () => { selected = a.path; render(); }; $('agents').append(b);
  }
  const visible = agents.filter(a => !selected || a.path === selected);
  const entries = visible.flatMap(a => a.items.map(item => ({ agent: a, ...item })));
  $('stats').replaceChildren();
  for (const [number, label] of [[visible.length, 'compagnons'], [entries.filter(i => /Décision|Autorisation/.test(i.kind)).length, 'demandes explicites'], [entries.filter(i => /Erreur|Prévention/.test(i.kind)).length, 'erreurs à suivre']]) {
    const card = el('div', undefined, 'stat'); card.append(el('strong', number), el('span', label)); $('stats').append(card);
  }
  $('heading').textContent = selected ? visible[0]?.name || 'Agent indisponible' : 'File de supervision';
  $('items').replaceChildren();
  const filtered = entries.filter(i => (!kind || i.kind === kind) && `${i.agent.name} ${i.title} ${i.detail}`.toLocaleLowerCase('fr').includes(query));
  for (const item of filtered) {
    const card = el('article', undefined, 'item');
    const meta = el('div', undefined, 'meta'); meta.append(el('span', item.agent.name), el('span', item.kind, 'badge'), el('span', item.date));
    const button = el('button', 'Consulter la source ↗'); button.onclick = () => source(item.agent, item.file, item.line);
    card.append(meta, el('h3', item.title), el('p', item.detail), button); $('items').append(card);
  }
  if (!filtered.length) $('items').append(el('p', 'Aucun élément extrait pour cette sélection. Les fichiers sources restent consultables ; cette vue ne garantit pas l’absence de demandes dans du texte libre.', 'empty'));
  $('details').replaceChildren(el('h2', 'Dossiers et sources'));
  for (const a of visible) {
    const d = el('details'); d.append(el('summary', `${a.name} · ${a.issues.length ? a.issues.length + ' fichier(s) absent(s) ou non lu(s)' : 'Sources accessibles'}`), el('p', a.path, 'path'));
    for (const [file, info] of Object.entries(a.metadata)) {
      const b = el('button', `${file} · modifié le ${new Date(info.modified).toLocaleString('fr-FR')}`); b.onclick = () => source(a, file); d.append(b);
    }
    if (a.grades.length) d.append(el('pre', JSON.stringify(a.grades, null, 2)));
    if (a.issues.length) d.append(el('pre', a.issues.join('\n')));
    $('details').append(d);
  }
  $('diagnostics').textContent = [...snapshot.roots, ...snapshot.warnings, '', 'Détection : dossier ai-memory, profondeur maximale de 5 niveaux. Archives, gabarits, liens symboliques et dépendances ignorés.', 'Extraction partielle : tableaux de points chauds et demandes explicites, erreurs identifiées M###. Les règles restent consultables dans leur fichier source.', 'La date de modification ne prouve ni une activité IA en cours ni la fraîcheur métier du contenu.'].join('\n');
}
async function load() {
  if (busy) return; busy = true; $('refresh').disabled = true;
  try {
    if (window.aios) snapshot = await window.aios.snapshot();
    else {
      const response = await fetch('/api/snapshot'); if (!response.ok) throw Error(response.status);
      snapshot = await response.json();
    }
    const old = $('kind').value; $('kind').replaceChildren(new Option('Tous les types', ''));
    for (const k of [...new Set(snapshot.agents.flatMap(a => a.items.map(i => i.kind)))].sort()) $('kind').append(new Option(k, k));
    $('kind').value = old; kind = $('kind').value;
    render(); $('status').textContent = `Lecture locale · ${new Date(snapshot.scannedAt).toLocaleTimeString('fr-FR')} · actualisation toutes les 15 s`;
  } catch { $('status').textContent = 'Actualisation impossible. Les données précédentes, si présentes, ne sont plus garanties à jour. Vérifiez le programme local.'; }
  finally { busy = false; $('refresh').disabled = false; }
}
$('all').onclick = () => { selected = ''; if (snapshot) render(); };
$('refresh').onclick = load; $('close').onclick = () => $('source').close();
$('search').oninput = e => { query = e.target.value.toLocaleLowerCase('fr'); if (snapshot) render(); };
$('kind').onchange = e => { kind = e.target.value; if (snapshot) render(); };
load(); setInterval(load, 15000);
