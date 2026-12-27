// Les réglages posés sur la Carte (map-view.js). Chacun passe par la fonction ou le pont déjà utilisé par
// l'écran Réglages et par la roue ⚙ d'un compagnon : même contrôle, même message, même accord demandé.
// Chargé avant app.js, dont il utilise les fonctions une fois l'interface démarrée.
const mapMessages = new Map();
let mapBusy = false;
// Les champs de saisie échappent à la traduction automatique : leurs libellés se traduisent ici.
const mapSay = text => window.aiosI18n?.t(text) ?? text;

function renderMap(force = true) {
  if (view !== 'map' || !snapshot) return;
  const host = $('map'); host.hidden = false;
  if (!force && window.aiosMap.typing(host)) return;
  window.aiosMap.render(host, snapshot, { theme: window.aiosTheme.current(), language: window.aiosI18n?.lang || 'fr', translate: window.aiosI18n?.t, agentTool: !!window.aios?.saveAgentTool, control: mapControl, openFile: source });
}
window.addEventListener('aios-theme-changed', () => renderMap());
window.addEventListener('aios-terminal-sessions-changed', () => renderMap(false));
let mapResize = 0; window.addEventListener('resize', () => { clearTimeout(mapResize); mapResize = setTimeout(() => renderMap(false), 120); });

const mapNote = (key, parent, message = mapMessages.get(key)) => { if (!message) return; const note = el('p', message.text, message.error ? 'warning' : 'map-done'); note.setAttribute('role', message.error ? 'alert' : 'status'); parent.append(note); };
// Une action : l'écran se redessine avant (boutons bloqués) et après, avec le résultat sous le réglage.
async function mapSave(key, work, done) {
  if (mapBusy) return;
  mapBusy = true; mapMessages.clear(); renderMap();
  try { const text = await work(); mapMessages.set(key, { error: false, text: text || done }); }
  catch (e) { mapMessages.set(key, { error: true, text: e.message }); }
  finally { mapBusy = false; renderMap(); }
}
const mapChecked = result => { if (!result?.ok) throw Error(result?.error || 'Enregistrement impossible.'); return result; };
async function mapReload() { while (busy) await new Promise(resolve => setTimeout(resolve, 50)); await load(); }
const mapButton = (key, text, action, cls = '') => { const b = button(text, action, cls); b.type = 'button'; b.dataset.key = key; return b; };
const mapDesktopOnly = 'Disponible dans l’application de bureau et dans l’app Claude.';

// Un nom : champ, enregistrer, revenir au nom du dossier.
function mapName(key, value, folder, save) {
  const box = el('form', undefined, 'map-control'), line = el('div', undefined, 'map-line'), input = el('input'); input.type = 'text'; input.maxLength = 80; input.defaultValue = value; input.required = true; input.dataset.key = `${key}-input`; input.setAttribute('aria-label', mapSay('Nom affiché'));
  const go = next => mapSave(key, () => save(next), 'Nom enregistré.');
  const ok = mapButton(`${key}-save`, 'Enregistrer', null, 'primary'); ok.type = 'submit'; ok.onclick = null; ok.disabled = mapBusy;
  box.onsubmit = event => { event.preventDefault(); if (input.value.trim()) go(input.value); };
  line.append(input, ok); box.append(line);
  if (value !== folder) { const reset = mapButton(`${key}-reset`, 'Utiliser le nom du dossier', () => go('')); reset.disabled = mapBusy; box.append(reset); }
  mapNote(key, box); return box;
}
function mapChoice(key, values, current, choose) {
  const box = el('div', undefined, 'map-control'), group = el('div', undefined, 'map-line'); group.setAttribute('role', 'group');
  for (const [value, label] of values) { const b = mapButton(`${key}-${value}`, label, () => { if (value !== current) mapSave(key, () => choose(value), 'Enregistré.'); }, 'map-choice'); b.setAttribute('aria-pressed', String(value === current)); b.disabled = mapBusy; group.append(b); }
  box.append(group); mapNote(key, box); return box;
}
function mapToolSelect(key, first, value, save) {
  const box = el('div', undefined, 'map-control'), select = el('select'); select.dataset.key = `${key}-select`; select.disabled = mapBusy;
  if (first) select.append(new Option(first, ''));
  for (const t of (snapshot.tools || []).filter(t => t.supported)) { const o = new Option(`${t.name}${t.available ? '' : ' · indisponible'}`, t.id); o.disabled = !t.available; select.append(o); }
  select.value = value || ''; select.onchange = () => { const next = select.value; mapSave(key, () => save(next)); };
  box.append(select); mapNote(key, box); return box;
}
// Les blocs repris de la roue ⚙ portent des identifiants : la carte n'en garde pas, ils restent uniques.
const mapBorrow = box => { const out = el('div', undefined, 'map-control map-borrowed'); if (box) { box.removeAttribute('id'); box.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); out.append(box); } return out; };

function mapDelegation({ agent, name }) {
  const d = (agent.delegations || []).find(x => x.name === name), box = el('div', undefined, 'map-control'); if (!d) return box;
  const running = !!window.aiosTerminal?.runningSessions?.().some(s => samePath(s.directory, agent.path)), tool = activeTool(agent), can = !!window.aios?.changeDelegation && !!tool && !running && !changingDelegation;
  const state = el('p', d.state === 'active' ? 'Active' : d.state === 'retirée' ? 'Retirée' : 'État non reconnu', `map-value ${d.state === 'active' ? 'is-on' : ''}`); box.append(state);
  if (d.threshold) { const p = el('p', d.threshold); p.setAttribute('data-no-i18n', ''); box.append(p); }
  const progress = delegationProgressText(d, agent.delegationProgress); if (progress) box.append(el('p', progress.text, 'muted'));
  const send = async change => { const sent = sendDelegation(agent, { name: d.name, ...change }); renderMap(); await sent; renderMap(); };
  if (d.value !== null) {
    const line = el('div', undefined, 'map-line'), input = el('input'); input.type = 'number'; input.min = d.unit === '%' ? '0' : '1'; input.max = d.unit === '%' ? '1000' : d.unit === 'dépôts' ? '100' : '1000'; input.step = '1'; input.defaultValue = String(d.value); input.dataset.key = 'delegation-value';
    input.setAttribute('aria-label', mapSay(`Nouveau seuil pour ${d.name}${d.unit ? ` (${d.unit})` : ''}`));
    const change = mapButton('delegation-change', 'Changer le seuil', () => send({ action: 'threshold', value: Number(input.value) }), 'primary'); change.disabled = !can;
    line.append(input, el('span', d.unit, 'muted'), change); box.append(line);
  }
  const toggle = mapButton('delegation-toggle', d.state === 'active' ? 'Retirer' : 'Activer', () => send({ action: d.state === 'active' ? 'retire' : 'activate' })); toggle.disabled = !can || !['active', 'retirée'].includes(d.state); box.append(toggle);
  box.append(el('p', running ? 'Un terminal est ouvert pour ce compagnon : arrêtez-le pour envoyer une demande.' : !window.aios?.changeDelegation ? mapDesktopOnly : !tool ? 'Choisissez un CLI disponible dans Réglages.' : 'AIOS n’écrit rien : le changement ouvre le terminal et demande à l’agent de modifier sa ligne.', running ? 'update-hint' : 'muted'));
  mapNote('', box, delegationMessages.get(agent.path)); return box;
}
function mapUpdate({ agent }) {
  const box = el('div', undefined, 'map-control'); appendUpdateProgress(box, agent);
  if (agent.updateStatus === 'available') {
    box.append(el('p', `Version ${snapshot.release.version} disponible.`, 'update-hint'));
    if (!updateProgress.has(agent.path)) { const tool = activeTool(agent), b = mapButton('update', updatingAgent === agent.path ? 'Ouverture…' : `Mettre à jour avec ${tool?.name || 'le CLI'}`, () => launchCompanionUpdate(agent), 'primary'); b.disabled = !!updatingAgent || !!launchingAgent || !window.aios?.updateCompanion || !tool; box.append(b); }
  } else box.append(el('p', updateStatusLabels[agent.updateStatus] || updateStatusLabels.unverified, 'update-state'));
  mapNote('', box, updateMessages.get(agent.path)); return box;
}
function mapRoots() {
  const box = el('div', undefined, 'map-control'), list = el('ul', undefined, 'map-roots');
  for (const d of snapshot.departments || []) {
    const row = el('li'), name = el('strong', d.name); name.setAttribute('data-no-i18n', '');
    row.append(name, el('span', d.missing ? 'dossier introuvable' : d.agents ? `${d.agents} agent${d.agents > 1 ? 's' : ''}` : 'aucun agent', d.missing ? 'warning' : 'muted'), el('small', d.path, 'path')); list.append(row);
  }
  box.append(list);
  const line = el('div', undefined, 'map-line');
  if (window.aios?.saveRoots && window.aios?.chooseDirectory) {
    const add = mapButton('roots-add', '+ Ajouter un dossier', () => mapSave('roots', async () => {
      const picked = await window.aios.chooseDirectory(); if (!picked?.length) return 'Aucun dossier ajouté.';
      mapChecked(await window.aios.saveRoots([...snapshot.roots, ...picked])); await mapReload(); return 'Dossier ajouté. La carte suit.';
    })); add.disabled = mapBusy; line.append(add);
  }
  line.append(mapButton('roots-manage', 'Changer ou retirer un dossier', () => go('settings'))); box.append(line);
  box.append(el('p', 'À partir de deux dossiers qui contiennent des agents, chacun devient un département sur la carte. Aucun dossier n’est modifié.', 'muted'));
  mapNote('roots', box); return box;
}
function mapPractices({ agent: pilot }) {
  const members = teamMembers(pilot), granted = members.filter(m => pilotGranted(m, pilot.path, 'practices')), box = el('div', undefined, 'map-control');
  box.append(el('p', `${PILOT_ACCORDS.practices.count(pilot.name, granted.length, members.length)}.`));
  const line = el('div', undefined, 'map-line'), off = settingPilot || !window.aios?.setPilotMaintenance;
  const all = mapButton('practices-all', 'Pour toute l’équipe', () => setPilot(pilot, members.filter(m => !granted.includes(m)), 'granted', renderMap, 'practices', pilot.path), 'primary'), none = mapButton('practices-none', 'Tout reprendre', () => setPilot(pilot, granted, 'withdrawn', renderMap, 'practices', pilot.path));
  all.disabled = off || granted.length === members.length; none.disabled = off || !granted.length; line.append(all, none); box.append(line);
  mapNote('', box, pilotMessages.get(pilot.path)); return box;
}
function mapControl(c) {
  const { agent } = c;
  switch (c.kind) {
    case 'delegation': return mapDelegation(c);
    case 'update': return mapUpdate(c);
    case 'roots': return mapRoots();
    case 'practices': return mapPractices(c);
    case 'name': return window.aios?.renameAgent ? mapName(`name:${agent.path}`, agent.name, agent.folderName || agent.name, async next => {
      const result = mapChecked(await window.aios.renameAgent(agent.path, next)); window.aiosTerminal?.renameAgent?.(agent.path, result.name); await mapReload(); render();
    }) : null;
    case 'departmentName': return window.aios?.renameDepartment ? mapName(`department:${c.dept.path}`, c.dept.name, c.dept.folderName, async next => { mapChecked(await window.aios.renameDepartment(c.dept.path, next)); await mapReload(); }) : null;
    case 'files': { const box = el('div', undefined, 'map-control map-files'); fileButtons(agent, box); box.querySelectorAll('span').forEach(n => n.setAttribute('data-no-i18n', '')); return box; }
    case 'round': case 'meeting': { const box = mapBorrow((c.kind === 'round' ? pilotRoundControl : meetingControl)(agent)); mapNote('', box, pilotMessages.get(agent.path)); return box; }
    case 'pilot': { const member = pilotMemberControl(agent, renderMap); return member ? mapBorrow(member) : el('p', 'Lien lu dans paire.md. Pour confier des décisions à ce pilote, il faut que l’agent figure dans son equipe.md.', 'muted'); }
    case 'agentTool': {
      if (!window.aios?.saveAgentTool) return mapButton('default-tool', 'Changer l’IA par défaut', () => { window.aiosMap.open(['app', 'tool']); renderMap(); });
      const standard = (snapshot.tools || []).find(t => t.id === snapshot.preferredTool);
      return mapToolSelect(`tool:${agent.path}`, standard ? `Par défaut (${standard.name})` : 'Par défaut', agent.tool, async next => { agent.tool = mapChecked(await window.aios.saveAgentTool(agent.path, next)).tool; return 'Enregistré pour les prochaines ouvertures. Une session déjà ouverte garde son IA.'; });
    }
    case 'defaultTool': return window.aios?.saveTool ? mapToolSelect('defaultTool', snapshot.preferredTool ? '' : 'Choisir un outil disponible', snapshot.preferredTool, async next => { if (next) snapshot.preferredTool = mapChecked(await window.aios.saveTool(next)).preferredTool; return 'Outil enregistré pour les prochaines ouvertures et mises à jour.'; }) : null;
    case 'theme': return mapChoice('theme', [['light', '☀ Clair'], ['dark', '☾ Sombre']], window.aiosTheme.current(), value => window.aiosTheme.set(value));
    case 'language': return mapChoice('language', [['fr', 'Français'], ['en', 'English']], window.aiosI18n?.lang || 'fr', value => window.aiosI18n.set(value));
    case 'doctor': return mapButton('doctor', 'Ouvrir le Docteur', () => go('health'));
    case 'openAgent': return mapButton('open-agent', 'Voir cet agent sur la carte', () => { window.aiosMap.openAgent(agent.path); renderMap(); });
    default: return null;
  }
}
