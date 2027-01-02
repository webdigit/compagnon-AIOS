let snapshot, selected = '', query = '', kind = '', interventionAgent = '', busy = false, view = 'office';
let draftRoots = null, settingsBusy = false, settingsMessage = '', settingsError = false;
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const button = (text, action, cls = '') => { const b = el('button', text, cls); b.onclick = action; return b; };
const pendingCategories = [
  ['pending:decisions', 'Décisions en attente', item => /Décision|Autorisation/.test(item.kind) && !item.acceptance],
  ['pending:errors', 'Erreurs ouvertes', item => item.kind === 'Erreur ouverte'],
  ['pending:prevention', 'Suivis de prévention', item => /Prévention/.test(item.kind)]
];
function matchesKind(item, value) { const category = pendingCategories.find(c => c[0] === value); return category ? category[2](item) : !value || item.kind === value; }
function openPending(category) {
  kind = category; query = ''; interventionAgent = selected; $('search').value = ''; $('kind').value = kind;
  go('interventions', selected);
}
let launchingAgent = '';
let updatingAgent = '';
const updateMessages = new Map();
const updateProgressKey = 'aios.update-progress.v1';
const updateProgress = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(updateProgressKey) || '[]');
  if (Array.isArray(saved)) for (const entry of saved.slice(0, 2000)) if (Array.isArray(entry) && typeof entry[0] === 'string' && /^\d+\.\d+\.\d+$/.test(entry[1])) updateProgress.set(entry[0], entry[1]);
} catch { /* Tracking still works in memory when local storage is unavailable. */ }
function persistUpdateProgress() { try { localStorage.setItem(updateProgressKey, JSON.stringify([...updateProgress])); } catch { /* Keep in-memory tracking. */ } }
function reconcileUpdateProgress(agents) {
  let changed = false;
  for (const agent of agents) {
    const target = updateProgress.get(agent.path);
    if (!target || !/^\d+\.\d+\.\d+$/.test(agent.version || '')) continue;
    const installed = agent.version.split('.').map(BigInt), expected = target.split('.').map(BigInt);
    const first = installed.findIndex((value, index) => value !== expected[index]);
    if (first < 0 || installed[first] > expected[first]) {
      updateProgress.delete(agent.path); changed = true;
      updateMessages.set(agent.path, { error: false, text: `Version cible ${target} atteinte · version ${agent.version} relue dans VERSION.md.` });
    }
  }
  if (changed) persistUpdateProgress();
  return changed;
}
const samePath = (a, b) => String(a || '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase() === String(b || '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
function appendUpdateProgress(parent, agent) {
  const target = updateProgress.get(agent.path); if (!target) return;
  const progress = el('p', undefined, 'update-progress'); progress.setAttribute('role', 'status');
  const running = (window.aiosTerminal?.runningSessions?.() || []).some(s => samePath(s.directory, agent.path));
  if (running || updatingAgent === agent.path) {
    const spinner = el('span', undefined, 'update-spinner'); spinner.setAttribute('aria-hidden', 'true');
    progress.append(spinner, el('span', `Mise à jour en cours dans le terminal · en attente de la version ${target}`)); parent.append(progress);
    return;
  }
  // Plus aucun terminal ouvert et la version cible n'est pas relue : la mise à jour s'est arrêtée en route.
  progress.classList.add('update-stalled');
  progress.append(el('span', `Mise à jour interrompue avant la version ${target} (version relue : ${agent.version || 'inconnue'}).`));
  const resume = button(`Reprendre la mise à jour`, () => launchCompanionUpdate(agent), 'update-companion resume-update');
  resume.type = 'button';
  resume.disabled = !!updatingAgent || !!launchingAgent || !window.aios?.updateCompanion || !activeTool(agent) || agent.updateStatus !== 'available';
  resume.title = agent.updateStatus !== 'available' ? 'Aucune version plus récente confirmée : actualisez la vue.' : activeTool(agent) ? `Rouvrir ${activeTool(agent).name} pour terminer la mise à jour ; accord demandé avant écriture.` : toolMissing(agent);
  const forget = button('Ne plus suivre', () => { updateProgress.delete(agent.path); persistUpdateProgress(); render(); }, 'skills-source forget-update');
  forget.type = 'button'; forget.title = 'Retirer l’indicateur de mise à jour, sans rien changer dans le compagnon.';
  parent.append(progress, resume, forget);
}
const launchMessages = new Map();
// L'IA d'un compagnon : la sienne (réglages ⚙), sinon l'outil par défaut. Rien si elle n'est pas disponible.
const activeTool = agent => snapshot?.tools?.find(t => t.id === (agent?.tool || snapshot.preferredTool) && t.available && t.supported);
const toolMissing = agent => agent?.tool ? 'L’IA choisie pour ce compagnon n’est pas disponible. Changez-la dans ses réglages (⚙).' : 'Choisissez un CLI disponible dans Réglages.';
function updateTerminalIndicators() {
  const key = value => value.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const running = window.aiosTerminal?.runningSessions?.() || [];
  for (const row of $('agents').querySelectorAll('.agent-nav')) {
    row.querySelector('.terminal-open-dot')?.remove();
    const sessions = running.filter(s => key(s.directory) === key(row.dataset.agentPath));
    if (!sessions.length) continue;
    const tools = [...new Set(sessions.map(s => s.toolName || 'CLI'))].join(', ');
    const dot = el('span', undefined, 'terminal-open-dot');
    dot.title = `Terminal ouvert : ${tools}`; dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', dot.title);
    row.querySelector('.agent-nav-name')?.append(dot);
  }
}
const companionSettings = el('dialog'); companionSettings.id = 'companionSettings'; companionSettings.setAttribute('aria-labelledby', 'companionSettingsTitle');
const companionForm = el('form'), companionTitle = el('h2', 'Réglages du compagnon'); companionTitle.id = 'companionSettingsTitle';
const companionLabel = el('label', 'Nom affiché dans AIOS'); companionLabel.htmlFor = 'companionDisplayName';
const companionName = el('input'); companionName.id = 'companionDisplayName'; companionName.type = 'text'; companionName.maxLength = 80; companionName.autocomplete = 'off';
const companionFolder = el('p', '', 'muted'), companionFeedback = el('p'); companionFeedback.setAttribute('role', 'status');
const companionButtons = el('div', undefined, 'settings-actions');
const companionCancel = button('Annuler', () => companionSettings.close()); companionCancel.type = 'button';
const companionReset = button('Utiliser le nom du dossier', () => saveCompanionName('')); companionReset.type = 'button';
companionReset.id = 'companionResetName';
const companionSave = button('Enregistrer', () => {}); companionSave.type = 'submit';
companionButtons.append(companionCancel, companionReset, companionSave);
companionForm.append(companionTitle, companionLabel, companionName, companionFolder, el('p', 'Ce nom est propre à AIOS. Le dossier, les fichiers et les instructions du compagnon restent inchangés.', 'muted'), companionFeedback, companionButtons);
const companionTool = el('section'); companionTool.id = 'companionTool';
const companionUpdate = el('section'); companionUpdate.id = 'companionUpdate';
const companionDelegations = el('section'); companionDelegations.id = 'companionDelegations';
const companionInstructions = el('section'); companionInstructions.id = 'companionInstructions';
const companionPilot = el('section'); companionPilot.id = 'companionPilot';
const companionDelete = el('section', undefined, 'companion-delete'); companionDelete.id = 'companionDelete';
const companionClose = button('×', () => companionSettings.close(), 'dialog-close'); companionClose.type = 'button'; companionClose.id = 'companionSettingsClose'; companionClose.title = 'Fermer'; companionClose.setAttribute('aria-label', 'Fermer les réglages du compagnon');
companionSettings.append(companionClose, companionForm, companionTool, companionUpdate, companionDelegations, companionPilot, companionInstructions, companionDelete); document.body.append(companionSettings);
// Un clic hors de la fenêtre (sur le fond assombri) la ferme.
companionSettings.addEventListener('click', event => {
  if (event.target !== companionSettings) return;
  const r = companionSettings.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) companionSettings.close();
});
const freshCompanions = new Map();
const companionCreate = el('dialog'); companionCreate.id = 'companionCreate'; companionCreate.setAttribute('aria-labelledby', 'companionCreateTitle');
const companionCreateTitle = el('h2', 'Nouveau compagnon'); companionCreateTitle.id = 'companionCreateTitle';
const companionLocations = el('fieldset'); companionLocations.id = 'companionLocations';
const companionFolderName = el('input'); companionFolderName.id = 'companionFolderName'; companionFolderName.maxLength = 80; companionFolderName.autocomplete = 'off'; companionFolderName.setAttribute('aria-label', 'Nom du dossier');
const companionCreateDisplay = el('input'); companionCreateDisplay.id = 'newCompanionDisplayName'; companionCreateDisplay.maxLength = 80; companionCreateDisplay.autocomplete = 'off'; companionCreateDisplay.setAttribute('aria-label', 'Nom affiché dans AIOS');
const companionDestination = el('p', '', 'path'); companionDestination.id = 'companionDestination';
const companionCreateFeedback = el('p'); companionCreateFeedback.id = 'companionCreateFeedback'; companionCreateFeedback.setAttribute('role', 'status');
const companionCreateActions = el('div', undefined, 'settings-actions');
const companionCreateCancel = button('Fermer', () => companionCreate.close()); companionCreateCancel.type = 'button';
const companionAddRoot = button('Ajouter un emplacement', () => addCompanionRoot()); companionAddRoot.id = 'companionAddRoot'; companionAddRoot.type = 'button';
const companionCreateConfirm = button('Créer', () => submitCompanionCreate()); companionCreateConfirm.id = 'companionCreateConfirm'; companionCreateConfirm.className = 'primary'; companionCreateConfirm.type = 'button';
companionCreateActions.append(companionCreateCancel, companionAddRoot, companionCreateConfirm);
companionCreate.append(companionCreateTitle, el('p', 'Le compagnon est créé directement dans un emplacement déjà suivi, à partir de la version publiée du gabarit. L’identité et la mission restent à définir avec le CLI.', 'muted'), companionLocations, el('label', 'Nom du dossier'), companionFolderName, el('label', 'Nom affiché dans AIOS, facultatif'), companionCreateDisplay, companionDestination, companionCreateFeedback, companionCreateActions);
document.body.append(companionCreate);
let companionCreateRoot = '', creatingCompanion = false;
function companionInside(root, directory) {
  const base = root.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
  const target = directory.replace(/\\/g, '/').toLowerCase();
  return target === base || target.startsWith(`${base}/`);
}
function renderCompanionCreate() {
  const roots = snapshot?.roots || [], version = snapshot?.release?.version;
  companionLocations.replaceChildren(el('legend', 'Emplacement'));
  if (!roots.length) companionLocations.append(el('p', 'Aucun emplacement suivi. Ajoutez le dossier dans lequel le compagnon doit être créé.', 'notice'));
  if (roots.length === 1) companionCreateRoot = roots[0];
  else if (!roots.some(root => root === companionCreateRoot)) companionCreateRoot = '';
  for (const root of roots) {
    const count = (snapshot.agents || []).filter(agent => companionInside(root, agent.path)).length;
    const label = el('label');
    const input = el('input'); input.type = 'radio'; input.name = 'companionRoot'; input.value = root; input.checked = root === companionCreateRoot;
    input.onchange = () => { companionCreateRoot = root; renderCompanionCreate(); };
    label.append(input, el('span', `${root} · ${count ? `${count} compagnon${count > 1 ? 's' : ''} déjà trouvé${count > 1 ? 's' : ''}` : 'Aucun compagnon'}`));
    companionLocations.append(label);
  }
  const folder = companionFolderName.value.trim();
  const separator = companionCreateRoot.includes('\\') ? '\\' : '/';
  companionDestination.textContent = companionCreateRoot ? `${companionCreateRoot.replace(/[\\/]+$/, '')}${folder ? separator + folder : ''}` : 'Choisissez un emplacement.';
  companionCreateConfirm.disabled = creatingCompanion || !version || !companionCreateRoot || !folder;
  companionAddRoot.disabled = creatingCompanion;
}
function openCompanionCreate() {
  if (!window.aios?.createCompanion) return;
  companionCreateRoot = snapshot.roots.length === 1 ? snapshot.roots[0] : '';
  companionFolderName.value = ''; companionCreateDisplay.value = ''; companionCreateFeedback.textContent = '';
  renderCompanionCreate();
  if (!snapshot.release?.version) companionCreateFeedback.textContent = snapshot.release?.error || 'La version publiée du gabarit n’est pas confirmée. Actualisez, puis réessayez.';
  companionCreate.showModal(); companionFolderName.focus();
}
companionFolderName.oninput = () => renderCompanionCreate();
async function addCompanionRoot() {
  if (creatingCompanion) return;
  const picked = await window.aios.chooseDirectory();
  if (!picked?.length) return;
  const before = new Set(snapshot.roots.map(root => root.replace(/\\/g, '/').toLowerCase()));
  const saved = await window.aios.saveRoots([...snapshot.roots, ...picked]);
  if (!saved.ok) { companionCreateFeedback.textContent = saved.error; return; }
  snapshot = await window.aios.snapshot();
  const added = saved.roots.filter(root => !before.has(root.replace(/\\/g, '/').toLowerCase()));
  companionCreateRoot = added.length === 1 ? added[0] : snapshot.roots.length === 1 ? snapshot.roots[0] : '';
  render(); renderCompanionCreate();
}
async function submitCompanionCreate() {
  if (creatingCompanion || companionCreateConfirm.disabled) return;
  creatingCompanion = true; companionCreateFeedback.textContent = 'Création du compagnon…'; renderCompanionCreate();
  try {
    const result = await window.aios.createCompanion(companionCreateRoot, companionFolderName.value, companionCreateDisplay.value);
    if (!result.ok) throw Error(result.error);
    companionCreate.close();
    snapshot = await window.aios.snapshot();
    window.aiosTerminal?.setDecisions?.(snapshot.agents);
    if (pairsChanged && companionSettings.open && !settingPair) renderCompanionPilot();
    const agent = snapshot.agents.find(item => item.path.replace(/\\/g, '/').toLowerCase() === result.path.replace(/\\/g, '/').toLowerCase());
    if (!agent) throw Error('Le compagnon a été créé, mais la relecture ne le trouve pas.');
    freshCompanions.set(agent.path, { version: result.version });
    launchMessages.set(agent.path, { error: false, text: `Compagnon ${result.version} créé. Commencer avec le CLI ouvre la première session : rien n’est écrit avant votre accord.` });
    go('desktop', agent.path);
  } catch (e) { companionCreateFeedback.textContent = e.message; }
  finally { creatingCompanion = false; if (companionCreate.open) renderCompanionCreate(); }
}
let settingsCompanion = null, renamingCompanion = false;
const companionCog = button('⚙', () => {
  if (renamingCompanion) return;
  const agent = snapshot.agents.find(a => a.path === selected); if (!agent) return;
  settingsCompanion = agent; deletingCompanion = null; companionToolFeedback = null; companionModelFeedback = null; modelTyping.delete('companionModel'); companionName.value = agent.name; companionFeedback.textContent = '';
  companionFolder.textContent = `Dossier : ${agent.folderName || agent.name}`;
  renderCompanionUpdate();
  companionSettings.showModal(); companionName.focus(); companionName.select();
}, 'companion-cog');
companionCog.id = 'companionCog'; companionCog.title = 'Réglages du compagnon'; companionCog.setAttribute('aria-label', 'Réglages du compagnon'); companionCog.setAttribute('aria-haspopup', 'dialog'); companionCog.hidden = true;
const companionTitlebar = el('div', undefined, 'companion-titlebar'); $('heading').before(companionTitlebar); companionTitlebar.append($('heading'), companionCog);
companionForm.onsubmit = event => { event.preventDefault(); saveCompanionName(companionName.value); };
async function saveCompanionName(value) {
  if (!settingsCompanion || renamingCompanion) return;
  renamingCompanion = true; companionCog.disabled = true;
  for (const b of [companionSave, companionReset, companionCancel]) b.disabled = true;
  companionFeedback.textContent = 'Enregistrement…';
  try {
    const directory = settingsCompanion.path, result = await window.aios.renameAgent(directory, value);
    if (!result.ok) throw Error(result.error);
    const agent = snapshot.agents.find(a => a.path === directory); if (agent) { agent.name = result.name; agent.folderName = result.folderName; }
    window.aiosTerminal?.renameAgent?.(directory, result.name);
    companionSettings.close(); render(); await reload();
  } catch (e) { companionFeedback.textContent = e.message; }
  finally { renamingCompanion = false; companionCog.disabled = false; for (const b of [companionSave, companionReset, companionCancel]) b.disabled = false; if (companionSettings.open) renderCompanionUpdate(); }
}
const updateStatusLabels = { current: 'À jour', ahead: 'Version supérieure à la dernière publiée', 'unknown-version': 'Version installée à vérifier', unverified: 'Vérification GitHub indisponible' };
// Supprimer le compagnon : en deux temps. AIOS donne un code à 4 chiffres ; il faut recopier le nom du
// dossier et ce code. Le dossier entier part dans la corbeille du système, jamais effacé.
let deletingCompanion = null;
function renderCompanionDelete() {
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionDelete.replaceChildren(); if (!agent || !window.aios?.prepareAgentDeletion) return;
  companionDelete.append(el('h3', 'Supprimer ce compagnon'), el('p', 'Le dossier entier du compagnon, sa mémoire comprise, part dans la corbeille de l’ordinateur. Vous pouvez l’en sortir tant qu’elle n’est pas vidée.', 'muted'));
  const feedback = el('p'); feedback.setAttribute('role', 'status');
  const plan = deletingCompanion?.path === agent.path ? deletingCompanion : null;
  if (!plan) {
    companionDelete.append(button('Supprimer ce compagnon…', async () => {
      feedback.textContent = 'Vérification…';
      const result = await window.aios.prepareAgentDeletion(agent.path);
      if (!result.ok) { feedback.textContent = result.error; feedback.className = 'warning'; return; }
      deletingCompanion = { ...result, path: agent.path }; renderCompanionDelete();
    }, 'danger delete-companion'), feedback);
    return;
  }
  companionDelete.append(el('p', `Dossier : ${plan.path}`, 'muted'));
  if (plan.references.length) companionDelete.append(el('p', `Attention : ${plan.references.map(r => `${r.name} (${r.file})`).join(', ')} cite encore ce compagnon. AIOS ne modifie pas ces fichiers : demandez ensuite au pilote de retirer la ligne.`, 'warning'));
  const codeLine = el('p'); codeLine.append('Code à recopier : ', el('strong', plan.code, 'delete-code'), ' (valable 3 minutes, une seule fois)');
  const folderLabel = el('label', `Recopiez le nom du dossier : ${plan.folder}`), folderInput = el('input'); folderInput.id = 'deleteFolder'; folderLabel.htmlFor = folderInput.id; folderInput.autocomplete = 'off'; folderInput.spellcheck = false;
  const codeLabel = el('label', 'Recopiez le code'), codeInput = el('input'); codeInput.id = 'deleteCode'; codeLabel.htmlFor = codeInput.id; codeInput.autocomplete = 'off'; codeInput.inputMode = 'numeric'; codeInput.maxLength = 4;
  const confirm = button('Mettre à la corbeille', async () => {
    confirm.disabled = cancel.disabled = true; feedback.className = ''; feedback.textContent = 'Mise à la corbeille…';
    const result = await window.aios.deleteAgent(agent.path, plan.token, folderInput.value, codeInput.value);
    deletingCompanion = null;
    if (!result.ok) { renderCompanionDelete(); const note = companionDelete.querySelector('[role="status"]'); if (note) { note.textContent = result.error; note.className = 'warning'; } return; }
    companionSettings.close(); if (selected === agent.path) selected = '';
    departed.set(pathKey(agent.path), { key: agent.path, name: agent.name, at: Date.now() }); snapshot = withoutDeparted(snapshot);
    go('office'); await reload(); $('status').textContent = `${result.folder} est dans la corbeille de l’ordinateur.`;
  }, 'danger delete-confirm');
  confirm.disabled = true;
  const check = () => { confirm.disabled = folderInput.value.trim() !== plan.folder || codeInput.value.trim() !== plan.code; };
  folderInput.oninput = codeInput.oninput = check;
  const cancel = button('Annuler', () => { deletingCompanion = null; renderCompanionDelete(); });
  const actions = el('div', undefined, 'settings-actions'); actions.append(cancel, confirm);
  companionDelete.append(codeLine, folderLabel, folderInput, codeLabel, codeInput, feedback, actions);
  folderInput.focus();
}
// L'IA de ce compagnon : propre à AIOS et à cet ordinateur, rien n'est écrit chez l'agent.
let companionToolFeedback = null, companionModelFeedback = null;
function renderCompanionTool() {
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionTool.replaceChildren(); if (!agent || !window.aios?.saveAgentTool) return;
  const tools = snapshot.tools || [], standard = tools.find(t => t.id === snapshot.preferredTool);
  const select = el('select'); select.id = 'companionToolChoice'; select.setAttribute('aria-label', 'IA de ce compagnon');
  select.append(new Option(standard ? `Par défaut (${standard.name})` : 'Par défaut', ''));
  for (const t of tools.filter(t => t.supported)) { const o = new Option(`${t.name}${t.available ? '' : ' · indisponible'}`, t.id); o.disabled = !t.available; select.append(o); }
  select.value = agent.tool || '';
  const note = el('p', companionToolFeedback?.path === agent.path ? companionToolFeedback.text : '', companionToolFeedback?.error ? 'warning' : 'muted'); note.setAttribute('role', 'status');
  select.onchange = async () => {
    select.disabled = true;
    try {
      const result = await window.aios.saveAgentTool(agent.path, select.value); if (!result.ok) throw Error(result.error);
      agent.tool = result.tool; companionToolFeedback = { path: agent.path, text: 'Enregistré pour les prochaines ouvertures. Une session déjà ouverte garde son IA.' };
    } catch (e) { companionToolFeedback = { path: agent.path, error: true, text: e.message }; }
    if (settingsCompanion?.path === agent.path) renderCompanionUpdate();
    renderAgentActions(snapshot.agents.find(a => a.path === selected));
    companionTool.querySelector('select')?.focus();
  };
  companionTool.append(el('h3', 'IA de ce compagnon'), select, note, el('p', 'Sa mémoire et ses règles le suivent d’une IA à l’autre. Ses connecteurs, eux, se règlent dans chaque IA.', 'muted'));
  // Son modèle, pour l'IA qui le fait travailler : écrit chez lui, dans modele.md.
  const provider = agent.tool || snapshot.preferredTool; if (!provider || !window.aios.saveAgentModel) return;
  const own = agent.models?.[provider], feedback = companionModelFeedback?.path === agent.path ? companionModelFeedback : null, redraw = () => { if (settingsCompanion?.path === agent.path && companionSettings.open) renderCompanionTool(); };
  const save = async next => {
    try { await saveModel([agent], provider, next); companionModelFeedback = { path: agent.path, text: MODEL_SAVED }; } catch (e) { companionModelFeedback = { path: agent.path, error: true, text: e.message }; }
    redraw(); companionTool.querySelector('[data-key="companionModel-select"]')?.focus(); return !companionModelFeedback.error;
  };
  const modelNote = el('p', feedback?.text || (own?.reset && !own.model ? `${own.reset.model} n’était plus disponible : remis en automatique${own.reset.date ? ` le ${own.reset.date}` : ''}.` : ''), feedback?.error ? 'warning' : 'muted'); modelNote.setAttribute('role', 'status');
  companionTool.append(el('h3', 'Son modèle'), ...modelSelect('companionModel', provider, own?.model || '', false, save, redraw), modelNote);
}
function renderCompanionUpdate() {
  renderCompanionTool(); renderCompanionDelegations(); renderCompanionInstructions(); renderCompanionPilot(); renderCompanionDelete();
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionUpdate.replaceChildren(); if (!agent) return;
  companionUpdate.append(el('h3', 'Mise à jour du compagnon'), el('p', agent.version ? `Version installée : ${agent.version}` : 'Version installée non renseignée.', 'muted'));
  appendUpdateProgress(companionUpdate, agent);
  if (agent.updateStatus === 'available' && !updateProgress.has(agent.path)) {
    companionUpdate.append(el('p', `Version ${snapshot.release.version} disponible.`, 'update-hint'));
    const action = button(updatingAgent === agent.path ? 'Ouverture…' : `Mettre à jour avec ${activeTool(agent)?.name || 'le CLI'}`, async () => {
      const opened = await launchCompanionUpdate(agent);
      if (opened && settingsCompanion?.path === agent.path) companionSettings.close();
    }, 'update-companion');
    action.id = 'companionUpdateButton'; action.type = 'button';
    action.disabled = !!updatingAgent || !!launchingAgent || renamingCompanion || !window.aios?.updateCompanion || !activeTool(agent);
    companionUpdate.append(action, el('p', activeTool(agent) ? 'Ouvre le terminal pour analyser la mise à jour. Accord demandé avant toute modification. Le changement de nom s’enregistre séparément.' : toolMissing(agent), 'muted'));
  } else if (agent.updateStatus === 'available') companionUpdate.append(el('p', `Version ${snapshot.release.version} disponible. Le bouton revient quand la version cible est relue.`, 'update-hint'));
  else companionUpdate.append(el('p', updateStatusLabels[agent.updateStatus] || updateStatusLabels.unverified, 'update-state'));
  const message = updateMessages.get(agent.path);
  if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); companionUpdate.append(note); }
}
const delegationMessages = new Map();
let changingDelegation = false;
function renderCompanionDelegations() {
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionDelegations.replaceChildren(); if (!agent) return;
  const list = agent.delegations || [];
  companionDelegations.append(el('h3', 'Délégations'));
  if (!list.length) { companionDelegations.append(el('p', 'Aucune délégation dans capabilities.md. Elles arrivent avec la version 0.46.0 du gabarit.', 'muted')); return; }
  companionDelegations.append(el('p', 'Décisions que l’agent prend seul au démarrage, puis annonce. AIOS n’écrit rien : chaque changement ouvre le terminal et demande à l’agent de modifier sa ligne.', 'muted'));
  const running = !!window.aiosTerminal?.runningSessions?.().some(s => samePath(s.directory, agent.path));
  const canSend = !!window.aios?.changeDelegation && !!activeTool(agent) && !running && !changingDelegation;
  for (const d of list) {
    const row = el('div', undefined, 'delegation-row'); row.dataset.delegation = d.name;
    const head = el('div', undefined, 'delegation-head');
    const state = el('span', d.state === 'active' ? 'Active' : d.state === 'retirée' ? 'Retirée' : 'État non reconnu', `delegation-state ${d.state === 'active' ? 'is-active' : ''}`);
    head.append(el('strong', d.name), state); row.append(head, el('p', d.threshold || 'Seuil non renseigné', 'delegation-threshold'));
    const progress = delegationProgressText(d, agent.delegationProgress);
    if (progress) row.append(el('p', progress.text, progress.reached ? 'delegation-progress is-reached' : 'delegation-progress'));
    const actions = el('div', undefined, 'delegation-actions');
    const toggle = button(d.state === 'active' ? 'Retirer' : 'Activer', () => sendDelegation(agent, { name: d.name, action: d.state === 'active' ? 'retire' : 'activate' }));
    toggle.type = 'button'; toggle.disabled = !canSend || !['active', 'retirée'].includes(d.state); actions.append(toggle);
    if (d.value !== null) {
      const input = el('input'); input.type = 'number'; input.min = d.unit === '%' ? '0' : '1'; input.max = d.unit === '%' ? '1000' : '100'; input.step = '1'; input.value = String(d.value);
      input.setAttribute('aria-label', `Nouveau seuil pour ${d.name}${d.unit ? ` (${d.unit})` : ''}`); input.className = 'delegation-value';
      const change = button('Changer le seuil', () => sendDelegation(agent, { name: d.name, action: 'threshold', value: Number(input.value) }));
      change.type = 'button'; change.disabled = !canSend;
      actions.append(input, el('span', d.unit, 'muted'), change);
    }
    row.append(actions); companionDelegations.append(row);
  }
  if (running) companionDelegations.append(el('p', 'Un terminal est ouvert pour ce compagnon : arrêtez-le pour envoyer une demande.', 'update-hint'));
  else if (!window.aios?.changeDelegation) companionDelegations.append(el('p', 'Disponible dans l’application de bureau et dans l’app Claude.', 'muted'));
  else if (!activeTool(agent)) companionDelegations.append(el('p', toolMissing(agent), 'muted'));
  const message = delegationMessages.get(agent.path);
  if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); companionDelegations.append(note); }
}
// Le pilote et ses membres (gabarit 0.48.0 et 0.49.0) : deux accords, chacun une case par membre et un
// bouton pour toute l'équipe. AIOS pose seulement un reçu chez le membre et chez le pilote ; l'agent
// ouvre lui-même sa capacité.
const pilotMessages = new Map();
let settingPilot = false;
const versionAtLeast = (version, minor) => { const m = /^0\.(\d+)\./.exec(version || ''); return !!m && Number(m[1]) >= minor; };
// Un chemin affiché garde le séparateur du dossier de l'agent (« \ » sous Windows).
const nativePath = (base, relative) => { const sep = base.includes('\\') ? '\\' : '/'; return base + sep + relative.split('/').join(sep); };
const PILOT_ACCORDS = {
  maintenance: { state: 'pilotMaintenance', minor: 48, toggle: p => `${p} peut décider de sa maintenance`, granted: (p, who) => `C’est fait : ${p} décide de la maintenance de ${who}. Chacun l’inscrit à sa prochaine session.`, withdrawn: who => `C’est fait : tu reprends la maintenance de ${who}. Elle vaut dès leur prochaine session.`, count: (p, n, total) => `${p} décide de la maintenance de ${n} membre${n > 1 ? 's' : ''} sur ${total}` },
  practices: { state: 'pilotPractices', minor: 53, toggle: p => `Suit les bonnes pratiques de l’équipe de ${p}`, granted: (p, who) => `C’est fait : ${who} suivra les bonnes pratiques admises à la réunion de ${p}. Chacun l’inscrit à sa prochaine session.`, withdrawn: who => `C’est fait : ${who} ne suit plus les bonnes pratiques communes.`, count: (p, n, total) => `${n} membre${n > 1 ? 's' : ''} sur ${total} sui${n > 1 ? 'vent' : 't'} les bonnes pratiques de ${p}` },
  update: { state: 'pilotUpdate', minor: 49, toggle: p => `${p} peut le mettre à jour du gabarit`, granted: (p, who) => `C’est fait : ${p} pourra mettre ${who} à jour à chaque nouvelle version. Chacun l’inscrit à sa prochaine session.`, withdrawn: who => `C’est fait : tu reprends les mises à jour de ${who}.`, count: (p, n, total) => `${p} met à jour ${n} membre${n > 1 ? 's' : ''} sur ${total}` }
};
function pilotTeam(agent) {
  for (const g of snapshot?.coordination?.groups || []) {
    const member = g.members.find(m => m.status === 'resolved' && samePath(m.targetPath, agent.path));
    if (member) return { group: g, member, pilot: snapshot.agents.find(a => samePath(a.path, g.coordinatorPath)) };
  }
  return null;
}
const pilotGranted = (agent, pilotPath, kind = 'maintenance') => { const r = agent?.[PILOT_ACCORDS[kind].state]?.asMember; return !!r && r.status === 'granted' && samePath(r.pilotPath, pilotPath); };
// Canal de décision fermé (colonne « Décisions » de equipe.md) : AIOS ne l'écrit pas, il envoie la demande
// dans le terminal du coordinateur, qui montre la ligne avant et après.
// Le canal se déclare des deux côtés : « Décisions » et « Ce qu'il m'adresse » chez le pilote,
// « Coordonné par » et « Son dossier d'échange » chez le membre. Un clic ouvre les deux demandes.
const channelClosed = m => m.decisions !== 'oui' || !m.address || /^(aucun|aucune|-|—)$/i.test(m.address);
let openingChannel = false;
function channelButton(pilot, members, label, key, rerender) {
  const b = button(label, () => openTeamChannel(pilot, members, key, rerender)); b.type = 'button'; b.className = 'channel-open';
  b.disabled = openingChannel || !window.aios?.openTeamChannel || !window.aios?.openMemberChannel || !activeTool(pilot) || !members.length;
  return b;
}
async function openTeamChannel(pilot, members, key, rerender) {
  if (openingChannel || !members.length) return;
  openingChannel = true; pilotMessages.delete(key); rerender();
  const done = [];
  try {
    const result = await window.aios.openTeamChannel(pilot.path, members.map(m => m.name));
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session); done.push(pilot.name);
    for (const m of members) {
      const r = await window.aios.openMemberChannel(m.targetPath, pilot.path);
      if (!r.ok) throw Error(`${m.name} : ${r.error}`);
      await window.aiosTerminal.open(r.session); done.push(m.name);
    }
    pilotMessages.set(key, { error: false, text: `Demandes envoyées dans les terminaux de ${done.join(', ')}. Chacun montre ses lignes avant et après ; actualisez ensuite.` });
    if (companionSettings.open) companionSettings.close();
  } catch (e) { pilotMessages.set(key, { error: true, text: done.length ? `Envoyé à ${done.join(', ')}, puis arrêt. ${e.message}` : e.message }); }
  finally { openingChannel = false; rerender(); }
}
function pilotMemberControl(agent, rerender) {
  const team = pilotTeam(agent); if (!team?.pilot) return null;
  const box = el('div', undefined, 'pilot-maintenance'), late = [];
  for (const [kind, accord] of Object.entries(PILOT_ACCORDS)) {
    const label = el('label', undefined, 'pilot-toggle'), input = el('input'); input.type = 'checkbox';
    input.checked = pilotGranted(agent, team.pilot.path, kind); input.dataset.accord = kind;
    input.disabled = settingPilot || !window.aios?.setPilotMaintenance;
    input.addEventListener('change', () => setPilot(team.pilot, [agent], input.checked ? 'granted' : 'withdrawn', rerender, kind, agent.path));
    label.append(input, el('span', accord.toggle(team.pilot.name)));
    box.append(label);
    if (!versionAtLeast(agent.version, accord.minor)) late.push(accord.minor);
  }
  if (late.length) box.append(el('p', `Il faudra que ce compagnon passe au gabarit 0.${Math.max(...late)}.0 pour appliquer ${late.length > 1 ? `${late.length} de ces cases` : 'une de ces cases'}.`, 'muted'));
  if (channelClosed(team.member)) box.append(el('p', `Le canal de décision n’est pas ouvert dans equipe.md de ${team.pilot.name} : l’agent ne pourra pas l’appliquer.`, 'warning'), channelButton(team.pilot, [team.member], 'Ouvrir le canal', agent.path, rerender));
  const message = pilotMessages.get(agent.path);
  if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); box.append(note); }
  return box;
}
function renderCompanionPilot() {
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionPilot.replaceChildren(); if (!agent) return;
  const own = (snapshot.coordination?.groups || []).find(g => samePath(g.coordinatorPath, agent.path));
  const member = pilotMemberControl(agent, renderCompanionPilot), relay = pairRelayControl(agent);
  if (relay) companionPilot.append(relay);
  if (!own && !member) return;
  companionPilot.append(el('h3', 'Le pilote et ses membres'),
    el('p', 'Maintenance : le pilote tranche, à la place de l’agent, ce qui reste de sa maintenance (ce qui sort d’un fichier trop lourd, un doublon qui diffère, les règles qui ne mûrissent pas). Il archive, il ne supprime jamais. Jamais un grade, ni sa propre maintenance.', 'muted'),
    el('p', 'Mise à jour : à chaque nouvelle version du gabarit, le pilote demande à l’agent de migrer, et l’agent le fait seul. Il archive d’abord ce qu’il remplace, et ce qui attend ton accord t’attend toujours. Tout se défait d’un mot.', 'muted'),
    el('p', 'Bonnes pratiques : l’agent applique les pratiques communes adoptées à la réunion d’équipe, après le contrôle du Responsable qualité. Elles cèdent toujours devant ses règles et tes décisions. Une case, une fois : rien d’autre à valider ensuite.', 'muted'));
  if (member) companionPilot.append(member);
  if (own) {
    const members = own.members.filter(m => m.status === 'resolved' && m.targetPath).map(m => snapshot.agents.find(a => samePath(a.path, m.targetPath))).filter(Boolean);
    if (!members.length) { companionPilot.append(el('p', 'Aucun membre de equipe.md n’est retrouvé dans les dossiers parcourus.', 'muted')); return; }
    const closed = own.members.filter(m => m.status === 'resolved' && m.targetPath && channelClosed(m));
    if (closed.length) {
      const row = el('div', undefined, 'pilot-maintenance');
      row.append(el('p', `Canal de décision pas ouvert dans equipe.md pour ${closed.map(m => m.name).join(', ')} : ${closed.length > 1 ? 'ces membres ne pourront' : 'ce membre ne pourra'} appliquer aucun des deux accords.`, 'warning'), channelButton(agent, closed, closed.length > 1 ? `Ouvrir le canal pour ces ${closed.length} membres` : 'Ouvrir le canal', agent.path, renderCompanionPilot));
      companionPilot.append(row);
    }
    for (const [kind, accord] of Object.entries(PILOT_ACCORDS)) {
      const granted = members.filter(m => pilotGranted(m, agent.path, kind));
      const row = el('div', undefined, 'pilot-maintenance');
      row.append(el('p', `${accord.count(agent.name, granted.length, members.length)}${granted.length ? ` : ${granted.map(m => m.name).join(', ')}` : ''}.`));
      const actions = el('div', undefined, 'delegation-actions');
      const all = button('Pour toute l’équipe', () => setPilot(agent, members.filter(m => !pilotGranted(m, agent.path, kind)), 'granted', renderCompanionPilot, kind, agent.path)); all.type = 'button'; all.id = { maintenance: 'pilotGrantAll', update: 'pilotUpdateGrantAll', practices: 'pilotPracticesGrantAll' }[kind];
      const none = button('Tout reprendre', () => setPilot(agent, granted, 'withdrawn', renderCompanionPilot, kind, agent.path)); none.type = 'button'; none.id = { maintenance: 'pilotWithdrawAll', update: 'pilotUpdateWithdrawAll', practices: 'pilotPracticesWithdrawAll' }[kind];
      all.disabled = settingPilot || !window.aios?.setPilotMaintenance || granted.length === members.length;
      none.disabled = settingPilot || !window.aios?.setPilotMaintenance || !granted.length;
      actions.append(all, none); row.append(actions);
      if (kind === 'update') {
        const behind = members.filter(m => !m.version || m.version !== agent.version);
        row.append(el('p', behind.length ? `Pas à la version de ${agent.name} (${agent.version || 'version inconnue'}) : ${behind.map(m => `${m.name} (${m.version || 'version inconnue'})`).join(', ')}.` : `Toute l’équipe est à la version de ${agent.name}${agent.version ? ` (${agent.version})` : ''}.`, 'muted'));
      }
      companionPilot.append(row);
    }
    companionPilot.append(pilotRoundControl(agent), ...[queueControl(agent)].filter(Boolean), meetingControl(agent));
    const message = pilotMessages.get(agent.path);
    if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); companionPilot.append(note); }
  }
  if (!window.aios?.setPilotMaintenance) companionPilot.append(el('p', 'Disponible dans l’application de bureau et dans l’app Claude.', 'muted'));
}
// La tournée du pilote : AIOS lance son passage de coordination, à l'ouverture, une fois par intervalle.
// Seulement pour un pilote qui a reçu au moins un accord, sans terminal ouvert chez lui.
// Accords présents chez les agents mais pas donnés sur cet ordinateur : une seule confirmation pour tous.
const unrecordedBox = el('section', undefined, 'unrecorded-agreements'); unrecordedBox.id = 'unrecordedAgreements'; unrecordedBox.hidden = true;
document.querySelector('.pagehead').before(unrecordedBox);
// Un agent qu'un échange attend, mais que son terminal ouvert retient (pair-relay.mjs, freeOrHold).
const heldBox = el('section', undefined, 'unrecorded-agreements'); heldBox.id = 'heldAgents'; heldBox.hidden = true;
unrecordedBox.after(heldBox);
let freeing = false, heldError = '', heldShown = '';
function renderHeld() {
  const list = window.aios?.releaseAgent ? snapshot?.heldAgents || [] : [], now = JSON.stringify([list, freeing, heldError]);
  if (now === heldShown) return; heldShown = now;
  heldBox.hidden = !list.length && !heldError; heldBox.replaceChildren();
  for (const h of list) {
    const actions = el('div', undefined, 'delegation-actions');
    const free = button(`Libérer ${h.name}`, () => freeAgent(h)), see = button('Voir son terminal', () => window.aiosTerminal.open({ id: h.id }));
    free.type = see.type = 'button'; free.disabled = freeing; free.dataset.free = h.path; actions.append(free, see);
    heldBox.append(el('h2', `${h.name} est retenu par son terminal ouvert`),
      el('p', h.count > 1 ? `${h.count} missions l’attendent.` : 'Une mission l’attend.'),
      el('p', h.said ? 'Il a dit avoir fini, mais tu as écrit ou cliqué dans son terminal depuis : AIOS ne le ferme pas seul.' : 'Son terminal se tait depuis dix minutes, mais il n’a pas dit avoir fini : il attend peut-être ta réponse.'),
      el('p', 'Libérer ferme ce terminal. Les fichiers déjà enregistrés restent, et la suite part dès qu’il est au repos.', 'muted'), actions);
  }
  if (heldError) { const note = el('p', heldError, 'warning'); note.setAttribute('role', 'alert'); heldBox.append(note); }
}
async function freeAgent(h) {
  if (freeing) return; freeing = true; heldError = ''; renderHeld();
  try { const r = await window.aios.releaseAgent(h.path, h.id); if (!r?.ok) throw Error(r?.error || 'Terminal non fermé.'); } catch (e) { heldError = e.message; }
  finally { freeing = false; await reload(); renderHeld(); if (heldError) setTimeout(() => { heldError = ''; renderHeld(); }, 15000); }
}
let settlingAgreements = false, agreementsMessage = null;
function renderUnrecorded() {
  const list = window.aios?.confirmAgreements ? snapshot?.unrecordedAgreements || [] : [];
  unrecordedBox.hidden = !list.length && !agreementsMessage; unrecordedBox.replaceChildren();
  if (list.length) {
    unrecordedBox.append(el('h2', `${list.length} accord${list.length > 1 ? 's' : ''} à confirmer`),
      el('p', 'Ces accords sont dans les dossiers de tes agents, mais AIOS n’a pas gardé la trace que tu les as donnés sur cet ordinateur. C’est normal après une mise à jour d’AIOS ou sur un nouvel ordinateur. AIOS ne lance rien seul sur leur base tant que tu ne les as pas confirmés.'));
    const items = el('ul');
    for (const a of list) {
      const li = el('li'); li.append(el('strong', a.member), el('span', ' · '), el('span', PILOT_ACCORDS[a.kind].toggle(a.pilot)), el('span', ` · ${new Date(a.at).toLocaleDateString(window.aiosI18n?.locale || 'fr-FR')}`)); items.append(li);
    }
    const actions = el('div', undefined, 'delegation-actions');
    const yes = button('Je les ai donnés, confirmer', () => settleAgreements(list, true)), no = button('Retirer ces accords', () => settleAgreements(list, false));
    yes.type = no.type = 'button'; yes.id = 'agreementsConfirm'; no.id = 'agreementsWithdraw'; yes.disabled = no.disabled = settlingAgreements;
    actions.append(yes, no); unrecordedBox.append(items, actions);
  }
  if (agreementsMessage) { const note = el('p', agreementsMessage.text, agreementsMessage.error ? 'warning' : 'update-message'); note.setAttribute('role', agreementsMessage.error ? 'alert' : 'status'); unrecordedBox.append(note); }
}
async function settleAgreements(list, confirmed) {
  if (settlingAgreements) return;
  settlingAgreements = true; agreementsMessage = null; renderUnrecorded();
  try {
    if (confirmed) { const result = await window.aios.confirmAgreements(list); if (!result.ok) throw Error(result.error); }
    else for (const a of list) { const result = await window.aios.setPilotMaintenance(a.pilotPath, [a.memberPath], 'withdrawn', a.kind); if (!result.ok) throw Error(`${a.member} : ${result.error}`); }
    agreementsMessage = { error: false, text: confirmed ? 'Accords confirmés sur cet ordinateur.' : 'Accords retirés. Chaque agent le lira à sa prochaine session.' };
  } catch (e) { agreementsMessage = { error: true, text: e.message }; }
  finally { settlingAgreements = false; await reload(); render(); if (agreementsMessage && !agreementsMessage.error) setTimeout(() => { agreementsMessage = null; renderUnrecorded(); }, 8000); }
}
let roundsChecked = false, startingRound = false;
const ROUND_CHOICES = [[6, 'toutes les 6 h'], [12, 'toutes les 12 h'], [24, '1 fois par jour'], [48, 'tous les 2 jours'], [72, 'tous les 3 jours'], [168, '1 fois par semaine']];
const teamMembers = pilot => ((snapshot?.coordination?.groups || []).find(g => samePath(g.coordinatorPath, pilot.path))?.members || []).filter(m => m.status === 'resolved' && m.targetPath).map(m => snapshot.agents.find(a => samePath(a.path, m.targetPath))).filter(Boolean);
// Un accord qu'AIOS n'a pas enregistré sur cet ordinateur ne lance rien seul (voir agreement-journal.mjs).
const pilotHasAccord = pilot => teamMembers(pilot).some(m => Object.keys(PILOT_ACCORDS).some(kind => pilotGranted(m, pilot.path, kind) && m[PILOT_ACCORDS[kind].state].asMember.recorded !== false));
const roundDue = (r, now = Date.now()) => !!r?.enabled && (!r.last || now - Date.parse(r.last) >= r.hours * 3600000);
async function autoPilotRounds() {
  if (!window.aios?.startPilotRound) return;
  const running = new Set((window.aiosTerminal?.runningSessions?.() || []).map(s => s.directory.toLowerCase()));
  for (const pilot of (snapshot?.agents || []).filter(a => a.team && activeTool(a) && roundDue(a.pilotRound) && pilotHasAccord(a) && !running.has(a.path.toLowerCase()))) await startPilotRound(pilot, true);
}
async function startPilotRound(pilot, auto = false) {
  if (startingRound) return;
  startingRound = true; pilotMessages.delete(pilot.path); if (companionSettings.open) renderCompanionPilot();
  try {
    const result = await window.aios.startPilotRound(pilot.path);
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session);
    pilot.pilotRound = { ...pilot.pilotRound, last: new Date().toISOString() };
    pilotMessages.set(pilot.path, { error: false, text: `${auto ? 'Tournée lancée à l’ouverture d’AIOS' : 'Tournée lancée'} dans le terminal de ${pilot.name}.` });
    if (companionSettings.open && !auto) companionSettings.close();
  } catch (e) { pilotMessages.set(pilot.path, { error: true, text: e.message }); }
  finally { startingRound = false; if (companionSettings.open) renderCompanionPilot(); }
}
// La mise à jour demandée par le pilote, menée sur le poste (gabarit 0.55.0) : quand un membre a une mission U
// sans réponse, ou y a répondu qu'elle attend un hôte qui écrit, AIOS ouvre sa session dans son terminal.
// Une fois par mission et par réponse, tant que la tournée automatique du pilote est active.
const memberUpdateAttempts = new Set();
let startingMemberUpdate = false;
async function autoMemberUpdates() {
  if (!window.aios?.startMemberUpdate || startingMemberUpdate) return;
  const running = new Set((window.aiosTerminal?.runningSessions?.() || []).map(s => s.directory.toLowerCase()));
  for (const pilot of (snapshot?.agents || []).filter(a => a.team && a.pilotRound?.enabled !== false && a.memberUpdates?.length)) {
    for (const u of pilot.memberUpdates) {
      const attempt = `${u.member}|${u.mission}|${u.replyStamp || ''}`.toLowerCase();
      if (running.has(u.member.toLowerCase()) || !activeTool(snapshot.agents.find(a => samePath(a.path, u.member))) || memberUpdateAttempts.has(attempt)) continue;
      memberUpdateAttempts.add(attempt);
      startingMemberUpdate = true;
      try {
        const result = await window.aios.startMemberUpdate(u.member, pilot.path);
        if (!result.ok) throw Error(result.error);
        running.add(u.member.toLowerCase());
        pilotMessages.set(pilot.path, { error: false, text: `Mise à jour de ${u.name} (mission ${u.mission}) lancée dans son terminal, sur le poste.` });
      } catch (e) { pilotMessages.set(pilot.path, { error: true, text: `${u.name} : ${e.message}` }); }
      finally { startingMemberUpdate = false; if (companionSettings.open) renderCompanionPilot(); }
    }
  }
}
// Le soin demandé au nom du pilote (pilot-care.mjs) : un membre au repos signalé par le Docteur reçoit la
// demande de correctif, une seule fois par problème. Un patient à la fois, trois propositions en attente au plus.
const CARE_WAITING_MAX = 3;
let startingCare = false;
async function autoPilotCare() {
  if (!window.aios?.startPilotCare || startingCare) return;
  const running = window.aiosTerminal?.runningSessions?.() || [];
  if (running.filter(s => s.mode === 'health').length >= CARE_WAITING_MAX) return;
  const agent = (snapshot?.agents || []).find(a => a.pilotCare && !a.background && activeTool(a) && !running.some(s => samePath(s.directory, a.path)));
  if (!agent) return;
  const { pilot, pilotPath } = agent.pilotCare;
  startingCare = true;
  try {
    const result = await window.aios.startPilotCare(agent.path);
    if (!result.ok) throw Error(result.error);
    agent.pilotCare = null;
    await window.aiosTerminal.open(result.session, { background: true });
    pilotMessages.set(pilotPath, { error: false, text: result.session.unattended ? `${pilot} a demandé une réparation simple pour ${agent.name}. Rien à faire de ton côté.` : `${pilot} a demandé un correctif pour ${agent.name}. La proposition t’attend dans son terminal.` });
  } catch (e) { pilotMessages.set(pilotPath, { error: true, text: `${agent.name} : ${e.message}` }); }
  finally { startingCare = false; if (companionSettings.open) renderCompanionPilot(); }
}
// « Soigner maintenant », dans le volet du Plateau : un clic, et le vrai soin démarre pour tous les problèmes que l'agent
// peut corriger. Le terminal s'ouvre en arrière-plan : on reste sur le Plateau, où le Docteur opère.
const careNowMessages = new Map();
let careNow = '';
async function treatNow(agent) {
  if (careNow || startingCare) return;
  careNow = agent.path; startingCare = true; careNowMessages.delete(agent.path); renderOffice();
  try {
    const result = await window.aios.startCareNow(agent.path);
    if (!result.ok) throw Error(result.error);
    agent.pilotCare = null; agent.careAskedAt = new Date().toISOString();
    if (result.careWarning) careNowMessages.set(agent.path, result.careWarning);
    await window.aiosTerminal.open(result.session, { background: true });
  } catch (e) { careNowMessages.set(agent.path, e.message); }
  finally { careNow = ''; startingCare = false; if (view === 'office' && !selected) renderOffice(); }
}
// Les tâches planifiées d'AIOS (agent-tasks.mjs) : l'horaire, le rattrapage et l'attente se décident là-bas, ici on montre.
let startingTask = false;
async function autoTasks() {
  if (!window.aios?.startDueTask || startingTask) return;
  startingTask = true;
  try { const { started } = await window.aios.startDueTask(); if (started) { await window.aiosTerminal.open(started.session, { background: true }); load(); } }
  catch { /* un échec est noté sur la fiche de la tâche */ }
  finally { startingTask = false; }
}
// Les échanges entre paires (pair-relay.mjs) : qui réveiller, quand et combien de fois se décide là-bas.
let startingPair = false, settingPair = false;
const pairMessages = new Map();
async function autoPairs() {
  if (!window.aios?.startDuePair || startingPair) return;
  startingPair = true;
  try { const { started } = await window.aios.startDuePair(); if (started) { await window.aiosTerminal.open(started.session, { background: true }); load(); } }
  catch { /* un échec est noté sous la paire */ }
  finally { startingPair = false; }
}
// La file `_a-integrer/`, vidée pendant le repos de l'agent (queue-integration.mjs). Les échanges passent devant.
let startingQueue = false, settingQueue = false;
const queueMessages = new Map();
async function autoQueue() {
  if (!window.aios?.startDueQueue || startingQueue || startingPair || startingRecos || startingCare) return;
  startingQueue = true;
  try { const { started } = await window.aios.startDueQueue(); if (started) { await window.aiosTerminal.open(started.session, { background: true }); load(); } }
  catch { /* un échec est noté sous l'agent */ }
  finally { startingQueue = false; }
}
async function changeQueue(pilot, work) {
  if (settingQueue) return; settingQueue = true; queueMessages.delete(pilot.path); renderCompanionPilot();
  try { const r = await work(); if (!r?.ok) throw Error(r?.error || 'Réglage refusé.'); await reload(); }
  catch (e) { queueMessages.set(pilot.path, e.message); }
  finally { settingQueue = false; renderCompanionPilot(); }
}
function queueControl(pilot) {
  const q = pilot.queueHost; if (!q || !window.aios?.setQueueHost) return null;
  const box = el('div', undefined, 'pilot-maintenance'), label = el('label', undefined, 'pilot-toggle'), input = el('input'); box.id = 'pilotQueue';
  input.type = 'checkbox'; input.checked = q.enabled; input.id = 'pilotQueueEnabled'; input.disabled = settingQueue;
  input.addEventListener('change', () => changeQueue(pilot, () => window.aios.setQueueHost(pilot.path, input.checked)));
  label.append(input, el('span', 'Vider la file à intégrer de chacun pendant son repos'));
  box.append(el('h3', 'Dépôts à intégrer'), label, el('p', 'Quand un agent se repose et que des dépôts l’attendent, AIOS lui ouvre un terminal, il les range dans sa mémoire, puis le terminal se ferme. Dix dépôts au plus par passage, un agent à la fois, après une copie de ses fichiers. Avec Claude seulement.', 'muted'));
  if (q.other) box.append(el('p', `${q.other} s’en charge déjà. Coche ici pour que cet ordinateur prenne le relais : l’autre s’arrêtera de lui-même.`, 'muted'));
  else box.append(el('p', 'Un seul ordinateur s’en charge : le dernier où tu as coché cette case, tant qu’AIOS y est ouvert.', 'muted'));
  if (q.error) box.append(el('p', q.error, 'warning'));
  const text = m => ({ running: 'intégration en cours', due: 'au prochain repos', again: 'au prochain passage', sick: 'après le soin du Docteur', below: 'sous son seuil, ou réservé à tes sessions', withdrawn: 'délégation retirée : AIOS n’y touche pas', stopped: 'arrêté, deux passages sans rien ranger' })[m.state] || '';
  for (const m of q.members.filter(m => m.count)) {
    const row = el('div', undefined, 'pair-relay'); row.append(el('p', `${m.name} : ${m.count} dépôt${m.count > 1 ? 's' : ''}${q.enabled || m.state === 'withdrawn' ? `, ${text(m)}` : ''}.`, q.enabled && m.state === 'stopped' ? 'warning' : 'muted'));
    if (q.enabled && m.failure) row.append(el('p', `Terminal non ouvert. ${m.failure}`, 'warning'));
    if (q.enabled && m.state === 'stopped') { const again = button('Relancer', () => changeQueue(pilot, () => window.aios.retryQueue(m.path))); again.type = 'button'; again.disabled = settingQueue; again.dataset.queue = m.path; row.append(again); }
    box.append(row);
  }
  if (!q.members.some(m => m.count)) box.append(el('p', 'Aucun dépôt en attente dans l’équipe.', 'muted'));
  const message = queueMessages.get(pilot.path);
  if (message) { const note = el('p', message, 'warning'); note.setAttribute('role', 'alert'); box.append(note); }
  return box;
}
// La relecture d'un plan par le Responsable qualité (plan-review.mjs).
let startingReview = false;
async function autoReviews() {
  if (!window.aios?.startDueReview || startingReview) return;
  startingReview = true;
  try { const { started } = await window.aios.startDueReview(); if (started) { await window.aiosTerminal.open(started.session, { background: true }); load(); } }
  catch { /* nouvel essai au passage suivant */ }
  finally { startingReview = false; }
}
async function changePair(pilot, work) {
  if (settingPair) return; settingPair = true; pairMessages.delete(pilot.path); renderCompanionPilot();
  try { const r = await work(); if (!r?.ok) throw Error(r?.error || 'Réglage refusé.'); await reload(); }
  catch (e) { pairMessages.set(pilot.path, e.message); }
  finally { settingPair = false; renderCompanionPilot(); }
}
function pairRelayControl(pilot) {
  const members = ((snapshot.missions?.groups || []).find(g => samePath(g.coordinatorPath, pilot.path))?.members || []).filter(m => m.targetPath && m.relay);
  if (!members.length || !window.aios?.setPairRelay) return null;
  const box = el('div', undefined, 'pilot-maintenance'), tasks = new Map(); box.id = 'pairRelay';
  box.append(el('h3', 'Échanges entre paires'), el('p', 'Dès qu’un agent a répondu, AIOS réveille l’autre dans son terminal, puis referme la session. Si un échange n’avance plus, le pilote le reprend. S’il reste bloqué, AIOS s’arrête et l’affiche ici. Rien à traiter, personne n’est réveillé.', 'muted'));
  for (const m of members) {
    const r = m.relay, row = el('div', undefined, 'pair-relay'), label = el('label', undefined, 'pilot-toggle'), input = el('input');
    const name = snapshot.agents.find(a => samePath(a.path, m.targetPath))?.name || m.name;
    input.type = 'checkbox'; input.checked = r.enabled; input.disabled = settingPair || (!r.enabled && !r.possible); input.dataset.pair = m.targetPath;
    input.addEventListener('change', () => changePair(pilot, () => window.aios.setPairRelay(pilot.path, m.targetPath, input.checked)));
    label.append(input, el('span', `${pilot.name} et ${name}`)); row.append(label);
    const say = (text, tone = 'muted') => row.append(el('p', text, tone));
    if (r.error) say(r.error, 'warning');
    if (!r.possible) say('Les deux agents doivent déclarer cette paire dans leur paire.md, avec le même partage des rôles.', 'warning');
    if (r.enabled) {
      if (r.asks) say(`${r.asks} attend sans doute une réponse de ta part dans son terminal.`, 'warning');
      else if (r.running) say(`${r.running} y travaille en ce moment.`);
      for (const s of r.stopped) say(s.reason === 'loop' ? `Mission ${s.id || s.title} arrêtée : l’échange tourne en rond.` : `Mission ${s.id || s.title} arrêtée : l’échange n’avance plus.`, 'warning');
      if (r.stopped.length) { const again = button('Relancer', () => changePair(pilot, () => window.aios.retryPairRelay(pilot.path, m.targetPath))); again.type = 'button'; again.disabled = settingPair; again.dataset.retry = m.targetPath; row.append(again); }
      if (r.failure) say(`Terminal non ouvert. ${r.failure}`, 'warning');
      if (r.waiting && !r.running) say(r.waiting > 1 ? `${r.waiting} missions à faire avancer, dès que l’agent attendu est au repos.` : 'Une mission à faire avancer, dès que l’agent attendu est au repos.');
      if (r.unfinished) say(r.unfinished > 1 ? `${r.unfinished} dépôts sans ligne de fin : AIOS attend qu’ils soient complets.` : 'Un dépôt sans ligne de fin : AIOS attend qu’il soit complet.');
      if (r.operator) say(r.operator > 1 ? `${r.operator} missions attendent ta décision.` : 'Une mission attend ta décision.');
      if (!r.asks && !r.running && !r.stopped.length && !r.failure && !r.waiting && !r.unfinished && !r.operator) say('Rien à traiter.');
      if (r.last) say(`Dernier réveil : ${new Date(r.last).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}.`);
      for (const t of r.tasks) tasks.set(`${t.agent} · ${t.name} (${t.host})`, t);
    }
    box.append(row);
  }
  if (tasks.size) box.append(el('p', `Ces tâches encore actives relèvent peut-être déjà ces paires : ${[...tasks.keys()].join(', ')}. Coupe-les pour ne pas payer deux passages. AIOS n’y touche pas.`, 'warning'));
  box.append(el('p', 'Un seul ordinateur s’en charge : celui où la case est cochée, tant qu’AIOS y est ouvert.', 'muted'));
  const message = pairMessages.get(pilot.path);
  if (message) { const note = el('p', message, 'warning'); note.setAttribute('role', 'alert'); box.append(note); }
  return box;
}
// Le soin fini libère l'agent (demande de JC du 29/12/2026) : quand le Docteur ne signale plus rien depuis une minute et
// que le terminal se tait, AIOS clôture la session du soin, réparation simple ou correctif accepté. Un peu plus tard si
// quelqu'un y a tapé. Tant que le problème est là, elle reste ouverte. Une session ouverte à la main n'est pas touchée.
const CARE_CLOSE = { quiet: 60000, typed: 120000 };
const careHealed = new Map(), careReleased = new Map();
async function closeFinishedCare() {
  const open = (window.aiosTerminal?.runningSessions?.() || []).filter(s => s.mode === 'health' && s.care);
  for (const id of careHealed.keys()) if (!open.some(s => s.id === id)) careHealed.delete(id);
  for (const s of open) {
    const agent = snapshot?.agents.find(a => samePath(a.path, s.directory));
    // Un compagnon que le Docteur n'a pas pu lire n'est pas un compagnon guéri.
    if (!agent || !(snapshot.health?.agents || []).some(a => a.agentPath === agent.path) || healthProblems(agent).length) { careHealed.delete(s.id); continue; }
    if (!careHealed.has(s.id)) careHealed.set(s.id, Date.now());
    if (Date.now() - careHealed.get(s.id) < CARE_CLOSE.quiet) continue;
    try {
      const { typed, changedAt } = await window.aios.terminalState(s.id), silent = Date.now() - changedAt;
      // Un CLI qui rafraîchit son écran sans fin ne retient pas l'agent : sans rien écrire depuis dix minutes, il a fini.
      if (silent < (typed ? CARE_CLOSE.typed : CARE_CLOSE.quiet) && (typed || agent.background)) continue;
      careReleased.set(agent.path, Date.now());
      await window.aios.terminalStop(s.id);
    } catch { /* déjà fermée */ }
  }
}
// Les traces laissées par le soin ou l'entretien (dernier échange, dernière écriture) ne font pas un agent au travail.
const outsideWork = agent => agent.background && !(agent.background.since <= (careReleased.get(agent.path) || 0) + 5000) ? agent.background : null;
// Les recommandations d'entretien, au nom du pilote (pilot-recos.mjs) : l'agent les mène au bout seul. Deux à la fois.
const RECOS_MAX = 2, RECOS_CLOSE_MS = 12 * 60000;
const recosSeen = new Map();
let startingRecos = false;
async function autoPilotRecos() {
  if (!window.aios?.startPilotRecos || startingRecos || startingCare) return;
  const running = window.aiosTerminal?.runningSessions?.() || [];
  if (running.filter(s => s.mode === 'recos').length >= RECOS_MAX) return;
  const agent = (snapshot?.agents || []).find(a => a.pilotRecos && !a.background && activeTool(a)?.id === 'claude' && !running.some(s => samePath(s.directory, a.path)));
  if (!agent) return;
  const { pilot, pilotPath } = agent.pilotRecos;
  startingRecos = true;
  try {
    const result = await window.aios.startPilotRecos(agent.path);
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session, { background: true });
    pilotMessages.set(pilotPath, { error: false, text: `${pilot} a accepté les recommandations courantes de ${agent.name}. Rien à faire de ton côté.` });
  } catch (e) { pilotMessages.set(pilotPath, { error: true, text: `${agent.name} : ${e.message}` }); }
  finally { agent.pilotRecos = null; startingRecos = false; if (companionSettings.open) renderCompanionPilot(); }
}
// Fini, l'agent quitte son poste, même s'il a tout laissé (demande de JC du 29/12/2026) : AIOS clôture la session dès
// que l'agent a écrit sa ligne de fin. Sans elle, après deux minutes de silence ; Claude au travail fait bouger l'écran
// sans arrêt et ne peut rien demander ici. Si quelqu'un y a tapé, deux minutes de silence aussi.
const RECOS_CLOSE = { finished: 10000, quiet: 120000 };
async function closeFinishedRecos() {
  const open = (window.aiosTerminal?.runningSessions?.() || []).filter(s => s.mode === 'recos');
  for (const id of recosSeen.keys()) if (!open.some(s => s.id === id)) recosSeen.delete(id);
  for (const s of open) {
    if (!recosSeen.has(s.id)) recosSeen.set(s.id, { at: Date.now(), finishedAt: 0 });
    const seen = recosSeen.get(s.id), agent = snapshot?.agents.find(a => samePath(a.path, s.directory));
    try {
      const { typed, changedAt, finished } = await window.aios.terminalState(s.id), now = Date.now();
      if (finished && !seen.finishedAt) seen.finishedAt = now;
      const done = !typed && seen.finishedAt && now - seen.finishedAt >= RECOS_CLOSE.finished;
      // Un écran qui bouge sans fin ne retient pas l'agent : sans rien écrire depuis dix minutes, il a fini.
      const stale = !typed && agent && !agent.background && now - seen.at >= RECOS_CLOSE_MS;
      if (!done && !stale && now - changedAt < RECOS_CLOSE.quiet) continue;
      careReleased.set(agent?.path || s.directory, now);
      await window.aios.terminalStop(s.id);
    } catch { /* déjà fermée */ }
  }
}
async function savePilotRound(pilot, patch) {
  try {
    const result = await window.aios.savePilotRound(pilot.path, patch);
    if (!result.ok) throw Error(result.error);
    pilot.pilotRound = { ...pilot.pilotRound, ...patch };
  } catch (e) { pilotMessages.set(pilot.path, { error: true, text: e.message }); }
  renderCompanionPilot(); renderMap();
}
function pilotRoundControl(pilot) {
  const r = pilot.pilotRound || { enabled: true, hours: 24, last: null };
  const box = el('div', undefined, 'pilot-maintenance'); box.id = 'pilotRound';
  box.append(el('p', `Tournée de ${pilot.name} : son passage de coordination, lancé par AIOS dans son terminal. Il lit le rapport de chaque membre, tranche dans la limite des accords cochés et demande les mises à jour.`));
  const label = el('label', undefined, 'pilot-toggle'), input = el('input'); input.type = 'checkbox'; input.checked = r.enabled; input.id = 'pilotRoundEnabled';
  input.disabled = !window.aios?.savePilotRound;
  input.addEventListener('change', () => savePilotRound(pilot, { enabled: input.checked }));
  const select = el('select'); select.id = 'pilotRoundHours'; select.disabled = !window.aios?.savePilotRound;
  for (const [hours, text] of ROUND_CHOICES) select.append(new Option(text, String(hours)));
  select.value = String(r.hours); select.addEventListener('change', () => savePilotRound(pilot, { hours: Number(select.value) }));
  label.append(input, el('span', 'Automatique à l’ouverture d’AIOS,'));
  const line = el('div', undefined, 'delegation-actions'); line.append(label, select); box.append(line);
  box.append(el('p', r.last ? `Dernière tournée : ${new Date(r.last).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}.` : 'Aucune tournée encore.', 'muted'));
  if (!pilotHasAccord(pilot)) box.append(el('p', 'Elle ne part toute seule que si au moins un membre lui a été confié (cases ci-dessus).', 'muted'));
  const care = el('label', undefined, 'pilot-toggle'), careInput = el('input'); careInput.type = 'checkbox'; careInput.checked = r.care !== false; careInput.id = 'pilotCareEnabled';
  careInput.disabled = !window.aios?.savePilotRound;
  careInput.addEventListener('change', () => savePilotRound(pilot, { care: careInput.checked }));
  care.append(careInput, el('span', 'Demander un correctif quand le Docteur signale un membre au repos'));
  const repair = el('label', undefined, 'pilot-toggle'), repairInput = el('input'); repairInput.type = 'checkbox'; repairInput.checked = r.repair !== false; repairInput.id = 'pilotRepairEnabled';
  repairInput.disabled = careInput.disabled || r.care === false;
  repairInput.addEventListener('change', () => savePilotRound(pilot, { repair: repairInput.checked }));
  repair.append(repairInput, el('span', 'Réparer les cas simples sans attendre mon accord'));
  box.append(care, repair, el('p', 'Seulement pour les membres dont il décide de la maintenance, et une seule fois par problème. Cas simples : un module du gabarit absent, une dernière ligne, un champ mal formé. AIOS garde une copie des fichiers avant. Pour tout le reste, l’agent propose et rien n’est écrit sans ton accord.', 'muted'));
  const recos = el('label', undefined, 'pilot-toggle'), recosInput = el('input'); recosInput.type = 'checkbox'; recosInput.checked = r.recos === true; recosInput.id = 'pilotRecosEnabled';
  recosInput.disabled = !window.aios?.savePilotRound;
  recosInput.addEventListener('change', () => savePilotRound(pilot, { recos: recosInput.checked }));
  recos.append(recosInput, el('span', 'Accepter à ma place les recommandations courantes, et les mener au bout'));
  box.append(recos, el('p', 'Courant : interne, réversible et recommandé. L’agent applique sans te poser de question, une fois par jour au plus, après une copie de ses fichiers, et le dit sous « Réglé sans toi ». Tant que sa délégation « Choix courants » n’est pas active (gabarit 0.60.0), il ne règle que l’entretien de sa mémoire. Les clients, l’argent, les envois, les sites en ligne, les suppressions, les grades et les permissions restent à toi. Avec Claude seulement.', 'muted'));
  if (pilot.memberUpdates?.length) box.append(el('p', `Mises à jour qui attendent une session sur le poste : ${pilot.memberUpdates.map(u => `${u.name} (${u.mission})`).join(', ')}. AIOS les ouvre dans le terminal de chacun.`, 'muted'));
  const now = button('Tournée maintenant', () => startPilotRound(pilot)); now.type = 'button'; now.id = 'pilotRoundNow';
  now.disabled = startingRound || !window.aios?.startPilotRound || !activeTool(pilot);
  box.append(now);
  return box;
}
// La réunion d'équipe (gabarit 0.53.0) : AIOS la lance une fois par semaine, en trois temps lus sur les
// fichiers (propositions du pilote, verdict du Responsable qualité, résumé). L'opérateur n'a rien à décider.
let startingMeeting = false;
const MEETING_CHOICES = [[7, '1 fois par semaine'], [14, 'toutes les 2 semaines']];
const MEETING_STAGES = { idle: 'Pas de réunion en cours.', proposals: 'Réunion en cours : le pilote prépare ses propositions.', review: 'Réunion en cours : le Responsable qualité challenge les propositions.', apply: 'Réunion en cours : le pilote applique le verdict et écrit le résumé.', done: 'Dernière réunion close : le résumé est prêt.' };
const meetingDue = (m, now = Date.now()) => !!m?.enabled && (!m.last || now - Date.parse(m.last) >= m.days * 86400000);
// Une réunion ne s'ouvre que si le pilote et au moins un membre ont le gabarit 0.53 : sans « Retour
// d'expérience » dans les rapports, le pilote n'a rien à proposer.
const meetingReady = pilot => versionAtLeast(pilot.version, 53) && teamMembers(pilot).some(m => versionAtLeast(m.version, 53));
const meetingNext = m => m?.stage === 'proposals' ? 'open' : m?.stage === 'review' ? 'quality' : m?.stage === 'apply' ? 'apply' : null;
const MEETING_ACTIVE = ['proposals', 'review', 'apply'];
const MEETING_PAUSED = 'Réunion interrompue (terminal fermé) : AIOS la reprend où elle en était d’ici quelques minutes.';
// Une réunion commencée va au bout. Si le terminal de l'étape en cours est fermé (mise à jour,
// redémarrage…), AIOS relance l'étape quelques minutes plus tard ; une session de réunion encore
// ouverte reçoit la suite directement. Après 3 tentatives sur la même étape, ou au-delà de 2 jours,
// la réunion est abandonnée : le pilote et la salle sont libérés, la suivante viendra à son heure.
const meetingLaunches = new Map(), MEETING_RETRY = 3 * 60000, MEETING_TRIES = 3, MEETING_STALE = 3 * 86400000;
const qualitySession = () => (window.aiosTerminal?.runningSessions?.() || []).find(s => /[\\/]responsable-qualite$/i.test(s.directory));
const pilotSession = pilot => (window.aiosTerminal?.runningSessions?.() || []).find(s => s.directory.toLowerCase() === pilot.path.toLowerCase());
// Qui travaille vraiment à la réunion en ce moment : la salle n'est occupée que dans ce cas.
function meetingBusy(pilot) {
  const m = pilot.meeting;
  if (!MEETING_ACTIVE.includes(m?.stage)) return false;
  if (m.stage === 'review') return !!qualitySession();
  return pilotSession(pilot)?.mode === 'meeting';
}
async function autoMeetings() {
  if (!window.aios?.teamMeeting || startingMeeting) return;
  for (const pilot of (snapshot?.agents || []).filter(a => a.team && a.meeting && activeTool(a) && versionAtLeast(a.version, 53))) {
    const m = pilot.meeting, active = MEETING_ACTIVE.includes(m.stage);
    if (active && m.date && Date.now() - Date.parse(`${m.date}T00:00:00`) > MEETING_STALE) { await startMeeting(pilot, 'abandon', true); continue; }
    const step = active ? meetingNext(m) : (meetingDue(m) && meetingReady(pilot) ? 'open' : null);
    if (!step) continue;
    // Le terminal de l'étape travaille : on le laisse faire. Une autre session chez le pilote fait attendre.
    const session = step === 'quality' ? qualitySession() : pilotSession(pilot);
    const sameStep = `${pilot.path}|${active ? m.date : 'new'}|${m.stage}`;
    const launch = meetingLaunches.get(sameStep);
    // Le second temps part tout de suite, même dans une session que tu as ouverte toi-même chez le pilote.
    if (session && (launch || (step !== 'apply' && session.mode !== (step === 'quality' ? 'quality' : 'meeting')))) continue;
    if (launch && Date.now() - launch.at < MEETING_RETRY) continue;
    if (launch && launch.count >= MEETING_TRIES) { await startMeeting(pilot, 'abandon', true); continue; }
    meetingLaunches.set(sameStep, { count: (launch?.count || 0) + 1, at: Date.now() });
    await startMeeting(pilot, step, true);
  }
}
async function startMeeting(pilot, step, auto = false) {
  if (startingMeeting) return;
  startingMeeting = true; pilotMessages.delete(pilot.path); if (companionSettings.open) renderCompanionPilot();
  try {
    const result = await window.aios.teamMeeting(pilot.path, step);
    if (!result.ok) throw Error(result.error);
    // Lancée seule ou non, la session de réunion a son onglet dans le terminal : on peut la suivre
    // et répondre si le CLI pose une question (dossier à approuver, par exemple).
    if (result.session) await window.aiosTerminal.open(result.session, { background: auto });
    pilotMessages.set(pilot.path, { error: false, text: step === 'abandon' ? 'Réunion interrompue trop longtemps : abandonnée, la suivante viendra à son heure.' : step === 'quality' ? 'Le Responsable qualité relit les propositions dans son terminal.' : `${step === 'open' ? 'Réunion ouverte' : 'Second temps de la réunion lancé'} dans le terminal de ${pilot.name}.` });
    if (companionSettings.open && !auto) companionSettings.close();
  } catch (e) { pilotMessages.set(pilot.path, { error: true, text: e.message }); }
  finally { startingMeeting = false; if (companionSettings.open) renderCompanionPilot(); }
}
async function saveMeeting(pilot, patch) {
  try {
    const result = await window.aios.saveTeamMeeting(pilot.path, patch);
    if (!result.ok) throw Error(result.error);
    pilot.meeting = { ...pilot.meeting, ...patch };
  } catch (e) { pilotMessages.set(pilot.path, { error: true, text: e.message }); }
  renderCompanionPilot(); renderMap();
}
function meetingControl(pilot) {
  const m = pilot.meeting || { enabled: true, days: 7, last: null, stage: 'idle' };
  const box = el('div', undefined, 'pilot-maintenance'); box.id = 'teamMeeting';
  box.append(el('p', `Réunion d’équipe de ${pilot.name} : chacun dit ce qui a marché et ce qui a bloqué, ${pilot.name} en tire des bonnes pratiques, et le Responsable qualité les challenge avant de les adopter. Tu ne reçois qu’un résumé à lire, rien à décider.`));
  if (!versionAtLeast(pilot.version, 53)) { box.append(el('p', `Il faudra que ${pilot.name} passe au gabarit 0.53.0.`, 'muted')); return box; }
  const label = el('label', undefined, 'pilot-toggle'), input = el('input'); input.type = 'checkbox'; input.checked = m.enabled !== false; input.id = 'teamMeetingEnabled';
  input.disabled = !window.aios?.saveTeamMeeting;
  input.addEventListener('change', () => saveMeeting(pilot, { enabled: input.checked }));
  const select = el('select'); select.id = 'teamMeetingDays'; select.disabled = !window.aios?.saveTeamMeeting;
  for (const [days, text] of MEETING_CHOICES) select.append(new Option(text, String(days)));
  select.value = String(m.days || 7); select.addEventListener('change', () => saveMeeting(pilot, { days: Number(select.value) }));
  label.append(input, el('span', 'Automatique,'));
  const line = el('div', undefined, 'delegation-actions'); line.append(label, select); box.append(line);
  const paused = MEETING_ACTIVE.includes(m.stage) && !meetingBusy(pilot);
  box.append(el('p', `${paused ? MEETING_PAUSED : MEETING_STAGES[m.stage] || MEETING_STAGES.idle}${m.last ? ` Dernière ouverture : ${new Date(m.last).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}.` : ''}`, 'muted'));
  const next = meetingNext(m);
  // Pendant que l'étape travaille, le bouton montre son terminal au lieu de la relancer par-dessus.
  const working = !paused && next ? (m.stage === 'review' ? qualitySession() : pilotSession(pilot)) : null;
  const now = working ? button('Voir la réunion', () => { window.aiosTerminal.open(working); if (companionSettings.open) companionSettings.close(); }) : button(next ? 'Reprendre la réunion' : 'Réunion maintenant', () => startMeeting(pilot, next || 'open')); now.type = 'button'; now.id = 'teamMeetingNow';
  now.disabled = !working && (startingMeeting || !window.aios?.teamMeeting || !activeTool(pilot) || !teamMembers(pilot).length);
  box.append(now);
  return box;
}
async function setPilot(pilot, members, status, rerender, kind = 'maintenance', key = pilot.path) {
  if (settingPilot || !members.length) return;
  settingPilot = true; pilotMessages.delete(pilot.path); for (const m of members) pilotMessages.delete(m.path); rerender();
  try {
    const result = await window.aios.setPilotMaintenance(pilot.path, members.map(m => m.path), status, kind);
    if (!result.ok) throw Error(result.error);
    const who = members.length === 1 ? members[0].name : `${members.length} compagnons`, accord = PILOT_ACCORDS[kind];
    pilotMessages.set(key, { error: false, text: status === 'granted' ? accord.granted(pilot.name, who) : accord.withdrawn(who) });
    await reload();
    // Le message ne dit « C'est fait » que si la case relue le confirme.
    if (members.some(m => pilotGranted(snapshot.agents.find(a => samePath(a.path, m.path)), pilot.path, kind) !== (status === 'granted'))) throw Error('Ton choix est écrit dans le dossier de l’agent, mais AIOS ne le retrouve pas à la relecture. Actualise, puis regarde les diagnostics de l’agent si la case ne suit pas.');
  } catch (e) { pilotMessages.set(key, { error: true, text: e.message }); }
  finally { settingPilot = false; rerender(); }
}
const instructionsMessages = new Map();
let copyingInstructions = false;
function renderCompanionInstructions() {
  const agent = snapshot?.agents.find(a => a.path === settingsCompanion?.path);
  companionInstructions.replaceChildren(); if (!agent) return;
  companionInstructions.append(el('h3', 'Instructions du projet Claude'),
    el('p', 'Le pointeur se colle une fois : l’agent lit ensuite son NOYAU et noyau-local.md dans le dossier, et il n’y a plus rien à recoller après une mise à jour. Il faut que le projet ait accès au dossier. À essayer sur un agent d’abord (gabarit 0.46.0).', 'muted'),
    el('p', 'Les Instructions complètes (NOYAU puis noyau-local.md) restent la voie sûre, et la seule pour un projet sans dossier. AIOS contrôle les deux marqueurs avant de copier.', 'muted'));
  const actions = el('div', undefined, 'delegation-actions');
  for (const [kind, label, id] of [['pointer', 'Copier le pointeur', 'copyInstructionsPointer'], ['full', 'Copier les Instructions complètes', 'copyInstructionsFull']]) {
    const b = button(label, () => copyInstructions(agent, kind)); b.type = 'button'; b.id = id;
    b.disabled = !window.aios?.copyInstructions || copyingInstructions; actions.append(b);
  }
  companionInstructions.append(actions);
  if (!window.aios?.copyInstructions) companionInstructions.append(el('p', 'Disponible dans l’application de bureau et dans l’app Claude.', 'muted'));
  const message = instructionsMessages.get(agent.path);
  if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); companionInstructions.append(note); }
}
async function copyInstructions(agent, kind) {
  if (copyingInstructions) return;
  copyingInstructions = true; instructionsMessages.delete(agent.path); renderCompanionInstructions();
  try {
    const result = await window.aios.copyInstructions(agent.path, kind);
    if (!result.ok) throw Error(result.error);
    instructionsMessages.set(agent.path, { error: false, text: kind === 'pointer'
      ? 'Pointeur copié. Collez-le dans les Instructions du projet, à la place de tout le reste, puis ouvrez une conversation neuve et demandez à l’agent qui il est.'
      : 'Instructions complètes copiées, marqueurs contrôlés. Collez-les dans les Instructions du projet, à la place de l’ancienne copie.' });
  } catch (e) { instructionsMessages.set(agent.path, { error: true, text: e.message }); }
  finally { copyingInstructions = false; if (companionSettings.open) renderCompanionInstructions(); }
}
const ko = bytes => `${(bytes / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} Ko`;
function delegationProgressText(d, progress) {
  if (!progress) return null;
  if (/volume|découpe/i.test(d.name)) {
    const top = (/volume/i.test(d.name) ? progress.volumes : progress.cuts || [])[0]; if (!top) return null;
    const where = `${top.file}, ${ko(top.size)} sur ${ko(top.ceiling)}`;
    if (top.over <= 0) return { text: `Aujourd’hui : tous les fichiers sont sous leur plafond. Le plus chargé : ${where}.` };
    const reached = d.value !== null && top.over >= d.value;
    return { reached, text: `Aujourd’hui : ${where}, soit +${top.over} %.${reached ? ' Seuil atteint : tri au prochain démarrage.' : ''}` };
  }
  if (/int[ée]gration de la file/i.test(d.name)) {
    if (!progress.queueReadable) return { text: 'Dossier _a-integrer/ illisible.' };
    const reached = d.value !== null && progress.queue >= d.value;
    return { reached, text: `Aujourd’hui : ${progress.queue} dépôt${progress.queue > 1 ? 's' : ''} dans _a-integrer/.${reached ? ' Intégration au prochain démarrage, même la nuit.' : ''}` };
  }
  if (/doublons/i.test(d.name) && progress.duplicates) {
    const n = progress.duplicates.length;
    return { reached: n > 0, text: n ? `Aujourd’hui : ${n} copie${n > 1 ? 's' : ''} de synchronisation (${progress.duplicates.slice(0, 3).join(', ')}${n > 3 ? '…' : ''}).` : 'Aujourd’hui : aucune copie de synchronisation.' };
  }
  if (/^int[ée]gration$/i.test(d.name)) {
    if (!progress.queueReadable) return { text: 'Dossier _a-integrer/ illisible.' };
    const waiting = progress.queue === 0 ? 'aucun dépôt en attente d’intégration' : `${progress.queue} dépôt${progress.queue > 1 ? 's' : ''} en attente d’intégration`;
    const series = d.noted ? `Série sans correction, notée par l’agent : ${d.noted}.` : 'Série sans correction pas encore notée : l’agent l’écrit à son prochain démarrage (gabarit 0.46.0).';
    const count = d.noted.match(/^(\d+)\s*sur\s*(\d+)/);
    return { reached: /^ouverte/i.test(d.noted) || (count && +count[1] >= +count[2]), text: `${series} ${waiting[0].toUpperCase()}${waiting.slice(1)}.` };
  }
  return d.noted ? { text: `Noté par l’agent : ${d.noted}.` } : null;
}
async function sendDelegation(agent, change) {
  if (changingDelegation) return;
  changingDelegation = true; delegationMessages.delete(agent.path); renderCompanionDelegations();
  try {
    const result = await window.aios.changeDelegation(agent.path, change);
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session);
    delegationMessages.set(agent.path, { error: false, text: 'Demande envoyée dans le terminal. L’agent montre la ligne avant et après ; actualisez ensuite.' });
    companionSettings.close();
  } catch (e) { delegationMessages.set(agent.path, { error: true, text: e.message }); }
  finally { changingDelegation = false; if (companionSettings.open) renderCompanionDelegations(); }
}
async function launchCompanionUpdate(agent) {
  if (updatingAgent || launchingAgent || renamingCompanion) return false;
  const current = snapshot.agents.find(a => a.path === agent.path);
  if (current?.updateStatus !== 'available' || !window.aios?.updateCompanion || !activeTool(current)) return false;
  const previousTarget = updateProgress.get(current.path), target = previousTarget || snapshot.release?.version;
  if (!/^\d+\.\d+\.\d+$/.test(target || '')) return false;
  const rollback = () => { if (!previousTarget) updateProgress.delete(current.path); persistUpdateProgress(); };
  let requestStarted = false;
  updateProgress.set(current.path, target); persistUpdateProgress();
  updatingAgent = current.path; updateMessages.delete(current.path); render();
  try {
    const result = await window.aios.updateCompanion(current.path);
    requestStarted = result.ok;
    if (!result.ok) rollback();
    if (result.ok) await window.aiosTerminal.open(result.session);
    updateMessages.set(current.path, { error: !result.ok, text: result.ok ? result.session.reused ? 'Session de mise à jour déjà ouverte. La demande n’a pas été renvoyée ; poursuivez dans le terminal intégré.' : 'Demande ouverte dans le terminal intégré. Validez le plan avant toute modification.' : result.error });
    return result.ok;
  } catch { if (!requestStarted) rollback(); updateMessages.set(current.path, { error: true, text: requestStarted ? 'Demande lancée, mais affichage du terminal impossible. Le suivi de version reste actif.' : 'Impossible d’ouvrir le CLI pour cette demande.' }); return false; }
  finally { updatingAgent = ''; render(); }
}
let decisionReviewId = 0;
const decisionTransmissionMessages = new Map();
const replyFeedback = new Map();
async function prepareDecisionResponse(item) {
  try {
    const result = await window.aios.prepareDecisionReply(item.agent.path, item.decisionKey, item.revision);
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.prepareReply(result.reply);
    replyFeedback.delete(item.decisionKey);
  } catch (e) { replyFeedback.set(item.decisionKey, e.message); render(); }
}
const UNRECORDED_DECISION = 'Un accord existe déjà dans son dossier, mais il n’a pas été enregistré par AIOS sur cet ordinateur. Vérifie la recommandation, puis accepte-la à nouveau si elle te convient.';
async function reviewRecommendation(item) {
  const request = ++decisionReviewId;
  const modal = $('decisionReview'), content = $('decisionContent'), confirm = $('decisionConfirm'), feedback = $('decisionFeedback');
  const transmit = $('decisionTransmit'), message = $('decisionMessage');
  content.replaceChildren(el('p', 'Vérification de la recommandation actuelle…')); feedback.textContent = ''; confirm.disabled = true; confirm.onclick = null;
  transmit.disabled = true; transmit.onclick = null; message.value = ''; $('decisionMessagePreview').hidden = true;
  modal.showModal();
  try {
    const preview = window.aios.previewDecisionTransmission || window.aios.previewDecision;
    const result = await preview(item.agent.path, item.decisionKey, item.revision);
    if (!modal.open || request !== decisionReviewId) return;
    if (!result.ok) throw Error(result.error);
    const d = result.decision;
    content.replaceChildren(el('h3', d.title), el('p', `Compagnon : ${item.agent.name} · ${d.file} · point ${d.sourceId}`, 'muted'), el('h3', 'Recommandation :'), el('p', d.recommendation));
    if (d.agreementScope) content.append(el('h3', 'Précision complémentaire'), el('p', d.agreementScope));
    content.append(el('p', 'Votre accord concerne la recommandation affichée. La transmission demande à l’agent de le prendre en compte, sans attester de son exécution.', 'muted'));
    if (!d.integrationReady) content.append(el('p', 'Cet agent n’a pas encore le module de lecture des accords AIOS. L’accord sera conservé, mais sa prise en compte nécessitera une mise à jour de l’agent ou la lecture explicite du reçu dans sa session.', 'notice'));
    if (d.message) { message.value = d.message; $('decisionMessagePreview').hidden = false; }
    if (d.unrecorded) content.append(el('p', UNRECORDED_DECISION, 'notice'));
    if (d.existing) feedback.textContent = 'Cet accord est déjà enregistré. Vous pouvez le transmettre au terminal.';
    confirm.disabled = !!d.existing;
    transmit.textContent = d.existing ? 'Transmettre l’accord au terminal' : 'Accepter et transmettre au terminal';
    const canTransmit = !!window.aios.transmitDecision && !!window.aiosTerminal?.prepareDecision && (!!activeTool(item.agent) || !!d.terminalSession);
    transmit.disabled = !canTransmit;
    if (d.terminalSession) content.append(el('p', 'Une session est déjà ouverte : le message sera préparé à côté du terminal, sans saisie ni envoi automatiques.', 'notice'));
    else if (!canTransmit) content.append(el('p', 'Choisissez un CLI disponible dans Réglages pour transmettre. Vous pouvez enregistrer l’accord seul.', 'muted'));
    const act = async send => {
      confirm.disabled = true; transmit.disabled = true; $('decisionCancel').disabled = true; feedback.textContent = 'Enregistrement…';
      try {
        const saved = d.existing ? { ok: true, decision: d.existing } : await window.aios.acceptDecision(item.agent.path, d.decisionKey, d.revision);
        if (!saved.ok) throw Error(saved.error);
        d.existing = saved.decision;
        item.acceptance = saved.decision;
        const current = snapshot.agents.find(a => a.path === item.agent.path)?.items.find(i => i.decisionKey === item.decisionKey);
        if (current) current.acceptance = saved.decision;
        feedback.textContent = 'Accord enregistré. À prendre en compte par l’agent ; aucune action exécutée par AIOS.';
        if (send) {
          feedback.textContent = 'Accord enregistré. Préparation de la transmission…';
          const result = await window.aios.transmitDecision(item.agent.path, d.decisionKey, d.revision);
          if (!result.ok) throw Error(`Accord enregistré ; transmission non effectuée : ${result.error}`);
          const delivery = result.delivery;
          message.value = delivery.message;
          if (delivery.status === 'prepared') await window.aiosTerminal.prepareDecision(delivery);
          else await window.aiosTerminal.open(delivery.session);
          decisionTransmissionMessages.set(d.decisionKey, delivery.status === 'prepared' ? 'Message préparé dans le terminal — non envoyé.' : 'CLI ouvert avec le message d’accord au démarrage — prise en compte non confirmée.');
          modal.close();
        }
        await reload(); render();
      } catch (e) { feedback.textContent = e.message; }
      finally { $('decisionCancel').disabled = false; transmit.disabled = !canTransmit; transmit.textContent = d.existing ? 'Transmettre l’accord au terminal' : 'Accepter et transmettre au terminal'; }
    };
    confirm.onclick = () => act(false); transmit.onclick = () => act(true);
  } catch (e) { feedback.textContent = e.message; }
}
const agentActions = el('section', undefined, 'agent-actions');
agentActions.id = 'agentActions';
document.querySelector('.pagehead').after(agentActions);
const agentSchedules = el('section', undefined, 'agent-schedules');
agentSchedules.id = 'agentSchedules'; agentSchedules.hidden = true; agentActions.after(agentSchedules);
const agentSkills = el('section', undefined, 'agent-skills');
agentSkills.id = 'agentSkills'; agentSchedules.after(agentSkills);
function renderSchedules(agent) {
  agentSchedules.hidden = !agent; agentSchedules.replaceChildren(); if (!agent) return;
  agentSchedules.append(el('h2', 'Tâches planifiées'), el('p', 'Lecture seule sur ce PC. AIOS ne crée, ne décale et ne lance aucune tâche.', 'muted'));
  if (agent.schedulesNote) agentSchedules.append(el('p', agent.schedulesNote, 'warning'));
  const tasks = Array.isArray(agent.schedules) ? agent.schedules : [];
  if (!tasks.length) { agentSchedules.append(el('p', 'Aucune tâche planifiée lisible sur ce PC.', 'muted')); return; }
  for (const task of tasks) {
    const card = el('article', undefined, 'schedule-task');
    card.append(el('h3', task.name || 'Tâche sans nom'), el('p', `${task.host || 'Hôte non indiqué'} · ${task.schedule || 'Horaire non lisible'}`));
    const state = el('p', task.state || 'État non reconnu', task.state === 'Active' ? 'schedule-state active' : 'schedule-state');
    card.append(state);
    if (task.detail) card.append(el('p', task.detail, 'muted'));
    if (task.lastRun) card.append(el('p', `Dernier passage : ${task.lastRun}`, 'muted'));
    for (const target of Array.isArray(task.targets) ? task.targets : []) card.append(el('p', `Dossier visé : ${target}`, 'path'));
    agentSchedules.append(card);
  }
}
function skillsSummary(agent) {
  const skills = agent.competencies || [];
  if (!skills.length) return 'Compétences non renseignées';
  const counts = new Map();
  for (const skill of skills) { const key = skill.grade || 'non renseigné'; counts.set(key, (counts.get(key) || 0) + 1); }
  return [...counts].map(([grade, count]) => `${count} ${grade === 'non évaluée' ? (count > 1 ? 'non évaluées' : grade) : grade === 'non renseigné' ? (count > 1 ? 'grades non renseignés' : 'grade non renseigné') : grade + (count > 1 ? 's' : '')}`).join(' · ');
}
function renderSkills(agent) {
  agentSkills.hidden = !agent; agentSkills.replaceChildren(); if (!agent) return;
  const skills = agent.competencies || [];
  agentSkills.append(el('h2', `Compétences${skills.length ? ` · ${skills.length}` : ''}`), el('p', 'Les grades sont propres à chaque compétence. Aucun grade global n’est attribué à l’agent.', 'muted'));
  if (!skills.length) agentSkills.append(el('p', 'Compétences non renseignées ou format non reconnu.', 'muted'));
  else {
    const table = el('table', undefined, 'skills-table');
    const head = el('thead'), header = el('tr');
    for (const label of ['Compétence', 'Description', 'Grade', 'Depuis le']) { const cell = el('th', label); cell.scope = 'col'; header.append(cell); } head.append(header); table.append(head);
    const body = el('tbody');
    for (const skill of skills) {
      const row = el('tr'), description = el('td', undefined, 'skill-description');
      description.append(el('p', skill.description?.excerpt || 'Résumé non renseigné.', skill.description ? '' : 'muted'));
      if (skill.description) description.append(button(`Extrait · ${skill.description.file} ↗`, () => source(agent, skill.description.file, skill.description.line), 'skill-description-source'));
      row.append(el('td', skill.name), description, el('td', skill.grade || 'Non renseigné / non reconnu'), el('td', skill.since || '—')); body.append(row);
    }
    table.append(body); agentSkills.append(table);
  }
  agentSkills.append(button('Consulter capabilities.md ↗', () => source(agent, 'capabilities.md'), 'skills-source'));
}
async function launchSession(agent, mode) {
  const tool = activeTool(agent);
  if (!tool) { if (agent.tool) companionCog.click(); else go('settings'); return; }
  if (launchingAgent) return;
  launchingAgent = agent.path; if (mode !== 'create') launchMessages.delete(agent.path); renderAgentActions(agent);
  try {
    const result = mode === 'create' ? await window.aios.startNewCompanion(agent.path, freshCompanions.get(agent.path)) : await window.aios.openClaude(agent.path);
    if (result.ok) { await window.aiosTerminal.open(result.session); if (mode === 'create') freshCompanions.delete(agent.path); }
    launchMessages.set(agent.path, { error: !result.ok, text: result.ok ? 'Session disponible dans le terminal intégré ci-dessous.' : result.error });
  } catch { launchMessages.set(agent.path, { error: true, text: 'Impossible d’ouvrir le terminal. Relancez AIOS et réessayez.' }); }
  finally { launchingAgent = ''; renderAgentActions(snapshot?.agents.find(a => a.path === selected)); renderMap(false); }
}
function renderAgentActions(agent) {
  agentActions.hidden = !agent;
  agentActions.replaceChildren();
  if (!agent) return;
  if (!window.aios?.openClaude) {
    agentActions.append(el('p', 'L’ouverture d’un CLI est disponible dans l’application de bureau mise à jour.', 'muted')); return;
  }
  const tool = activeTool(agent);
  if (freshCompanions.has(agent.path) && window.aios?.startNewCompanion) {
    const start = button(launchingAgent === agent.path ? 'Ouverture du terminal…' : 'Commencer avec le CLI', () => launchSession(agent, 'create'), 'launch-claude');
    start.id = 'startNewCompanion'; start.disabled = !!launchingAgent;
    agentActions.append(start);
  }
  const launch = button(launchingAgent === agent.path ? 'Ouverture du terminal…' : tool ? `Ouvrir avec ${tool.name} ↗` : agent.tool ? 'Changer l’IA de ce compagnon' : 'Choisir un CLI dans Réglages', () => launchSession(agent, 'session'), 'launch-claude');
  launch.disabled = !!launchingAgent;
  agentActions.append(launch, el('p', 'Lance le CLI choisi dans le terminal intégré de ce dossier. Il conserve ses propres permissions ; AIOS n’écrit pas directement dans l’agent.', 'muted'));
  const message = launchMessages.get(agent.path);
  if (message) { const text = el('p', message.text, message.error ? 'warning' : 'muted'); text.setAttribute('role', message.error ? 'alert' : 'status'); agentActions.append(text); }
}
const modules = [
  { id: 'office', icon: '◈', name: 'Plateau', description: 'Vos compagnons à leur poste quand une session tourne, au salon quand ils se reposent. Le pilote désigné dans paire.md, ou toi, au bureau du pilote.' },
  { id: 'map', icon: '⁂', name: 'Carte', description: 'Tout ce qui fait tourner tes agents, et tous les réglages. Clique sur un élément pour y entrer.' },
  { id: 'desktop', icon: '▦', name: 'Bureau' },
  { id: 'interventions', icon: '◷', name: 'Interventions' },
  // Hors menu : ouverte depuis un compagnon, par « Voir les fichiers ».
  { id: 'files', name: 'Fichiers', hidden: true },
  { id: 'coordination', icon: '⌘', name: 'Coordination', description: 'Qui travaille avec qui, et ce que chacun fait en ce moment. Clique sur un personnage pour voir ses compétences.' },
  { id: 'missions', icon: '⚑', name: 'Missions', description: 'Un dossier posé devant un personnage, c’est une mission qui l’attend. Clique sur un dossier pour agir, sur un personnage pour voir les siens.' },
  { id: 'settings', icon: '⚙', name: 'Réglages' },
  { id: 'health', icon: '✚', name: 'Docteur', description: 'Bilan de santé : contrôles factuels des fichiers et déclarations, sans correction automatique.' }
];
function go(next, agent = '') {
  view = next; selected = agent;
  if (next === 'interventions' && agent) interventionAgent = agent;
  render(); document.querySelector('.content-scroll').scrollTop = 0;
}
function syncInterventionAgentFilter(agents) {
  if (view === 'interventions' && selected) interventionAgent = selected;
  const select = $('companion');
  if (!select) return;
  if (interventionAgent && !agents.some(agent => agent.path === interventionAgent)) interventionAgent = '';
  const nameCount = new Map();
  for (const agent of agents) nameCount.set(agent.name, (nameCount.get(agent.name) || 0) + 1);
  select.replaceChildren(new Option('Tous les compagnons', ''));
  for (const agent of [...agents].sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
    const label = nameCount.get(agent.name) > 1 && agent.folderName ? `${agent.name} · ${agent.folderName}` : agent.name;
    const option = new Option(label, agent.path);
    option.title = agent.path;
    select.append(option);
  }
  select.value = interventionAgent;
  select.hidden = view !== 'interventions';
}
const mistakeNeedsAnalysis = item => item?.file === 'mistakes.md' && /Erreur ouverte|Prévention/.test(item.kind) && !(item.recommendation && !item.acceptanceReason);
const sourceRecommendation = el('section'); sourceRecommendation.id = 'sourceRecommendation'; $('sourceText').before(sourceRecommendation);
function source(agent, file, line) {
  $('sourceTitle').textContent = `${agent.name} · ${file}${line ? ` · ligne ${line}` : ''}`;
  $('sourcePath').textContent = `${agent.path} / ai-memory / ${file}`;
  $('sourceText').textContent = agent.texts[file] || 'Fichier absent ou non lisible.';
  sourceRecommendation.replaceChildren();
  const item = agent.items.find(i => i.file === file && i.line === line);
  if (item?.recommendation) {
    sourceRecommendation.append(el('strong', 'Recommandation :'), el('p', item.recommendation), el('p', `${file} · point ${item.sourceId} · ligne ${item.line}`, 'muted'));
    if (item.acceptance) sourceRecommendation.append(el('p', 'Accord déjà enregistré — prise en compte par l’agent à vérifier.', 'agreement-recorded'));
    if (!item.acceptanceReason && window.aios?.acceptDecision) {
      const action = button(item.acceptance ? 'Transmettre l’accord au terminal' : 'Accepter et transmettre au terminal', () => {
        $('source').close(); reviewRecommendation({ ...item, agent });
      }, 'accept-recommendation');
      action.id = 'sourceAcceptRecommendation'; sourceRecommendation.append(action);
    } else if (item.acceptanceReason) sourceRecommendation.append(el('p', item.acceptanceReason, 'muted'));
  } else if (file === 'mistakes.md' && item) {
    sourceRecommendation.append(el('p', item.acceptanceReason || 'Aucune recommandation explicite à accepter pour cette erreur.', 'muted'));
    if (mistakeNeedsAnalysis(item)) sourceRecommendation.append(button('Analyser dans le CLI', () => { $('source').close(); reviewMistakeProposal(item); }, 'mistake-analysis'));
  }
  $('source').showModal(); $('sourceText').scrollTop = line ? Math.max(0, (line - 5) * 21) : 0;
}
function fileButtons(agent, parent) {
  for (const [file, info] of Object.entries(agent.metadata)) {
    const b = button('', () => source(agent, file), 'file-row');
    b.append(el('span', '▤', 'file-icon'), el('span', file), el('small', new Date(info.modified).toLocaleDateString(window.aiosI18n?.locale || 'fr-FR')), el('span', '↗')); parent.append(b);
  }
}
function renderInspector(agent) {
  const panel = $('inspector'); panel.replaceChildren(el('p', 'INSPECTEUR', 'label'));
  panel.append(el('div', agent ? agent.name.slice(0, 2).toUpperCase() : '◈', 'inspector-avatar'), el('h2', agent?.name || 'Votre espace local'), el('p', agent ? 'Dossier Compagnon détecté' : 'Un même poste pour superviser vos compagnons.', 'muted'), el('div', '◉ Consultation uniquement', 'protection'), el('p', 'EMPLACEMENT', 'label'), el('p', agent?.path || 'Répertoires choisis dans la configuration locale. Voir Réglages pour les chemins exacts.', 'path'));
  if (agent) {
    panel.append(el('p', 'ÉTAT DES FICHIERS', 'label'), el('p', agent.issues.length ? `${agent.issues.length} fichier(s) absent(s) ou non lu(s)` : `${Object.keys(agent.texts).length} fichiers consultables`, 'muted'));
    if (agent.competencies?.length) {
      panel.append(el('p', 'COMPÉTENCES DÉCLARÉES', 'label'));
      for (const skill of agent.competencies) panel.append(el('p', `${skill.name} · ${skill.grade || 'Grade non renseigné / non reconnu'}`, 'grade'));
    }
    panel.append(button('Voir les fichiers →', () => go('files', agent.path), 'wide'));
    panel.append(button('Voir le bilan de santé →', () => go('health', agent.path), 'wide'));
  }
  panel.append(el('p', 'À SAVOIR', 'label'), el('p', 'Les données reflètent les fichiers, pas une activité IA en direct. Les sessions ouvertes dans un terminal restent indépendantes d’AIOS.', 'muted'));
}
// La voix d'AIOS (voice.js) : une des voix installées sur l'ordinateur, à écouter avant de la garder.
function voiceChoice() {
  const voice = window.aiosVoice, pick = el('select'), feedback = el('p', '', 'theme-message'), row = el('div', undefined, 'theme-choices voice-choice'); pick.id = 'voicePick'; pick.setAttribute('aria-label', 'Voix d’AIOS'); feedback.setAttribute('role', 'status');
  const listen = button('Écouter', () => { if (!voice.sample()) feedback.textContent = 'Cette voix ne répond pas.'; }); listen.id = 'voiceListen';
  const fill = () => {
    const list = voice.voices(), usual = list.find(v => v.usual);
    pick.replaceChildren(new Option(usual ? `Par défaut (${usual.label})` : 'Aucune voix disponible', ''), ...list.map(v => new Option(v.label, v.name)));
    pick.value = voice.chosen(); pick.disabled = listen.disabled = !list.length; feedback.textContent = list.length ? '' : 'Aucune voix dans cette langue n’est installée sur cet ordinateur : AIOS reste muet.';
  };
  pick.onchange = () => { voice.choose(pick.value); feedback.textContent = voice.isOn() ? 'Voix enregistrée.' : 'Voix enregistrée. Le son est coupé pour l’instant : le haut-parleur, en haut, le remet.'; };
  // La liste arrive parfois après l'affichage. Un écran remplacé entre-temps n'est plus rempli.
  const late = () => { if (row.isConnected) fill(); else window.speechSynthesis.removeEventListener('voiceschanged', late); };
  window.speechSynthesis.addEventListener?.('voiceschanged', late);
  fill(); row.append(pick, listen);
  return [el('h2', 'Voix'), el('p', 'La voix qui annonce un travail terminé ou une question pour toi. Seules les voix installées sur cet ordinateur sont proposées : rien ne part en ligne.', 'muted'), row, feedback];
}
function renderSettings() {
  const panel = $('settings'); panel.hidden = false;
  panel.replaceChildren(el('h2', 'Répertoires parcourus'), el('p', 'Ajouter ou retirer un emplacement change uniquement le périmètre de lecture d’AIOS. Aucun dossier ni fichier d’agent n’est modifié ou supprimé.', 'muted'));
  const appearance = el('section', undefined, 'appearance');
  appearance.append(el('h2', 'Apparence'), el('p', 'Le thème s’applique immédiatement et sera conservé au prochain démarrage.', 'muted'));
  const choices = el('div', undefined, 'theme-choices'); choices.setAttribute('role', 'group'); choices.setAttribute('aria-label', 'Thème de l’application');
  const feedback = el('p', '', 'theme-message'); feedback.setAttribute('role', 'status');
  for (const [value, label] of [['light', '☀ Clair'], ['dark', '☾ Sombre']]) {
    const choice = button(label, async () => {
      choices.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        await window.aiosTheme.set(value);
        choices.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === value)));
        feedback.textContent = 'Thème enregistré.';
      } catch (e) { feedback.textContent = `Enregistrement impossible : ${e.message}`; }
      finally { choices.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    }, 'theme-choice');
    choice.dataset.theme = value; choice.setAttribute('aria-pressed', String(window.aiosTheme.current() === value)); choices.append(choice);
  }
  appearance.append(choices, feedback);
  // Langue : FR par défaut, EN au choix. La fenêtre se recharge pour l'appliquer partout.
  const langs = el('div', undefined, 'theme-choices'); langs.setAttribute('role', 'group'); langs.setAttribute('aria-label', 'Langue de l’application');
  const langFeedback = el('p', '', 'theme-message'); langFeedback.setAttribute('role', 'status');
  for (const [value, label] of [['fr', 'Français'], ['en', 'English']]) {
    const choice = button(label, async () => {
      if (window.aiosI18n?.lang === value) return;
      langs.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try { await window.aiosI18n.set(value); }
      catch (e) { langFeedback.textContent = `Enregistrement impossible : ${e.message}`; langs.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    }, 'theme-choice');
    choice.id = `language-${value}`; choice.dataset.language = value; choice.setAttribute('aria-pressed', String((window.aiosI18n?.lang || 'fr') === value)); langs.append(choice);
  }
  appearance.append(el('h2', 'Langue'), el('p', 'La langue de l’interface. AIOS se recharge pour l’appliquer. Les fichiers des compagnons et ce qui part dans le terminal restent en français.', 'muted'), langs, langFeedback);
  if (window.speechSynthesis && window.aiosVoice) appearance.append(...voiceChoice());
  panel.prepend(appearance);
  const toolsSection = el('section', undefined, 'appearance');
  toolsSection.append(el('h2', 'Outil IA par défaut'), el('p', 'Seuls les CLI détectés, exécutables et pris en charge sont proposés. La connexion au compte et les droits du projet se vérifient dans la session. Actualiser relance la détection.', 'muted'));
  const toolChoice = el('select'); toolChoice.setAttribute('aria-label', 'Outil IA par défaut');
  toolChoice.append(new Option('Choisir un outil disponible', ''));
  toolChoice.options[0].disabled = true;
  for (const t of snapshot.tools || []) {
    const option = new Option(`${t.name}${t.available ? '' : ' · indisponible'}`, t.id); option.disabled = !t.available || !t.supported; toolChoice.append(option);
    toolsSection.append(el('p', `${t.name} : ${t.available ? t.version || 'détecté' : t.reason || 'non installé'}`, 'muted'));
    if (t.install && window.aios?.installTool) toolsSection.append(installOffer(t));
  }
  toolChoice.value = snapshot.preferredTool || '';
  toolChoice.disabled = !window.aios?.saveTool;
  const toolFeedback = el('p', '', 'muted'); toolFeedback.setAttribute('role', 'status');
  toolChoice.onchange = async () => {
    if (!toolChoice.value) return;
    toolChoice.disabled = true;
    try {
      const result = await window.aios.saveTool(toolChoice.value); if (!result.ok) throw Error(result.error);
      snapshot.preferredTool = result.preferredTool; toolFeedback.textContent = 'Outil enregistré pour les prochaines ouvertures et mises à jour.';
    } catch (e) { toolFeedback.textContent = e.message; toolChoice.value = snapshot.preferredTool || ''; }
    finally { toolChoice.disabled = false; }
  };
  toolsSection.append(toolChoice, toolFeedback); appearance.after(toolsSection);
  const editable = typeof window.aios?.saveRoots === 'function';
  const roots = draftRoots ?? snapshot.roots;
  const rerender = () => { if (view === 'settings') renderSettings(); };
  const selectFolders = async index => {
    settingsBusy = true; settingsMessage = ''; rerender();
    try {
      const picked = await window.aios.chooseDirectory();
      if (picked.length) {
        const next = [...roots];
        if (index === undefined) next.push(...picked); else next.splice(index, 1, ...picked);
        draftRoots = [...new Map(next.map(r => [r.toLowerCase(), r])).values()];
      }
    } catch { settingsError = true; settingsMessage = 'Impossible d’ouvrir le sélecteur de dossiers.'; }
    finally { settingsBusy = false; rerender(); }
  };
  roots.forEach((root, index) => {
    const row = el('div', undefined, 'root-editor'); row.append(el('p', root, 'root-path'));
    if (editable) {
      const replace = button('Changer', () => selectFolders(index)); replace.disabled = settingsBusy; replace.setAttribute('aria-label', `Changer le répertoire ${root}`);
      const remove = button('Retirer', () => { draftRoots = roots.filter((_, i) => i !== index); settingsMessage = ''; rerender(); }); remove.disabled = settingsBusy; remove.setAttribute('aria-label', `Retirer le répertoire ${root}`);
      row.append(replace, remove);
    }
    panel.append(row);
  });
  if (!roots.length) panel.append(el('p', 'Aucun répertoire sélectionné. Une fois enregistré, aucun agent ne sera parcouru.', 'notice'));
  if (editable) {
    const actions = el('div', undefined, 'settings-actions');
    const add = button('+ Ajouter un dossier', () => selectFolders()); add.disabled = settingsBusy;
    const save = button(settingsBusy ? 'Patientez…' : 'Enregistrer et relire', async () => {
      settingsBusy = true; settingsMessage = ''; rerender();
      try {
        const result = await window.aios.saveRoots([...roots]);
        if (!result.ok) throw Error(result.error);
        draftRoots = null; selected = '';
        while (busy) await new Promise(resolve => setTimeout(resolve, 50));
        await reload();
        settingsError = false; settingsMessage = 'Répertoires enregistrés. Le périmètre de lecture a été mis à jour.';
      } catch (e) { settingsError = true; settingsMessage = e.message || 'Enregistrement impossible. Vos choix restent à l’écran.'; }
      finally { settingsBusy = false; rerender(); }
    }, 'primary'); save.disabled = settingsBusy || draftRoots === null;
    const cancel = button('Annuler les changements', () => { draftRoots = null; settingsMessage = ''; rerender(); }); cancel.disabled = settingsBusy || draftRoots === null;
    actions.append(add, save, cancel); panel.append(actions);
    if (draftRoots !== null) panel.append(el('p', 'Modifications non enregistrées · le parcours actuel reste inchangé jusqu’à l’enregistrement.', 'muted'));
  } else panel.append(el('p', 'La sélection des dossiers est disponible dans l’application de bureau mise à jour. Cette vue navigateur consulte la configuration existante.', 'notice'));
  const message = el('p', settingsMessage, settingsError ? 'settings-message warning' : 'settings-message'); message.setAttribute('role', settingsError ? 'alert' : 'status'); panel.append(message);
  panel.append(el('h2', 'Lecture et détection'), el('p', 'Recherche de dossiers ai-memory jusqu’à 5 niveaux. Les archives, gabarits, liens symboliques et dépendances sont ignorés. Les autres formats ne sont pas encore reconnus.', 'muted'), el('h2', 'Limites'), el('p', 'Extraction partielle des tableaux et erreurs M###. La date de modification ne prouve pas la fraîcheur métier. Les compteurs peuvent inclure des points qui se recoupent.', 'muted'), el('h2', 'Diagnostics du parcours'), el('pre', snapshot.warnings.join('\n') || 'Aucune erreur de parcours signalée.'));
}
let healthSeverity = '';
async function reviewHealthRepair(agent, finding) {
  if (document.getElementById('healthRepair')) return;
  const modal = el('dialog'); modal.id = 'healthRepair'; modal.setAttribute('aria-labelledby', 'healthRepairTitle');
  const heading = el('h2', finding.rule === 'RECOMMENDATION_MISSING' ? 'Demander sa recommandation à l’agent' : 'Proposer un correctif avec l’IA'); heading.id = 'healthRepairTitle';
  const context = el('p', `${agent.name} · ${finding.title} · ${finding.file}`);
  const prompt = el('textarea'); prompt.readOnly = true; prompt.rows = 9; prompt.style.width = '100%'; prompt.setAttribute('aria-label', 'Demande de correctif pour le CLI');
  const feedback = el('p', 'Revérification du constat sur le disque…'); feedback.id = 'healthRepairFeedback'; feedback.setAttribute('role', 'status');
  const close = button('Fermer', () => modal.close());
  const start = button('Demander le correctif au CLI', async () => {
    if (working || !proposal) return;
    working = true; start.disabled = true; close.disabled = true; feedback.textContent = 'Revérification et ouverture du CLI…';
    try {
      const result = await window.aios.startHealthRepair(agent.path, finding.id, proposal.revision);
      if (!result.ok) throw Error(result.error);
      await window.aiosTerminal.open(result.session);
      if (result.prepared) {
        start.hidden = true; copy.hidden = false;
        feedback.textContent = 'Une session existe déjà. Copiez la demande, puis collez et envoyez-la quand le CLI attend votre message, sans saisie en cours. Ne la collez pas dans une invite shell. Aucun texte n’a été envoyé automatiquement.';
      } else if (result.careWarning) { start.hidden = true; feedback.textContent = `CLI ouvert. ${result.careWarning}`; }
      else modal.close();
    } catch (e) { feedback.textContent = e.message; }
    finally { working = false; start.disabled = false; close.disabled = false; }
  });
  start.id = 'healthRepairStart'; start.disabled = true;
  const copy = button('Copier la demande et revenir au terminal', async () => {
    if (working || !proposal) return;
    working = true; copy.disabled = true; close.disabled = true;
    try {
      const result = await window.aios.copyHealthRepair(agent.path, finding.id, proposal.revision);
      if (!result.ok) throw Error(result.error);
      modal.close();
    } catch (e) { feedback.textContent = e.message; }
    finally { working = false; copy.disabled = false; close.disabled = false; }
  });
  copy.id = 'healthRepairCopy'; copy.hidden = true;
  const actions = el('div', undefined, 'settings-actions'); actions.append(close, start, copy);
  modal.append(heading, context, el('p', 'L’IA préparera une proposition dans le terminal. Vous pourrez la faire appliquer après avoir donné votre accord sur les changements. Cette ouverture n’autorise aucune modification.', 'notice'), prompt, feedback, actions);
  let proposal = null, working = false;
  modal.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  modal.addEventListener('close', () => modal.remove()); document.body.append(modal); modal.showModal();
  try {
    const result = await window.aios.previewHealthRepair(agent.path, finding.id);
    if (!modal.open) return;
    if (!result.ok) throw Error(result.error);
    proposal = result.proposal; prompt.value = proposal.message;
    context.textContent = `${agent.name} · ${proposal.finding.title} · ${proposal.finding.file}`;
    const canLaunch = !!activeTool(agent) || window.aiosTerminal?.runningSessions?.().some(s => s.directory === agent.path);
    feedback.textContent = canLaunch ? 'Anomalie toujours confirmée. Vérifiez la demande avant de la transmettre.' : 'Choisissez un CLI disponible dans Réglages pour demander le correctif.'; start.disabled = !canLaunch;
  } catch (e) { if (modal.open) feedback.textContent = e.message; }
}
async function reviewMistakeProposal(item) {
  if (document.getElementById('mistakeAnalysis')) return;
  const modal = el('dialog'); modal.id = 'mistakeAnalysis'; modal.setAttribute('aria-labelledby', 'mistakeAnalysisTitle');
  const heading = el('h2', 'Analyser l’erreur dans le CLI'); heading.id = 'mistakeAnalysisTitle';
  const context = el('p', `${item.agent.name} · ${item.title}`);
  const prompt = el('textarea'); prompt.id = 'mistakeAnalysisPrompt'; prompt.readOnly = true; prompt.rows = 9; prompt.style.width = '100%'; prompt.setAttribute('aria-label', 'Demande d’analyse pour le CLI');
  const feedback = el('p', 'Relecture de l’erreur sur le disque…'); feedback.setAttribute('role', 'status');
  const close = button('Fermer', () => modal.close());
  const start = button('Demander l’analyse au CLI', async () => {
    if (working || !proposal) return;
    working = true; start.disabled = true; close.disabled = true; feedback.textContent = 'Relecture et ouverture du CLI…';
    try {
      const result = await window.aios.startMistakeProposal(item.agent.path, item.sourceId, proposal.revision);
      if (!result.ok) throw Error(result.error);
      await window.aiosTerminal.open(result.session);
      if (result.prepared) {
        start.hidden = true; copy.hidden = false;
        feedback.textContent = 'Une session existe déjà. Copiez la demande, puis envoyez-la quand le CLI attend votre message. Aucun texte n’a été envoyé automatiquement.';
      } else modal.close();
    } catch (e) { feedback.textContent = e.message; }
    finally { working = false; start.disabled = false; close.disabled = false; }
  });
  start.id = 'mistakeAnalysisStart'; start.disabled = true;
  const copy = button('Copier la demande et revenir au terminal', async () => {
    if (working || !proposal) return;
    working = true; copy.disabled = true; close.disabled = true;
    try {
      const result = await window.aios.copyMistakeProposal(item.agent.path, item.sourceId, proposal.revision);
      if (!result.ok) throw Error(result.error);
      modal.close();
    } catch (e) { feedback.textContent = e.message; }
    finally { working = false; copy.disabled = false; close.disabled = false; }
  });
  copy.hidden = true;
  const actions = el('div', undefined, 'settings-actions'); actions.append(close, start, copy);
  modal.append(heading, context, el('p', 'L’IA proposera un traitement dans le terminal. Vous pourrez l’écrire dans l’erreur après votre accord. Cette ouverture n’autorise aucune modification.', 'notice'), prompt, feedback, actions);
  let proposal = null, working = false;
  modal.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  modal.addEventListener('close', () => modal.remove()); document.body.append(modal); modal.showModal();
  try {
    const result = await window.aios.previewMistakeProposal(item.agent.path, item.sourceId);
    if (!modal.open) return;
    if (!result.ok) throw Error(result.error);
    proposal = result.proposal; prompt.value = proposal.message;
    const canLaunch = !!activeTool(item.agent) || window.aiosTerminal?.runningSessions?.().some(s => s.directory === item.agent.path);
    feedback.textContent = canLaunch ? 'Aucune recommandation écrite. Vérifiez la demande avant de la transmettre.' : 'Choisissez un CLI disponible dans Réglages pour demander l’analyse.';
    start.disabled = !canLaunch;
  } catch (e) { if (modal.open) feedback.textContent = e.message; }
}
function renderDoctorCare(parent, agent) {
  const care = snapshot.doctor?.find(a => a.agentPath === agent.path); if (!care) return;
  const history = el('details', undefined, 'doctor-care');
  history.append(el('summary', `Historique du Docteur · ${care.events.length} événements`));
  if (care.pendingUpdate) history.append(el('p', `Contrôle après mise à jour en attente de la version ${care.pendingUpdate.target}.`, 'notice'));
  history.append(el('p', 'Les contrôles passés et les réparations demandées pour ce compagnon, pour suivre son évolution. Rien à faire ici.', 'muted'));
  for (const event of [...care.events].reverse().slice(0, 20)) {
    const detail = el('details', undefined, 'doctor-event');
    detail.append(el('summary', `${new Date(event.at).toLocaleString(window.aiosI18n?.locale || 'fr-FR')} · ${event.title}`));
    if (event.note) detail.append(el('p', event.note));
    if (event.message) detail.append(el('pre', event.message, 'health-evidence'));
    if (event.finding) detail.append(el('p', `${event.finding.title} · ${event.finding.file} · ${event.finding.detail}`));
    if (event.backup) detail.append(el('p', `Copie des fichiers avant réparation : ${event.backup}`, 'muted'));
    for (const finding of event.asked || []) detail.append(el('p', `${finding.title} · ${finding.file} · ${finding.detail}`));
    if (event.findings) {
      const confirmed = event.findings.filter(f => f.severity === 'confirmed').length;
      detail.append(el('p', event.findings.length ? `${confirmed} à régler · ${event.findings.length - confirmed} à regarder (version ${event.version || '?'}, ${event.checks} vérifications).` : `Tout allait bien (version ${event.version || '?'}, ${event.checks} vérifications).`));
      for (const finding of event.findings) detail.append(el('p', `${finding.title} · ${finding.file} · ${finding.detail}`, 'muted'));
          }
    if (event.personal) {
      detail.append(el('p', `${event.newFindings?.length || 0} nouveaux constats · ${event.noLongerObserved?.length || 0} constats plus observés. Le périmètre des contrôles peut changer avec la version.`));
      detail.append(el('p', 'Comparaison des fichiers personnels : une modification demande une relecture, sans prouver une perte de contenu.', 'notice'));
      for (const file of event.personal) detail.append(el('p', `${file.file} : ${file.status}`));
    }
    history.append(detail);
  }
  if (window.aios?.recordDoctorAgreement) history.append(el('p', 'Facultatif : si vous avez validé une réparation directement dans le terminal, notez-la ici pour en garder la trace.', 'muted'), button('Noter une réparation validée dans le terminal', () => {
    const modal = el('dialog'), title = el('h2', 'Noter une réparation validée'), text = el('textarea'); modal.id = 'doctorAgreement'; title.id = 'doctorAgreementTitle'; modal.setAttribute('aria-labelledby', title.id); text.rows = 5; text.maxLength = 4000; text.style.width = '100%'; text.setAttribute('aria-label', 'Correctif validé et limites de votre accord');
    const feedback = el('p'); feedback.setAttribute('role', 'status');
    const close = button('Annuler', () => modal.close()); let saving = false;
    const save = button('Enregistrer ma déclaration', async () => {
      if (saving) return; saving = true; save.disabled = close.disabled = true;
      try { const result = await window.aios.recordDoctorAgreement(agent.path, text.value); if (!result.ok) throw Error(result.error); modal.close(); await reload(); }
      catch (e) { feedback.textContent = e.message; }
      finally { saving = false; save.disabled = close.disabled = false; }
    });
    modal.append(title, el('p', 'Décrivez en quelques mots la réparation que vous avez acceptée dans le terminal. C’est une simple note dans l’historique : rien n’est envoyé à l’agent.'), text, feedback, close, save);
    modal.addEventListener('cancel', event => { if (saving) event.preventDefault(); }); modal.addEventListener('close', () => modal.remove()); document.body.append(modal); modal.showModal(); text.focus();
  }, 'doctor-note'));
  parent.append(history);
}
function renderHealth() {
  const panel = $('planned'); panel.hidden = false; panel.replaceChildren();
  const report = snapshot.health;
  if (!report) { panel.append(el('p', 'Bilan indisponible. Actualisez la lecture.', 'notice')); return; }
  const results = report.agents.filter(a => !selected || a.agentPath === selected);
  const findings = results.flatMap(a => a.findings);
  const toFix = findings.filter(f => f.severity === 'confirmed').length, toLook = findings.length - toFix;
  const verdict = el('div', undefined, `health-verdict ${toFix ? 'confirmed' : toLook ? 'review' : 'ok'}`);
  verdict.append(el('strong', toFix ? `${toFix} ${toFix > 1 ? 'problèmes' : 'problème'} à régler` : toLook ? `Rien d’urgent · ${toLook} ${toLook > 1 ? 'points' : 'point'} à regarder quand vous aurez le temps` : 'Tout va bien : rien à faire'),
    el('p', toFix ? 'Ouvrez le compagnon concerné ci-dessous et suivez la ligne « Que faire » de chaque problème.' : toLook ? 'Ce ne sont pas des erreurs. Chaque point dit ci-dessous s’il y a quelque chose à faire.' : `Les fichiers de mémoire ${results.length > 1 ? 'des compagnons sont complets et bien formés' : 'de ce compagnon sont complets et bien formés'}.`));
  panel.append(verdict);
  const about = el('details', undefined, 'health-about');
  about.append(el('summary', 'À quoi sert le Docteur ?'), el('p', 'Il vérifie que les fichiers de mémoire de chaque compagnon sont présents et complets (rien de coupé, pas de point en double, une recommandation pour chaque décision). Il ne modifie jamais rien lui-même : pour réparer, il prépare une demande que l’agent exécute dans le terminal, après votre accord. Seule exception : les réparations simples, si vous les avez laissées au pilote dans ses réglages.'), el('p', `Dernier contrôle : ${new Date(report.checkedAt).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}. ${report.scope}`, 'muted'));
  panel.append(about);
  if (snapshot.doctorError) panel.append(el('p', snapshot.doctorError, 'warning'));
  if (snapshot.warnings.length) panel.append(el('p', 'Le bilan ne couvre pas les emplacements qui n’ont pas pu être parcourus :', 'warning'), el('pre', snapshot.warnings.join('\n')));
  const overview = el('div', undefined, 'health-overview');
  for (const [value, label] of [[results.length, 'Compagnons examinés'], [toFix, 'Problèmes à régler'], [toLook, 'Points à regarder']]) { const card = el('div', undefined, 'health-stat'); card.append(el('strong', String(value)), el('span', label)); overview.append(card); }
  panel.append(overview);
  const filter = el('select'); filter.setAttribute('aria-label', 'Filtrer les constats du bilan');
  for (const [value, label] of [['', 'Tous les constats'], ['confirmed', 'Problèmes à régler'], ['review', 'Points à regarder']]) filter.append(new Option(label, value));
  filter.value = healthSeverity; filter.onchange = () => { healthSeverity = filter.value; renderHealth(); }; panel.append(filter);
  if (!selected && report.recurring.length) {
    const recurring = el('section', undefined, 'health-recurring'); recurring.append(el('h2', 'Constats partagés dans le parc'), el('p', 'Ces regroupements comptent des agents distincts, pas seulement des fichiers. Ils ne prouvent ni une cause commune ni un défaut du gabarit. Ils restent affichés indépendamment du filtre.', 'muted'));
    for (const group of report.recurring) {
      const details = el('details'); details.append(el('summary', `${group.title} · ${group.agents.length} compagnons · ${group.occurrences} constats`));
      for (const p of group.agents) { const agent = snapshot.agents.find(a => a.path === p); if (agent) details.append(button(agent.name, () => go('health', agent.path), 'health-agent-link')); }
      recurring.append(details);
    }
    panel.append(recurring);
  }
  for (const result of results) {
    const agent = snapshot.agents.find(a => a.path === result.agentPath); if (!agent) continue;
    const visible = result.findings.filter(f => !healthSeverity || f.severity === healthSeverity).sort((a, b) => Number(a.severity !== 'confirmed') - Number(b.severity !== 'confirmed'));
    const section = el('details', undefined, 'health-agent'); section.open = !!selected || visible.some(f => f.severity === 'confirmed');
    const agentFix = result.findings.filter(f => f.severity === 'confirmed').length, agentLook = result.findings.length - agentFix;
    section.append(el('summary', `${agent.name} · ${agentFix ? `${agentFix} à régler` : agentLook ? `${agentLook} à regarder` : '✓ rien à faire'}`), el('p', `${result.profile} · ${result.checks} vérifications`, 'muted'));
    if (!visible.length) section.append(el('p', result.findings.length ? 'Aucun constat pour ce filtre.' : 'Tout va bien : aucun problème trouvé dans les fichiers de ce compagnon. Rien à faire.'));
    for (const finding of visible) {
      const card = el('article', undefined, `health-finding ${finding.severity}`);
      card.append(el('span', finding.severity === 'confirmed' ? 'À RÉGLER' : 'À REGARDER', 'label'), el('h3', finding.title), el('p', finding.detail), ...(finding.action ? [el('p', `Que faire : ${finding.action}`, 'health-action')] : []), el('p', `${finding.file} · ligne ${finding.line}`, 'muted'));
      if (finding.evidence) card.append(el('pre', finding.evidence, 'health-evidence'));
      card.append(button(agent.texts[finding.file] !== undefined ? 'Consulter la source ↗' : 'Voir le constat ↗', () => {
        if (agent.texts[finding.file] !== undefined) { source(agent, finding.file, finding.line); return; }
        sourceRecommendation.replaceChildren(); $('sourceTitle').textContent = finding.title;
        $('sourcePath').textContent = `${nativePath(agent.path, 'ai-memory/' + finding.file)} · contrôle du ${new Date(report.checkedAt).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}`;
        $('sourceText').textContent = `${finding.detail}\n\nExtrait observé (limité à 280 caractères ; ce n’est pas le fichier complet) :\n${finding.evidence || 'Aucun extrait disponible.'}`; $('source').showModal();
      }, 'skills-source'));
      if ((finding.severity === 'confirmed' || finding.rule === 'RECOMMENDATION_MISSING') && window.aios?.previewHealthRepair) card.append(button(finding.rule === 'RECOMMENDATION_MISSING' ? 'Demander sa recommandation à l’agent' : 'Proposer un correctif avec l’IA', () => reviewHealthRepair(agent, finding), 'health-repair'));
      section.append(card);
    }
    renderDoctorCare(section, agent);
    panel.append(section);
  }
  panel.append(el('p', 'Pour réparer un problème : cliquez sur « Proposer un correctif avec l’IA », acceptez ou refusez la proposition de l’agent dans le terminal, puis cliquez sur Actualiser pour vérifier.', 'notice'));
}
// Ce qui attend vraiment l'opérateur : une décision que l'agent va trier lui-même sous peu (item.sorting, pilot-recos.mjs)
// ne l'envoie pas en salle d'attente. Seulement là où AIOS peut lancer ce tri ; ailleurs, tout compte.
const beingSorted = (agent, item) => item.sorting === true && !!window.aios?.startPilotRecos && activeTool(agent)?.id === 'claude';
const waitsForOperator = agent => agent.items.filter(item => matchesKind(item, 'pending:decisions') && !beingSorted(agent, item));
const healthProblems = agent => (snapshot.health?.agents || []).find(a => a.agentPath === agent.path)?.findings.filter(f => f.severity === 'confirmed') || [];
function officeState(agent, running) {
  const key = value => value.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const decisions = waitsForOperator(agent);
  // Un terminal ouvert l'emporte : le compagnon est à son bureau, même avec des décisions en attente.
  const sessions = running.filter(s => key(s.directory) === key(agent.path));
  // Sauf en soin : tant que le problème est là, il reste à l'infirmerie avec sa proposition de correctif.
  if (sessions.length && sessions.every(s => s.mode === 'health') && healthProblems(agent).length) return { state: 'sick', pending: decisions.length, detail: 'Correctif en cours avec le Docteur', care: sessions[0] };
  if (sessions.length) return { state: 'work', pending: decisions.length, detail: `Terminal ouvert : ${[...new Set(sessions.map(s => s.toolName || 'CLI'))].join(', ')}` };
  // Sollicité hors d'AIOS : sa tâche vient de partir (relancée par son pilote, par exemple) ou il écrit dans sa mémoire.
  const background = outsideWork(agent);
  if (background?.detail) return { state: 'work', pending: decisions.length, detail: background.detail };
  // Un problème « à régler » du Docteur passe avant les décisions : l'agent va d'abord à l'infirmerie.
  const problems = healthProblems(agent);
  if (problems.length) return { state: 'sick', pending: decisions.length, detail: problems[0].title };
  if (decisions.length) return { state: 'dec', detail: decisions[0].title };
  return { state: 'rest', detail: '' };
}
let officeFocus = '';
// Compagnons mis à la corbeille : la lecture suivante peut encore les voir, à moitié effacés (et le
// Docteur les enverrait à l'infirmerie). AIOS les oublie tout de suite ; le Plateau leur fait ses adieux.
const departed = new Map(), FAREWELL = 11000;
const pathKey = value => value.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
const withoutDeparted = data => {
  for (const [k, d] of departed) if (Date.now() - d.at > 60000) departed.delete(k);
  if (!departed.size) return data;
  const gone = path => departed.has(pathKey(path || ''));
  return { ...data, agents: data.agents.filter(a => !gone(a.path)), health: data.health && { ...data.health, agents: (data.health.agents || []).filter(a => !gone(a.agentPath)) } };
};
// Le pilote du Plateau est le compagnon qui pilote le plus d'agents d'après paire.md.
const officePilotPath = () => (snapshot.missions?.groups || []).filter(g => snapshot.agents.some(a => a.path === g.coordinatorPath)).sort((x, y) => y.members.length - x.members.length)[0]?.coordinatorPath || '';
function renderOffice() {
  if (!window.aiosOffice) return;
  const office = $('office');
  office.hidden = false;
  let host = office.querySelector('.office-scene-host'), side = office.querySelector('.office-side');
  if (!host) {
    const layout = el('div', undefined, 'office-layout');
    host = el('div', undefined, 'office-scene-host'); side = el('aside', undefined, 'office-side');
    side.setAttribute('aria-live', 'polite');
    layout.append(host, side); office.replaceChildren(layout);
  }
  const running = window.aiosTerminal?.runningSessions?.() || [];
  const all = snapshot.agents.map(a => ({ key: a.path, name: a.name, quips: a.quips || [], ...officeState(a, running) }));
  const pilotPath = officePilotPath(), pilot = pilotPath ? all.find(a => a.key === pilotPath) : null;
  // Réunion d'équipe en cours : les membres qui n'ont rien d'autre à faire (ni terminal, ni décision,
  // ni infirmerie) passent en salle de réunion, avec celui qui la mène.
  const decisions = all.filter(a => a.state === 'dec').length;
  const team = officeMeeting(all, pilot), meeting = team?.active ? team : officeConsult(all, pilot, team);
  const agents = all.filter(a => a !== pilot);
  if (officeFocus && officeFocus !== QUALITY_FOCUS && !all.some(a => a.key === officeFocus)) officeFocus = '';
  if (!officeFocus) officeFocus = (all.find(a => a.state === 'sick') || all.find(a => a.state === 'dec'))?.key || '';
  window.aiosOffice.render(host, {
    agents,
    pilot,
    selected: officeFocus,
    decisions,
    onOpen: path => { officeFocus = path; renderOffice(); },
    onPilot: () => openPending('pending:decisions'),
    onDoctor: () => go('health'),
    onQuality: () => { officeFocus = QUALITY_FOCUS; renderOffice(); },
    qualitySelected: officeFocus === QUALITY_FOCUS,
    meeting,
    funerals: [...departed.values()].filter(d => Date.now() - d.at < FAREWELL)
  });
  if (officeFocus === QUALITY_FOCUS) renderQualitySide(side); else renderOfficeSide(side, all, pilot);
}
const QUALITY_FOCUS = ':responsable-qualite';
// Celui qui mène la réunion : un pilote d'équipe en 0.53, la réunion en cours d'abord, sinon le
// dernier résumé ou les pratiques en vigueur.
function meetingHost() {
  const hosts = (snapshot.agents || []).filter(a => a.team && a.meeting && versionAtLeast(a.version, 53));
  return hosts.find(a => MEETING_ACTIVE.includes(a.meeting.stage)) || hosts.find(a => a.meeting.summary) || hosts.find(a => a.meeting.practices?.length) || hosts[0] || null;
}
function officeMeeting(all, pilot) {
  const host = meetingHost();
  if (!host) return null;
  // La salle n'est occupée que pendant que la réunion travaille vraiment (terminal de l'étape ouvert) :
  // une réunion interrompue rend chacun à sa place en attendant sa reprise.
  // Le verdict rendu, chacun retourne à ses occupations : le pilote finit le second temps à son bureau.
  const m = host.meeting, active = m.stage !== 'apply' && meetingBusy(host);
  if (active) {
    const members = new Set(teamMembers(host).map(a => a.path));
    for (const a of all) if ((members.has(a.key) || a.key === host.path) && a.state === 'rest') { a.state = 'meet'; a.detail = 'En réunion d’équipe'; }
  }
  return { active, talking: meetingBusy(host), stage: m.stage, host: active && host.path !== pilot?.key ? host.path : '', pilotIn: active && host.path === pilot?.key, practices: m.practices || [] };
}
// Un pilote fait relire son plan : il va s'asseoir à la table du Responsable qualité, même si son terminal est
// resté ouvert, et regagne son bureau dès que l'avis est rendu. Une réunion d'équipe en cours passe avant.
function officeConsult(all, pilot, meeting) {
  const review = snapshot.planReview, who = review && all.find(a => a.key === review.pilotPath);
  if (!who || who.care) return meeting;
  // Au bureau du pilote, ses décisions en attente gardent leur signe ; ailleurs, elles le suivent.
  if (who !== pilot || who.state === 'rest' || who.state === 'work') {
    if (who.state !== 'meet') who.pending ||= who.state === 'dec' ? 1 : 0;
    who.state = 'meet'; who.label = 'Chez le Responsable qualité'; who.detail = `Il fait relire le plan « ${review.title} ».`;
  }
  return { active: true, talking: true, stage: 'plan', host: who === pilot ? '' : who.key, pilotIn: who === pilot, practices: meeting?.practices || [] };
}
function renderQualitySide(side) {
  side.replaceChildren();
  const host = meetingHost();
  const head = el('div', undefined, 'office-side-head');
  head.append(el('h2', 'Responsable qualité'), el('span', snapshot.planReview ? 'En relecture' : host && meetingBusy(host) ? 'En réunion' : 'Disponible', 'office-side-state meet'));
  side.append(head, el('p', 'Il challenge chaque leçon que le pilote propose à la réunion d’équipe : un cas réel, utile à plusieurs, vérifiable, sans doublon, et pas plus de vingt pratiques. Tu n’as rien à décider.', 'muted'), el('p', 'Il relit aussi les plans, avant un choix important de ta part puis sur le livrable final.', 'muted'));
  const review = snapshot.planReview;
  if (review) { side.append(el('p', `Il relit le plan « ${review.title} » de ${review.pilot}.`)); if (review.asks) side.append(el('p', 'Il attend sans doute une réponse de ta part dans son terminal.', 'warning')); const s = qualitySession(); if (s) side.append(button('Voir son terminal', () => window.aiosTerminal.open(s), 'office-side-open')); }
  if (!host) { side.append(el('p', 'Aucun pilote d’équipe au gabarit 0.53.0 pour l’instant.', 'muted')); return; }
  const m = host.meeting, box = el('section', undefined, 'office-side-meeting');
  box.append(el('h3', `Réunion de l’équipe de ${host.name}`), el('p', MEETING_STAGES[m.stage] || MEETING_STAGES.idle, 'muted'));
  if (m.summary) { box.append(el('h3', 'Résumé à lire')); box.append(el('pre', m.summary)); }
  const practices = m.practices || [];
  box.append(el('h3', practices.length ? `Bonnes pratiques en vigueur (${practices.length})` : 'Pas encore de bonne pratique'));
  if (practices.length) { const list = el('ul'); for (const x of practices) list.append(el('li', `${x.id} · ${x.text} · ${x.status}${x.where ? ` · ${x.where}` : ''}`)); box.append(list); }
  side.append(box);
  const session = (!review && qualitySession()) || (meetingBusy(host) ? pilotSession(host) : null);
  if (session) side.append(button(m.stage === 'review' ? 'Voir le terminal du Responsable qualité' : `Voir le terminal de réunion de ${host.name}`, () => window.aiosTerminal.open(session), 'office-side-open'));
  side.append(button(`Ouvrir la fiche de ${host.name} (réglages de la réunion sous ⚙)`, () => go('desktop', host.path), 'office-side-open'));
}
const acceptAllMessages = new Map();
let acceptAllArmed = '', acceptingAll = false;
function acceptAllButton(agent, items) {
  const n = items.length, armed = acceptAllArmed === agent.path;
  const label = acceptingAll ? 'Transmission…' : armed ? `Confirmer : suivre ${n} reco${n > 1 ? 's' : ''}` : `Accepter toutes les recos (${n})`;
  const b = button(label, () => armed ? acceptAll(agent, items) : (acceptAllArmed = agent.path, renderOffice()), `office-side-state dec office-accept-all${armed ? ' is-armed' : ''}`);
  b.type = 'button'; b.disabled = acceptingAll || (!activeTool(agent) && !armed);
  b.title = activeTool(agent) ? 'Enregistre ton accord pour chaque décision qui a une recommandation, puis ouvre le terminal avec un seul message.' : toolMissing(agent);
  return b;
}
async function acceptAll(agent, items) {
  if (acceptingAll) return;
  acceptingAll = true; acceptAllArmed = ''; acceptAllMessages.delete(agent.path); renderOffice();
  let saved = 0;
  try {
    for (const item of items) {
      if (item.acceptance) { saved++; continue; }
      const result = await window.aios.acceptDecision(agent.path, item.decisionKey, item.revision);
      if (!result.ok) throw Error(`« ${item.title} » : ${result.error}`);
      saved++;
    }
    const result = await window.aios.transmitDecisions(agent.path, items.map(i => ({ key: i.decisionKey, revision: i.revision })));
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.delivery.session);
    acceptAllMessages.set(agent.path, { error: false, text: `${saved} accord${saved > 1 ? 's' : ''} enregistré${saved > 1 ? 's' : ''} et transmis au terminal en un seul message. Prise en compte non confirmée : regarde la réponse de l’agent.` });
  } catch (e) {
    acceptAllMessages.set(agent.path, { error: true, text: saved ? `${saved} accord${saved > 1 ? 's' : ''} enregistré${saved > 1 ? 's' : ''}. ${e.message}` : e.message });
  } finally { acceptingAll = false; await reload(); render(); }
}
function renderOfficeSide(side, agents, pilot) {
  side.replaceChildren();
  const agent = snapshot.agents.find(a => a.path === officeFocus), state = agents.find(a => a.key === officeFocus);
  if (!agent) {
    side.append(el('h2', 'Clique sur un compagnon'), el('p', 'Ce qu’il attend de toi s’affiche ici : tu peux donner ton accord, lui répondre ou ouvrir sa fiche.', 'muted'));
    return;
  }
  const waiting = agent.items.filter(i => matchesKind(i, 'pending:decisions')).map(i => ({ agent, ...i }));
  const pending = waiting.filter(i => !beingSorted(agent, i)), sorting = waiting.filter(i => beingSorted(agent, i));
  const head = el('div', undefined, 'office-side-head');
  head.append(el('h2', pilot?.key === agent.path ? `${agent.name} · pilote` : agent.name));
  // « Attend ta décision » devient un bouton quand des recommandations peuvent être suivies d'un coup.
  const followable = pending.filter(i => i.decisionKey && i.revision && i.recommendation && !i.acceptanceReason);
  if (state?.state === 'dec' && followable.length && window.aios?.acceptDecision && window.aios?.transmitDecisions) head.append(acceptAllButton(agent, followable));
  else head.append(el('span', state?.state === 'sick' ? 'À l’infirmerie' : state?.state === 'dec' ? 'Attend ta décision' : state?.state === 'work' ? 'Au travail' : state?.state === 'meet' ? state.label || 'En réunion' : 'Au repos', `office-side-state ${state?.state || ''}`));
  side.append(head);
  const problems = healthProblems(agent);
  if (problems.length) {
    const box = el('section', undefined, 'office-side-health');
    box.append(el('h3', `Le Docteur a signalé ${problems.length} problème${problems.length > 1 ? 's' : ''} à régler`));
    for (const f of problems.slice(0, 4)) box.append(el('p', `${f.title} · ${f.file}`, 'muted'));
    if (problems.length > 4) box.append(el('p', `et ${problems.length - 4} autre${problems.length - 4 > 1 ? 's' : ''}.`, 'muted'));
    if (state?.care?.unattended) box.append(el('p', 'L’agent fait une réparation simple dans son terminal, après une copie de ses fichiers. En cas de doute, il t’y pose la question.'), button('Voir la réparation', () => window.aiosTerminal.open(state.care), 'office-side-open'));
    else if (state?.care) box.append(el('p', 'L’agent prépare un correctif dans son terminal. Rien n’est écrit sans ton accord.'), button('Voir la proposition et répondre', () => window.aiosTerminal.open(state.care), 'office-side-open'));
    else {
      if (agent.careAskedAt) box.append(el('p', `Correctif déjà demandé le ${new Date(agent.careAskedAt).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}. AIOS ne le redemande pas seul.`, 'muted'));
      // Un conflit de rôle dans une paire se tranche par l'opérateur : rien à demander à l'agent.
      if (window.aios?.startCareNow && state?.state === 'sick' && problems.some(f => f.rule !== 'PAIR_CONFLICT')) {
        const treat = button(careNow === agent.path ? 'Ouverture du soin…' : 'Soigner maintenant', () => treatNow(agent), 'office-treat'); treat.disabled = !!careNow || !activeTool(agent);
        box.append(treat, el('p', activeTool(agent) ? 'L’agent répare tout de suite ce qui est simple, après une copie de ses fichiers. Pour le reste, il te propose un correctif et attend ton accord.' : toolMissing(agent), 'muted'));
      }
    }
    if (careNowMessages.has(agent.path)) { const note = el('p', careNowMessages.get(agent.path), 'warning'); note.setAttribute('role', 'alert'); box.append(note); }
    box.append(button('Voir le bilan de santé', () => go('health', agent.path), 'office-side-open'));
    side.append(box);
  }
  const pilotControl = pilotMemberControl(agent, renderOffice);
  if (pilotControl) side.append(pilotControl);
  const bulk = acceptAllMessages.get(agent.path);
  if (bulk) { const note = el('p', bulk.text, bulk.error ? 'warning' : 'decision-transmission-status'); note.setAttribute('role', bulk.error ? 'alert' : 'status'); side.append(note); }
  if (state?.detail && state.state !== 'dec' && state.state !== 'sick') side.append(el('p', state.detail, 'muted'));
  const others = agent.items.filter(i => !matchesKind(i, 'pending:decisions')).length;
  if (!pending.length) side.append(el('p', 'Rien n’attend ta décision.', 'office-side-empty'));
  const itemCard = item => {
    const card = el('article', undefined, 'office-side-item');
    card.append(el('h3', item.title));
    if (item.detail) card.append(el('p', item.detail, 'muted'));
    const actions = itemActions(item);
    if (actions) card.append(actions);
    return card;
  };
  for (const item of pending) side.append(itemCard(item));
  if (sorting.length) {
    const box = el('details', undefined, 'office-side-sorting');
    box.append(el('summary', sorting.length > 1 ? `${sorting.length} points que l’agent va trier lui-même` : 'Un point que l’agent va trier lui-même'), el('p', 'Il règle ce qui est courant à sa prochaine session de tri. Ce qu’il te laisse reviendra ici. Tu peux aussi décider tout de suite.', 'muted'), ...sorting.map(itemCard));
    side.append(box);
  }
  const settled = settledChoices(agent);
  if (settled) side.append(settled);
  if (others) side.append(el('p', `${others} autre${others > 1 ? 's' : ''} point${others > 1 ? 's' : ''} à suivre dans sa fiche.`, 'muted'));
  side.append(button('Ouvrir la fiche du compagnon', () => go('desktop', agent.path), 'office-side-open'));
}
// Ce que l'agent a réglé seul (choix-courants.md, everyday-choices.mjs). Chez un pilote : toute son équipe, sur sept jours.
const CHOICES_DAYS = 7;
const undoMessages = new Map();
let undoing = false;
async function undoChoice(agent, choice) {
  if (undoing) return; undoing = true; undoMessages.delete(agent.path); renderOffice();
  try {
    const result = await window.aios.undoChoice(agent.path, { id: choice.id });
    if (!result.ok) throw Error(result.error);
    await window.aiosTerminal.open(result.session);
    undoMessages.set(agent.path, { error: false, text: result.pasted ? `Le terminal de ${agent.name} était déjà ouvert : appuie sur Entrée dans ce terminal pour l’envoyer.` : `Demande envoyée à ${agent.name}.` });
  } catch (e) { undoMessages.set(agent.path, { error: true, text: e.message }); }
  finally { undoing = false; renderOffice(); }
}
function settledChoices(agent) {
  const team = agent.team ? (snapshot.coordination?.groups || []).find(g => samePath(g.coordinatorPath, agent.path))?.members.filter(m => m.status === 'resolved').map(m => snapshot.agents.find(a => samePath(a.path, m.targetPath))).filter(Boolean) || [] : [];
  const since = Date.now() - CHOICES_DAYS * 86400000, owners = [agent, ...team.filter(a => a !== agent)];
  const rows = owners.flatMap(a => (a.choices || []).map(choice => ({ a, choice }))).filter(({ a, choice }) => choice.at === null ? a === agent : choice.at >= since).sort((x, y) => (y.choice.at || 0) - (x.choice.at || 0));
  const notes = owners.map(a => undoMessages.get(a.path)).filter(Boolean);
  if (!rows.length && !notes.length) return null;
  const box = el('details', undefined, 'office-side-settled'), count = rows.filter(r => r.choice.state === 'applied').length;
  box.open = officeSettled; box.addEventListener('toggle', () => { officeSettled = box.open; });
  box.append(el('summary', `Réglé sans toi (${count})`), el('p', team.length ? 'Les choix courants de l’équipe, sur sept jours. Rien à faire, sauf si tu n’es pas d’accord.' : 'Ses choix courants, sur sept jours. Rien à faire, sauf si tu n’es pas d’accord.', 'muted'));
  for (const note of notes) { const p = el('p', note.text, note.error ? 'warning' : 'decision-transmission-status'); p.setAttribute('role', note.error ? 'alert' : 'status'); box.append(p); }
  for (const { a, choice } of rows) {
    const card = el('article', undefined, 'office-side-choice');
    card.append(el('h3', choice.choice), el('p', choice.done), el('p', [team.length ? a.name : '', choice.date, choice.state === 'undone' ? 'annulé' : ''].filter(Boolean).join(' · '), 'muted'));
    if (choice.state === 'applied' && choice.id && window.aios?.undoChoice) { const undo = button('Annuler ce choix', () => undoChoice(a, choice)); undo.type = 'button'; undo.disabled = undoing || !activeTool(a); undo.title = choice.undo ? `Pour revenir en arrière : ${choice.undo}` : ''; card.append(undo); }
    box.append(card);
  }
  return box;
}
let officeSettled = false;
function itemActions(item) {
  if (item.kind === 'Décision' || item.decisionKey) {
    const actions = el('div', undefined, 'recommendation');
    const recommendation = el('p', undefined, item.recommendation ? '' : 'muted');
    recommendation.append(el('strong', 'Recommandation : '), el('span', item.recommendation || 'Non renseignée dans le fichier.'));
    actions.append(recommendation, button(`Source : ${item.file} · point ${item.sourceId || 'non renseigné'} · ligne ${item.line}`, () => source(item.agent, item.file, item.line), 'skills-source recommendation-source'));
    if (item.agreementScope) actions.append(el('p', `Précision complémentaire : ${item.agreementScope}`, 'muted'));
    if (item.unrecordedAcceptance) actions.append(el('p', UNRECORDED_DECISION, 'notice'));
    if (item.pilotAskedAt) actions.append(el('p', `Déjà vu au nom du pilote le ${new Date(item.pilotAskedAt).toLocaleString(window.aiosI18n?.locale || 'fr-FR')}. S’il reste ici, l’agent l’a laissé : à toi de trancher.`, 'muted'));
    if (item.acceptance) {
      actions.append(el('p', `Accord enregistré le ${new Date(item.acceptance.acceptedAt).toLocaleString(window.aiosI18n?.locale || 'fr-FR')} · à prendre en compte par l’agent.`, 'agreement-recorded'));
      actions.append(button('Voir l’accord enregistré', () => {
        sourceRecommendation.replaceChildren();
        $('sourceTitle').textContent = 'Accord enregistré'; $('sourcePath').textContent = nativePath(item.agent.path, 'ai-memory/' + item.acceptance.receiptFile);
        $('sourceText').textContent = JSON.stringify(item.acceptance, null, 2); $('source').showModal();
      }, 'skills-source'));
      if (window.aios?.transmitDecision) actions.append(button('Transmettre l’accord au terminal', () => reviewRecommendation(item), 'transmit-decision'));
      if (decisionTransmissionMessages.has(item.decisionKey)) actions.append(el('p', decisionTransmissionMessages.get(item.decisionKey), 'decision-transmission-status'));
    }
    else if (item.recommendation && !item.acceptanceReason && window.aios?.acceptDecision) actions.append(button(window.aios.transmitDecision ? 'Accepter et transmettre au terminal' : 'Accepter la recommandation', () => reviewRecommendation(item), 'accept-recommendation'));
    else if (item.acceptanceReason) actions.append(el('p', item.acceptanceReason, 'muted'));
    else if (!window.aios?.acceptDecision) actions.append(el('p', 'Acceptation disponible dans l’application de bureau.', 'muted'));
    if (mistakeNeedsAnalysis(item)) actions.append(button('Analyser dans le CLI', () => reviewMistakeProposal(item), 'mistake-analysis'));
    if (!item.acceptance && item.decisionIdentified && window.aios?.prepareDecisionReply) actions.append(button('Préparer une réponse au terminal', () => prepareDecisionResponse(item), 'prepare-decision-reply'));
    if (replyFeedback.has(item.decisionKey)) actions.append(el('p', replyFeedback.get(item.decisionKey), 'warning'));
    return actions;
  } else if (mistakeNeedsAnalysis(item) && window.aios?.previewMistakeProposal) {
    const actions = el('div', undefined, 'recommendation');
    actions.append(button('Analyser dans le CLI', () => reviewMistakeProposal(item), 'mistake-analysis'));
    return actions;
  }
  return null;
}
function render() {
  if (companionSettings.open) renderCompanionUpdate();
  if (!snapshot) return;
  renderUnrecorded();
  const agents = snapshot.agents, module = modules.find(m => m.id === view);
  const visible = agents.filter(a => !selected || a.path === selected);
  const entries = visible.flatMap(a => a.items.map(item => ({ agent: a, ...item })));
  $('navigation').replaceChildren();
  for (const m of modules.filter(m => !m.hidden)) {
    const b = button('', () => go(m.id), `module ${view === m.id ? 'active' : ''}`);
    b.setAttribute('aria-current', view === m.id ? 'page' : 'false');
    b.append(el('span', m.icon, 'nav-icon'), el('span', m.name));
    if (m.id === 'interventions') b.append(el('small', agents.reduce((n, a) => n + a.items.length, 0), 'nav-count'));
    const news = m.id === 'missions' ? missionNews() : 0;
    if (news) { const dot = el('small', news, 'nav-count nav-news'), text = news > 1 ? `${news} résultats ou questions à ouvrir` : 'Un résultat ou une question à ouvrir'; dot.title = text; b.append(dot); b.setAttribute('aria-label', `${teamT(m.name)}. ${teamT(text)}`); }
    $('navigation').append(b);
  }
  $('agents').replaceChildren(); $('agentCount').textContent = agents.length;
  for (const a of agents) {
    const b = button('', () => go('desktop', a.path), `agent-nav ${selected === a.path ? 'active' : ''}`);
    b.dataset.agentPath = a.path;
    const name = el('span', undefined, 'agent-nav-name'); name.append(el('span', a.name, 'agent-nav-label'));
    b.append(el('span', a.name.slice(0, 1), 'mini-avatar'), name, el('small', a.items.length)); $('agents').append(b);
  }
  updateTerminalIndicators();
  const breadcrumb = $('breadcrumb');
  breadcrumb.replaceChildren();
  breadcrumb.setAttribute('role', 'navigation');
  breadcrumb.setAttribute('aria-label', 'Fil d’Ariane');
  breadcrumb.append(button('Espace personnel', () => go('office'), 'crumb'));
  const separator = () => { const span = el('span', '/', 'crumb-separator'); span.setAttribute('aria-hidden', 'true'); return span; };
  breadcrumb.append(separator());
  if (selected) {
    // La vue Fichiers n'existe que pour un compagnon : son fil d'Ariane revient à sa fiche.
    const name = visible[0]?.name || 'Dossier indisponible', files = view === 'files';
    breadcrumb.append(files ? button(name, () => go('desktop', selected), 'crumb') : button(module.name, () => go(view), 'crumb'), separator());
    const current = el('span', files ? module.name : name, 'crumb-current');
    current.setAttribute('aria-current', 'page'); breadcrumb.append(current);
  } else {
    const current = el('span', module.name, 'crumb-current');
    current.setAttribute('aria-current', 'page'); breadcrumb.append(current);
  }
  $('eyebrow').textContent = selected ? 'COMPAGNON / CONSULTATION' : 'ESPACE DE TRAVAIL';
  $('heading').textContent = selected ? visible[0]?.name || 'Dossier indisponible' : view === 'desktop' ? 'Bureau des compagnons' : module.name;
  companionCog.hidden = !selected || !visible[0] || !window.aios?.renameAgent; companionCog.disabled = renamingCompanion;
  $('subtitle').textContent = module.description || ({ desktop: 'Vos compagnons et les points à suivre, réunis dans un même espace.', interventions: 'Examiner les points déclarés, retrouver le contexte et les preuves.', files: 'Consulter les fichiers originaux, sans les modifier.', settings: 'Le périmètre et les limites de la lecture actuelle.' })[view];
  if (selected && visible[0]?.folderName) $('subtitle').textContent = `Dossier : ${visible[0].folderName}`;
  $('pageBadge').textContent = ['desktop', 'interventions', 'office', 'map', 'missions', 'coordination'].includes(view) && window.aios?.acceptDecision ? 'Consultation · accords explicites' : 'Lecture seule';
  for (const id of ['stats', 'overview', 'listPanel', 'details', 'planned', 'settings', 'office', 'map']) $(id).hidden = true;
  renderInspector(selected ? visible[0] : null);
  renderAgentActions(selected ? visible[0] : null);
  renderSchedules(selected ? visible[0] : null);
  renderSkills(selected ? visible[0] : null);
  $('footerCount').textContent = `${agents.length} compagnons · ${agents.reduce((n, a) => n + a.items.length, 0)} points extraits`;
  document.body.classList.toggle('view-office', view === 'office' && !selected);
  document.body.classList.toggle('view-map', view === 'map');
  document.body.classList.toggle('view-team', view === 'coordination' || view === 'missions');
  if (view === 'map') { renderMap(false); return; }
  if (view === 'office' && !selected) { renderOffice(); return; }
  if (view === 'coordination') { renderCoordination(); return; }
  if (view === 'missions') { renderMissions(); return; }
  if (view === 'health') { renderHealth(); return; }
  if (view === 'settings') {
    renderSettings(); return;
  }
  if (view === 'desktop') {
    $('stats').hidden = false; $('stats').replaceChildren();
    for (const [count, label, detail, category] of [[visible.length, 'Compagnons', 'Dossiers détectés'], [entries.filter(i => matchesKind(i, 'pending:decisions')).length, 'Décisions explicites', 'En attente de votre accord', 'pending:decisions'], [entries.filter(i => matchesKind(i, 'pending:errors')).length, 'Erreurs ouvertes', 'À examiner dans leur contexte', 'pending:errors'], [entries.filter(i => matchesKind(i, 'pending:prevention')).length, 'Suivis de prévention', 'Corrigés, preuve à compléter', 'pending:prevention']]) {
      const card = category ? button('', () => openPending(category), 'stat stat-link') : el('div', undefined, 'stat');
      if (category) { card.dataset.pendingCategory = category; card.setAttribute('aria-label', `${label} : ${count} · afficher la liste en attente`); card.title = 'Afficher la liste en attente'; }
      card.append(el('span', label), el('strong', count), el('small', detail + (category ? ' · Voir ↗' : ''))); $('stats').append(card);
    }
    if (!selected) {
      $('overview').hidden = false; $('overview').replaceChildren();
      const title = el('div', undefined, 'sectiontitle'); title.append(el('h2', 'Compagnons'), el('span', 'Dossiers locaux', 'muted'));
      if (window.aios?.createCompanion) { const create = button('Nouveau compagnon', openCompanionCreate, 'primary'); create.id = 'newCompanion'; title.append(create); }
      $('overview').append(title);
      const grid = el('div', undefined, 'agent-grid');
      for (const a of agents) {
        const card = el('article', undefined, 'agent-card');
        const inspect = button('', () => go('desktop', a.path), 'agent-open');
        const top = el('div', undefined, 'agent-card-top'); top.append(el('span', a.name.slice(0, 2).toUpperCase(), 'avatar'), el('span', a.issues.length ? 'Lecture partielle' : 'Sources lisibles', a.issues.length ? 'state warning' : 'state'));
        inspect.append(top, el('h3', a.name), el('p', `${a.items.length} points extraits · ${Object.keys(a.texts).length} fichiers`), el('span', 'Inspecter le compagnon ↗', 'card-link'));
        if (a.folderName && a.folderName !== a.name) inspect.append(el('small', `Dossier : ${a.folderName}`, 'muted'));
        card.append(inspect);
        const version = button(a.version ? `Compagnon ${a.version}` : 'Version non renseignée', () => source(a, 'VERSION.md'), 'version-label');
        version.title = 'Version déclarée dans ai-memory/VERSION.md'; card.append(version);
        appendUpdateProgress(card, a);
        const skillButton = button('', () => go('desktop', a.path), 'skills-summary');
        skillButton.append(el('span', a.competencies?.length ? `Compétences · ${a.competencies.length}` : 'Compétences', 'skills-label'), el('span', skillsSummary(a)));
        skillButton.title = 'Consulter les grades par compétence'; card.append(skillButton);
        if (a.updateStatus === 'available' && !updateProgress.has(a.path)) {
          const update = button('Mettre à jour ↗', () => launchCompanionUpdate(a), 'update-companion');
          update.disabled = !!updatingAgent || !!launchingAgent || !window.aios?.updateCompanion || !activeTool(a);
          update.title = window.aios?.updateCompanion ? activeTool(a) ? `Ouvrir ${activeTool(a).name} pour vérifier et préparer la mise à jour ; accord demandé avant écriture.` : toolMissing(a) : 'Disponible dans l’application de bureau mise à jour';
          card.append(el('small', `Version ${snapshot.release.version} disponible`, 'update-hint'), update, el('small', `${activeTool(a)?.name || 'CLI à choisir dans Réglages'} · accord avant écriture`, 'update-hint'));
        } else if (a.updateStatus === 'available') {
          card.append(el('small', `Version ${snapshot.release.version} disponible`, 'update-hint'));
        } else {
          card.append(el('p', updateStatusLabels[a.updateStatus] || updateStatusLabels.unverified, 'update-state'));
        }
        const message = updateMessages.get(a.path);
        if (message) { const note = el('p', message.text, message.error ? 'warning' : 'update-message'); note.setAttribute('role', message.error ? 'alert' : 'status'); card.append(note); }
        grid.append(card);
      }
      if (!agents.length) grid.append(el('p', 'Aucun dossier compatible détecté. Consultez Réglages pour voir les répertoires parcourus.'));
      $('overview').append(grid);
    }
  }
  if (view === 'files' || selected) {
    $('details').hidden = false; $('details').replaceChildren();
    const title = el('div', undefined, 'sectiontitle'); title.append(el('h2', 'Fichiers des compagnons'), el('span', 'Sources originales · lecture seule', 'muted')); $('details').append(title);
    for (const a of visible) {
      const d = el('details', undefined, 'source-folder'); d.open = !!selected;
      d.append(el('summary', `${a.name} · ${Object.keys(a.texts).length} fichiers`), el('p', a.path, 'path')); fileButtons(a, d);
      if (a.issues.length) d.append(el('pre', a.issues.join('\n'), 'warning')); $('details').append(d);
    }
    if (view === 'files') return;
  }
  syncInterventionAgentFilter(agents);
  $('listPanel').hidden = false;
  $('listTitle').textContent = view === 'desktop' && !selected ? 'Points à suivre' : 'Interventions et suivis';
  $('items').replaceChildren();
  const filtered = entries.filter(i => (view !== 'interventions' || !interventionAgent || i.agent.path === interventionAgent) && matchesKind(i, kind) && `${i.agent.name} ${i.agent.folderName || ''} ${i.title} ${i.detail}`.toLocaleLowerCase('fr').includes(query));
  filtered.sort((a, b) => Number(/Décision|Erreur ouverte|Autorisation/.test(b.kind)) - Number(/Décision|Erreur ouverte|Autorisation/.test(a.kind)));
  $('itemCount').textContent = filtered.length;
  for (const item of filtered) {
    const wrapper = el('article', undefined, 'decision-item');
    const row = button('', () => source(item.agent, item.file, item.line), 'item');
    row.append(el('span', /Erreur ouverte/.test(item.kind) ? '!' : /Décision/.test(item.kind) ? '?' : '·', `item-symbol ${/Erreur ouverte/.test(item.kind) ? 'error' : ''}`));
    const text = el('div', undefined, 'item-text'); text.append(el('h3', item.title), el('p', `${item.agent.name} · ${item.detail}`));
    row.append(text, el('span', item.kind, 'badge'), el('span', item.date || '—', 'item-date'), el('span', '↗', 'source-arrow')); wrapper.append(row);
    const actions = itemActions(item);
    if (actions) wrapper.append(actions);
    $('items').append(wrapper);
  }
  if (!filtered.length) $('items').append(el('p', 'Aucun point extrait pour cette sélection. Les fichiers sources restent consultables ; du texte libre peut contenir d’autres demandes.', 'empty'));
}
// CLI absent : l'installeur officiel, dont la commande exacte est affichée, s'exécute dans le terminal d'AIOS.
function installOffer(tool) {
  const box = el('div', undefined, 'cli-install');
  const command = el('code', tool.install.command);
  const feedback = el('p', '', 'muted'); feedback.setAttribute('role', 'status');
  const go = button(`Installer ${tool.name}`, async () => {
    go.disabled = true; feedback.textContent = 'Ouverture du terminal…';
    try {
      const result = await window.aios.installTool(tool.id); if (!result.ok) throw Error(result.error);
      await window.aiosTerminal?.open(result.session);
      feedback.textContent = 'Installation lancée dans le terminal. AIOS relance la détection quand elle se termine.';
    } catch (e) { feedback.textContent = e.message; go.disabled = false; }
  });
  box.append(el('p', `Installer ${tool.name} avec la commande officielle :`, 'muted'), command, go, feedback);
  return box;
}
// Un modèle refusé vient d'être remis en automatique chez l'agent : la lecture suit.
window.addEventListener('aios-model-reset', () => { mapReload().catch(() => {}); });
window.addEventListener('aios-cli-installed', () => { load(true).catch(() => {}); });

// Redessiner remplace le champ où l'opérateur écrit ou dicte, et coupe la dictée du système : l'affichage attend.
let lateRender = false;
function lateDraw() { if (lateRender && !window.aiosVoice?.dictating()) { lateRender = false; render(); } }
async function load(forceRelease = false) {
  if (busy) return; busy = true; $('refresh').disabled = true;
  try {
    let next;
    if (window.aios) next = await window.aios.snapshot(forceRelease === true);
    else { const response = await fetch('/api/snapshot'); if (!response.ok) throw Error(response.status); next = await response.json(); }
    next = withoutDeparted(next);
    const progressChanged = reconcileUpdateProgress(next.agents);
    const pairs = g => JSON.stringify((g?.missions?.groups || []).map(x => x.members.map(m => m.relay))), pairsChanged = !!snapshot && pairs(snapshot) !== pairs(next);
    const changed = progressChanged || !snapshot || JSON.stringify([snapshot.agents, snapshot.missions, snapshot.planReview, snapshot.coordination, snapshot.departments, snapshot.roots, snapshot.warnings, snapshot.release, snapshot.tools, snapshot.preferredTool, snapshot.health?.agents, snapshot.health?.recurring, snapshot.doctor, snapshot.doctorError]) !== JSON.stringify([next.agents, next.missions, next.planReview, next.coordination, next.departments, next.roots, next.warnings, next.release, next.tools, next.preferredTool, next.health?.agents, next.health?.recurring, next.doctor, next.doctorError]); snapshot = next;
    renderHeld();
    window.aiosTerminal?.setDecisions?.(snapshot.agents);
    if (window.aiosTerminal?.renameAgent) for (const agent of snapshot.agents) window.aiosTerminal.renameAgent(agent.path, agent.name);
    if (changed) {
      const old = kind; $('kind').replaceChildren(new Option('Tous les types', ''));
      const pendingGroup = el('optgroup'); pendingGroup.label = 'En attente';
      for (const [value, label] of pendingCategories) pendingGroup.append(new Option(label, value)); $('kind').append(pendingGroup);
      for (const k of [...new Set(snapshot.agents.flatMap(a => a.items.map(i => i.kind)))].sort()) $('kind').append(new Option(k, k));
      $('kind').value = old; kind = $('kind').value; lateRender = true;
    }
    lateDraw();
    window.aiosVoice?.follow(snapshot, waitsForOperator);
    $('status').textContent = `Lecture locale · ${new Date(snapshot.scannedAt).toLocaleTimeString(window.aiosI18n?.locale || 'fr-FR')} · toutes les 15 s`;
    if (!roundsChecked) { roundsChecked = true; setTimeout(autoPilotRounds, 0); }
    setTimeout(autoMeetings, 3000);
    setTimeout(autoMemberUpdates, 6000);
    setTimeout(autoPilotCare, 9000);
    setTimeout(autoPilotRecos, 12000);
    setTimeout(closeFinishedCare, 1000);
    setTimeout(autoTasks, 4500);
    setTimeout(autoReviews, 1500);
    setTimeout(autoPairs, 7500);
    setTimeout(autoQueue, 13500);
    setTimeout(closeFinishedRecos, 1000);
  } catch { $('status').textContent = 'Lecture impossible · les données affichées peuvent être périmées'; }
  finally { busy = false; $('refresh').disabled = false; }
}
// Après une écriture : une relecture déjà en cours a pu lire l'état d'avant. On attend sa fin, puis on relit.
async function reload(forceRelease = false) { while (busy) await new Promise(resolve => setTimeout(resolve, 50)); await load(forceRelease); }
$('refresh').onclick = () => load(true); $('close').onclick = () => $('source').close();
$('decisionReview').addEventListener('close', () => { decisionReviewId++; });
$('decisionCancel').onclick = () => $('decisionReview').close();
$('search').oninput = e => { query = e.target.value.toLocaleLowerCase('fr'); render(); };
$('kind').onchange = e => { kind = e.target.value; render(); };
$('companion').onchange = e => {
  interventionAgent = e.target.value;
  if (view === 'interventions' && selected && selected !== interventionAgent) go('interventions', interventionAgent);
  else render();
};
if (window.aios?.acceptDecision) {
  document.querySelector('.readonly').textContent = '◉ Consultation · accords explicites';
  document.querySelector('.sidebar-bottom small').textContent = 'Accords sur confirmation uniquement';
}
// Langue et thème à portée de main, dans la barre du haut (ils restent aussi dans les Réglages).
(function headerPrefs() {
  const box = el('span', undefined, 'header-prefs');
  const langs = el('span', undefined, 'header-langs'); langs.setAttribute('role', 'group'); langs.setAttribute('aria-label', 'Langue de l’application');
  for (const value of ['fr', 'en']) {
    const b = button(value.toUpperCase(), async () => {
      if ((window.aiosI18n?.lang || 'fr') === value) return;
      langs.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try { await window.aiosI18n.set(value); } catch { langs.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
    }, 'header-pref');
    b.type = 'button'; b.id = `headerLanguage-${value}`; b.setAttribute('aria-pressed', String((window.aiosI18n?.lang || 'fr') === value)); langs.append(b);
  }
  const theme = button('', async () => { theme.disabled = true; try { await window.aiosTheme.set(window.aiosTheme.current() === 'light' ? 'dark' : 'light'); } catch {} finally { theme.disabled = false; } }, 'header-pref header-theme');
  theme.type = 'button'; theme.id = 'headerTheme';
  const show = () => { const light = window.aiosTheme.current() === 'light'; theme.textContent = light ? '☾' : '☀'; theme.title = light ? 'Passer en mode sombre' : 'Passer en mode clair'; theme.setAttribute('aria-label', theme.title); };
  show(); window.addEventListener('aios-theme-changed', show);
  box.append(langs, ...(window.aiosVoice ? [window.aiosVoice.button()] : []), theme); document.querySelector('.systemright').prepend(box);
})();
// Le terminal fermé parce que l'agent a fini : ses dernières traces ne le font pas passer pour un agent au travail.
window.addEventListener('aios-session-finished', e => { careReleased.set(e.detail.directory, Date.now()); });
window.addEventListener('aios-terminal-sessions-changed', updateTerminalIndicators);
window.addEventListener('aios-terminal-sessions-changed', () => { if (snapshot && updateProgress.size && view !== 'office') render(); });
window.addEventListener('aios-terminal-sessions-changed', () => { if (view === 'office' && !selected && snapshot) renderOffice(); });
window.addEventListener('aios-terminal-sessions-changed', () => { if (['missions', 'coordination'].includes(view) && snapshot) { lateRender = true; lateDraw(); } });
load(); setInterval(load, 15000);
