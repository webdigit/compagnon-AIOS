let snapshot, selected = '', query = '', kind = '', busy = false, view = 'desktop';
let draftRoots = null, settingsBusy = false, settingsMessage = '', settingsError = false;
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const button = (text, action, cls = '') => { const b = el('button', text, cls); b.onclick = action; return b; };
let launchingAgent = '';
let updatingAgent = '';
const updateMessages = new Map();
const launchMessages = new Map();
const activeTool = () => snapshot?.tools?.find(t => t.id === snapshot.preferredTool && t.available && t.supported);
let decisionReviewId = 0;
async function reviewRecommendation(item) {
  const request = ++decisionReviewId;
  const modal = $('decisionReview'), content = $('decisionContent'), confirm = $('decisionConfirm'), feedback = $('decisionFeedback');
  content.replaceChildren(el('p', 'Vérification de la recommandation actuelle…')); feedback.textContent = ''; confirm.disabled = true; confirm.onclick = null;
  modal.showModal();
  try {
    const result = await window.aios.previewDecision(item.agent.path, item.decisionKey, item.revision);
    if (!modal.open || request !== decisionReviewId) return;
    if (!result.ok) throw Error(result.error);
    const d = result.decision;
    content.replaceChildren(el('h3', d.title), el('p', `Compagnon : ${item.agent.name} · ${d.file} · décision ${d.sourceId}`, 'muted'), el('h3', 'Recommandation de l’agent'), el('p', d.recommendation), el('h3', 'Portée de votre accord'), el('p', d.agreementScope || 'Accord sur cette recommandation. L’agent devra vérifier ses autorisations avant toute exécution.'));
    if (!d.integrationReady) content.append(el('p', 'Cet agent n’a pas encore le module de lecture des accords AIOS. L’accord sera conservé, mais sa prise en compte nécessitera une mise à jour de l’agent ou la lecture explicite du reçu dans sa session.', 'notice'));
    if (d.existing) { feedback.textContent = 'Cet accord est déjà enregistré. L’agent doit encore le prendre en compte.'; return; }
    confirm.disabled = false;
    confirm.onclick = async () => {
      confirm.disabled = true; $('decisionCancel').disabled = true; feedback.textContent = 'Enregistrement…';
      try {
        const saved = await window.aios.acceptDecision(item.agent.path, d.decisionKey, d.revision);
        if (!saved.ok) throw Error(saved.error);
        item.acceptance = saved.decision;
        const current = snapshot.agents.find(a => a.path === item.agent.path)?.items.find(i => i.decisionKey === item.decisionKey);
        if (current) current.acceptance = saved.decision;
        feedback.textContent = 'Accord enregistré. À prendre en compte par l’agent ; aucune action exécutée par AIOS.';
        await load(); render();
      } catch (e) { feedback.textContent = e.message; }
      finally { $('decisionCancel').disabled = false; }
    };
  } catch (e) { feedback.textContent = e.message; }
}
const agentActions = el('section', undefined, 'agent-actions');
agentActions.id = 'agentActions';
document.querySelector('.pagehead').after(agentActions);
const agentSkills = el('section', undefined, 'agent-skills');
agentSkills.id = 'agentSkills'; agentActions.after(agentSkills);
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
function renderAgentActions(agent) {
  agentActions.hidden = !agent;
  agentActions.replaceChildren();
  if (!agent) return;
  if (!window.aios?.openClaude) {
    agentActions.append(el('p', 'L’ouverture d’un CLI est disponible dans l’application de bureau mise à jour.', 'muted')); return;
  }
  const tool = activeTool();
  const launch = button(launchingAgent === agent.path ? 'Ouverture du terminal…' : tool ? `Ouvrir avec ${tool.name} ↗` : 'Choisir un CLI dans Réglages', async () => {
    if (!tool) { go('settings'); return; }
    if (launchingAgent) return;
    launchingAgent = agent.path; launchMessages.delete(agent.path); renderAgentActions(agent);
    try {
      const result = await window.aios.openClaude(agent.path);
      if (result.ok) await window.aiosTerminal.open(result.session);
      launchMessages.set(agent.path, { error: !result.ok, text: result.ok ? 'Session disponible dans le terminal intégré ci-dessous.' : result.error });
    } catch { launchMessages.set(agent.path, { error: true, text: 'Impossible d’ouvrir le terminal. Relancez AIOS et réessayez.' }); }
    finally {
      launchingAgent = '';
      renderAgentActions(snapshot?.agents.find(a => a.path === selected));
    }
  }, 'launch-claude');
  launch.disabled = !!launchingAgent;
  agentActions.append(launch, el('p', 'Lance le CLI choisi dans le terminal intégré de ce dossier. Il conserve ses propres permissions ; AIOS n’écrit pas directement dans l’agent.', 'muted'));
  const message = launchMessages.get(agent.path);
  if (message) { const text = el('p', message.text, message.error ? 'warning' : 'muted'); text.setAttribute('role', message.error ? 'alert' : 'status'); agentActions.append(text); }
}
const modules = [
  { id: 'desktop', icon: '▦', name: 'Bureau' },
  { id: 'interventions', icon: '◷', name: 'Interventions' },
  { id: 'files', icon: '▤', name: 'Dossiers' },
  { id: 'missions', icon: '⚑', name: 'Missions', description: 'Pilotes et exécutants déclarés dans les fichiers paire.md.' },
  { id: 'coordination', icon: '⌘', name: 'Coordination', description: 'Les coordinateurs et leurs équipes, d’après les fichiers equipe.md.' },
  { id: 'learning', icon: '◇', name: 'Apprentissage', future: true, description: 'Accompagner la progression des compétences depuis un espace commun.', features: [['Relire les règles', 'Examiner leur origine, leurs usages et leurs contradictions.'], ['Évaluer une compétence', 'Rassembler les preuves avant une décision de grade.'], ['Accorder une capacité', 'Enregistrer une décision explicite, datée et attribuée.']] },
  { id: 'catalog', icon: '⊞', name: 'Catalogue', future: true, description: 'Installer et entretenir les compagnons depuis leurs dépôts sources.', features: [['Installer une graine', 'Choisir un dépôt GitHub et une version identifiée.'], ['Comparer les versions', 'Examiner les changements avant une migration.'], ['Préserver la mémoire', 'Distinguer la graine, les personnalisations et les données.']] },
  { id: 'history', icon: '↺', name: 'Historique', future: true, description: 'Retrouver les changements opérés par AIOS et préparer leur récupération.', features: [['Journal des décisions', 'Retrouver l’auteur, la date et les fichiers concernés.'], ['Sauvegardes', 'Conserver une version récupérable avant toute écriture future.'], ['Conflits', 'Repérer les changements concurrents avant enregistrement.']] },
  { id: 'settings', icon: '⚙', name: 'Réglages' }
];
function go(next, agent = '') { view = next; selected = agent; render(); document.querySelector('.content-scroll').scrollTop = 0; }
function source(agent, file, line) {
  $('sourceTitle').textContent = `${agent.name} · ${file}${line ? ` · ligne ${line}` : ''}`;
  $('sourcePath').textContent = `${agent.path} / ai-memory / ${file}`;
  $('sourceText').textContent = agent.texts[file] || 'Fichier absent ou non lisible.';
  $('source').showModal(); $('sourceText').scrollTop = line ? Math.max(0, (line - 5) * 21) : 0;
}
function fileButtons(agent, parent) {
  for (const [file, info] of Object.entries(agent.metadata)) {
    const b = button('', () => source(agent, file), 'file-row');
    b.append(el('span', '▤', 'file-icon'), el('span', file), el('small', new Date(info.modified).toLocaleDateString('fr-FR')), el('span', '↗')); parent.append(b);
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
  } else panel.append(el('p', 'LA SUITE', 'label'), el('p', 'Missions, coordination, apprentissage et catalogue ont leur place ici. Leurs écrans présentent le périmètre envisagé.', 'muted'));
  panel.append(el('p', 'À SAVOIR', 'label'), el('p', 'Les données reflètent les fichiers, pas une activité IA en direct. Les sessions ouvertes dans un terminal restent indépendantes d’AIOS.', 'muted'));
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
  appearance.append(choices, feedback); panel.prepend(appearance);
  const toolsSection = el('section', undefined, 'appearance');
  toolsSection.append(el('h2', 'Outil IA par défaut'), el('p', 'Seuls les CLI détectés, exécutables et pris en charge sont proposés. La connexion au compte et les droits du projet se vérifient dans la session. Actualiser relance la détection.', 'muted'));
  const toolChoice = el('select'); toolChoice.setAttribute('aria-label', 'Outil IA par défaut');
  toolChoice.append(new Option('Choisir un outil disponible', ''));
  toolChoice.options[0].disabled = true;
  for (const t of snapshot.tools || []) {
    const option = new Option(`${t.name}${t.available ? '' : ' · indisponible'}`, t.id); option.disabled = !t.available || !t.supported; toolChoice.append(option);
    toolsSection.append(el('p', `${t.name} : ${t.available ? t.version || 'détecté' : t.reason || 'non installé'}`, 'muted'));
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
        await load();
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
function renderCoordination(isMissions = false) {
  const panel = $('planned'); panel.hidden = false; panel.replaceChildren();
  const graph = snapshot[isMissions ? 'missions' : 'coordination'] || { groups: [], unlinked: snapshot.agents.map(a => a.path) };
  const sourceFile = isMissions ? 'paire.md' : 'equipe.md';
  const agentAt = path => snapshot.agents.find(a => a.path === path);
  panel.append(el('p', isMissions ? 'Les traits montrent les relations de pilotage déclarées dans paire.md. Ils ne signifient pas qu’une mission est en cours. Chaque rôle appartient à une paire, pas à l’agent entier.' : 'Les traits représentent les membres déclarés dans equipe.md, pas une activité ou une délégation en temps réel. Cliquez sur un agent reconnu pour l’inspecter.', 'muted'));
  for (const group of graph.groups) {
    const coordinator = agentAt(group.coordinatorPath); if (!coordinator) continue;
    const section = el('section', undefined, 'coord-group');
    const title = el('div', undefined, 'sectiontitle'); title.append(el('h2', `${isMissions ? 'Pilotage par' : 'Équipe de'} ${coordinator.name}`), el('span', `${group.members.length} ${isMissions ? 'exécutants' : 'membres déclarés'}`, 'muted')); section.append(title);
    const tree = el('div', undefined, 'coord-tree'); tree.setAttribute('aria-label', `${coordinator.name} coordonne les membres suivants`);
    const parent = button('', () => go('desktop', coordinator.path), 'coord-node coordinator-node');
    parent.append(el('span', isMissions ? 'PILOTE' : 'COORDINATEUR', 'label'), el('strong', coordinator.name), el('small', isMissions ? 'Pilote →' : 'Coordonne →')); tree.append(parent);
    const children = el('ul', undefined, 'coord-members');
    for (const member of group.members) {
      const row = el('li', undefined, 'coord-member'); const target = agentAt(member.targetPath);
      const node = target ? button('', () => go('desktop', target.path), 'coord-node') : el('div', undefined, 'coord-node unresolved-node');
      node.append(el('strong', member.name), el('span', target ? target.name : member.project || 'Projet non renseigné', 'muted'));
      const labels = { unresolved: 'Dossier non identifié dans le périmètre', ambiguous: 'Association ambiguë · à vérifier', self: 'Auto-relation déclarée · à vérifier', 'coordinator-member': 'Membre également coordinateur · à vérifier', confirmed: 'Pilote / exécutant concordants des deux côtés', 'one-sided': 'Relation déclarée d’un seul côté · à vérifier', conflict: 'Rôles contradictoires entre les deux fichiers · à vérifier' };
      if (labels[member.status]) node.append(el('small', labels[member.status], member.status === 'confirmed' ? 'muted' : 'warning'));
      else if (member.matchedBy === 'project-name') node.append(el('small', 'Associé par nom de projet', 'muted'));
      row.append(node); children.append(row);
    }
    if (!group.members.length) children.append(el('li', 'Aucun membre reconnu dans ce fichier.', 'muted'));
    tree.append(children); section.append(tree);
    for (const sourcePath of group.sourcePaths || [coordinator.path]) { const owner = agentAt(sourcePath); if (owner) section.append(button(`Consulter ${sourceFile} · ${owner.name} ↗`, () => source(owner, sourceFile), 'skills-source')); }
    panel.append(section);
  }
  if (!graph.groups.length) panel.append(el('p', `Aucune relation reconnue dans ${sourceFile}. Aucun lien n’est déduit des noms ou des grades des agents.`, 'notice'));
  if (isMissions && graph.unresolved?.length) {
    panel.append(el('h2', 'Déclarations à vérifier'));
    for (const row of graph.unresolved) { const owner = agentAt(row.ownerPath); if (owner) panel.append(button(`${owner.name} · ${row.role} avec ${row.name} · ${row.reason}`, () => source(owner, 'paire.md', row.line), 'wide')); }
  }
  if (graph.unlinked.length) {
    panel.append(el('h2', 'Sans relation identifiée'));
    panel.append(el('p', 'Ces agents ne sont pas reliés par les équipes lues. Cela ne prouve pas qu’ils ne sont pas coordonnés.', 'muted'));
    const list = el('div', undefined, 'coord-unlinked');
    graph.unlinked.forEach(path => { const a = agentAt(path); if (a) list.append(button(a.name, () => go('desktop', a.path))); }); panel.append(list);
  }
  panel.append(el('p', isMissions ? 'À venir : ouverture et suivi des missions. Aucun fichier de paire n’est modifié depuis cet écran.' : 'À venir : édition des équipes et suivi des délégations. Aucune relation n’est modifiée depuis cet écran.', 'notice'));
}
function render() {
  if (!snapshot) return;
  const agents = snapshot.agents, module = modules.find(m => m.id === view);
  const visible = agents.filter(a => !selected || a.path === selected);
  const entries = visible.flatMap(a => a.items.map(item => ({ agent: a, ...item })));
  $('navigation').replaceChildren();
  for (const m of modules) {
    const b = button('', () => go(m.id), `module ${view === m.id ? 'active' : ''}`);
    b.setAttribute('aria-current', view === m.id ? 'page' : 'false');
    b.append(el('span', m.icon, 'nav-icon'), el('span', m.name));
    if (m.future) b.append(el('small', 'À venir')); else if (m.id === 'interventions') b.append(el('small', agents.reduce((n, a) => n + a.items.length, 0), 'nav-count'));
    $('navigation').append(b);
  }
  $('agents').replaceChildren(); $('agentCount').textContent = agents.length;
  for (const a of agents) {
    const b = button('', () => go('desktop', a.path), `agent-nav ${selected === a.path ? 'active' : ''}`);
    b.append(el('span', a.name.slice(0, 1), 'mini-avatar'), el('span', a.name), el('small', a.items.length)); $('agents').append(b);
  }
  const breadcrumb = $('breadcrumb');
  breadcrumb.replaceChildren();
  breadcrumb.setAttribute('role', 'navigation');
  breadcrumb.setAttribute('aria-label', 'Fil d’Ariane');
  breadcrumb.append(button('Espace personnel', () => go('desktop'), 'crumb'));
  const separator = () => { const span = el('span', '/', 'crumb-separator'); span.setAttribute('aria-hidden', 'true'); return span; };
  breadcrumb.append(separator());
  if (selected) {
    breadcrumb.append(button(module.name, () => go(view), 'crumb'), separator());
    const current = el('span', visible[0]?.name || 'Dossier indisponible', 'crumb-current');
    current.setAttribute('aria-current', 'page'); breadcrumb.append(current);
  } else {
    const current = el('span', module.name, 'crumb-current');
    current.setAttribute('aria-current', 'page'); breadcrumb.append(current);
  }
  $('eyebrow').textContent = module.future ? 'FONCTIONNALITÉ ENVISAGÉE' : selected ? 'COMPAGNON / CONSULTATION' : 'ESPACE DE TRAVAIL';
  $('heading').textContent = selected ? visible[0]?.name || 'Dossier indisponible' : view === 'desktop' ? 'Bureau des compagnons' : module.name;
  $('subtitle').textContent = module.description || ({ desktop: 'Vos compagnons et les points à suivre, réunis dans un même espace.', interventions: 'Examiner les points déclarés, retrouver le contexte et les preuves.', files: 'Consulter les fichiers originaux, sans les modifier.', settings: 'Le périmètre et les limites de la lecture actuelle.' })[view];
  $('pageBadge').textContent = module.future ? 'À venir · non disponible' : ['desktop', 'interventions'].includes(view) && window.aios?.acceptDecision ? 'Consultation · accords explicites' : 'Lecture seule';
  for (const id of ['stats', 'overview', 'listPanel', 'details', 'planned', 'settings']) $(id).hidden = true;
  renderInspector(selected ? visible[0] : null);
  renderAgentActions(selected ? visible[0] : null);
  renderSkills(selected ? visible[0] : null);
  $('footerCount').textContent = `${agents.length} compagnons · ${agents.reduce((n, a) => n + a.items.length, 0)} points extraits`;
  if (view === 'coordination') { renderCoordination(); return; }
  if (view === 'missions') { renderCoordination(true); return; }
  if (module.future) {
    $('planned').hidden = false; $('planned').replaceChildren();
    const banner = el('div', undefined, 'future-banner'); banner.append(el('span', '◇', 'future-icon'), el('h2', 'Un emplacement prévu pour la suite'), el('p', 'Cet écran décrit le périmètre proposé. Aucune de ces actions n’est développée ou exécutée.')); $('planned').append(banner);
    const cards = el('div', undefined, 'future-grid');
    module.features.forEach(([title, detail], index) => { const card = el('article', undefined, 'future-card'); card.append(el('span', `0${index + 1}`, 'label'), el('h3', title), el('p', detail), el('span', 'À venir', 'badge')); cards.append(card); });
    $('planned').append(cards); return;
  }
  if (view === 'settings') {
    renderSettings(); return;
  }
  if (view === 'desktop') {
    $('stats').hidden = false; $('stats').replaceChildren();
    for (const [count, label, detail] of [[visible.length, 'Compagnons', 'Dossiers détectés'], [entries.filter(i => /Décision|Autorisation/.test(i.kind)).length, 'Décisions explicites', 'Déclarées dans les fichiers'], [entries.filter(i => /Erreur ouverte/.test(i.kind)).length, 'Erreurs ouvertes', 'À examiner dans leur contexte'], [entries.filter(i => /Prévention/.test(i.kind)).length, 'Suivis de prévention', 'Corrigés, preuve à compléter']]) {
      const card = el('div', undefined, 'stat'); card.append(el('span', label), el('strong', count), el('small', detail)); $('stats').append(card);
    }
    if (!selected) {
      $('overview').hidden = false; $('overview').replaceChildren();
      const title = el('div', undefined, 'sectiontitle'); title.append(el('h2', 'Compagnons'), el('span', 'Dossiers locaux', 'muted')); $('overview').append(title);
      const grid = el('div', undefined, 'agent-grid');
      for (const a of agents) {
        const card = el('article', undefined, 'agent-card');
        const inspect = button('', () => go('desktop', a.path), 'agent-open');
        const top = el('div', undefined, 'agent-card-top'); top.append(el('span', a.name.slice(0, 2).toUpperCase(), 'avatar'), el('span', a.issues.length ? 'Lecture partielle' : 'Sources lisibles', a.issues.length ? 'state warning' : 'state'));
        inspect.append(top, el('h3', a.name), el('p', `${a.items.length} points extraits · ${Object.keys(a.texts).length} fichiers`), el('span', 'Inspecter le compagnon ↗', 'card-link'));
        card.append(inspect);
        const version = button(a.version ? `Compagnon ${a.version}` : 'Version non renseignée', () => source(a, 'VERSION.md'), 'version-label');
        version.title = 'Version déclarée dans ai-memory/VERSION.md'; card.append(version);
        const skillButton = button('', () => go('desktop', a.path), 'skills-summary');
        skillButton.append(el('span', a.competencies?.length ? `Compétences · ${a.competencies.length}` : 'Compétences', 'skills-label'), el('span', skillsSummary(a)));
        skillButton.title = 'Consulter les grades par compétence'; card.append(skillButton);
        const update = button(updatingAgent === a.path ? 'Ouverture…' : 'Mettre à jour ↗', async () => {
          if (updatingAgent || launchingAgent) return;
          updatingAgent = a.path; updateMessages.delete(a.path); render();
          try {
            const result = await window.aios.updateCompanion(a.path);
            if (result.ok) await window.aiosTerminal.open(result.session);
            updateMessages.set(a.path, { error: !result.ok, text: result.ok ? result.session.reused ? 'Session de mise à jour déjà ouverte. La demande n’a pas été renvoyée ; poursuivez dans le terminal intégré.' : 'Demande ouverte dans le terminal intégré. Validez le plan avant toute modification.' : result.error });
          } catch { updateMessages.set(a.path, { error: true, text: 'Impossible d’ouvrir le CLI pour cette demande.' }); }
          finally { updatingAgent = ''; render(); }
        }, 'update-companion');
        update.disabled = !!updatingAgent || !!launchingAgent || !window.aios?.updateCompanion || !activeTool();
        update.title = window.aios?.updateCompanion ? activeTool() ? `Ouvrir ${activeTool().name} pour vérifier et préparer la mise à jour ; accord demandé avant écriture.` : 'Choisissez un CLI disponible dans Réglages.' : 'Disponible dans l’application de bureau mise à jour';
        if (a.updateStatus === 'available') {
          card.append(el('small', `Version ${snapshot.release.version} disponible`, 'update-hint'), update, el('small', `${activeTool()?.name || 'CLI à choisir dans Réglages'} · accord avant écriture`, 'update-hint'));
        } else {
          const labels = { current: 'À jour', ahead: 'Version supérieure à la dernière publiée', 'unknown-version': 'Version installée à vérifier', unverified: 'Vérification GitHub indisponible' };
          card.append(el('p', labels[a.updateStatus] || labels.unverified, 'update-state'));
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
  $('listPanel').hidden = false;
  $('listTitle').textContent = view === 'desktop' && !selected ? 'Points à suivre' : 'Interventions et suivis';
  $('items').replaceChildren();
  const filtered = entries.filter(i => (!kind || i.kind === kind) && `${i.agent.name} ${i.title} ${i.detail}`.toLocaleLowerCase('fr').includes(query));
  filtered.sort((a, b) => Number(/Décision|Erreur ouverte|Autorisation/.test(b.kind)) - Number(/Décision|Erreur ouverte|Autorisation/.test(a.kind)));
  $('itemCount').textContent = filtered.length;
  for (const item of filtered) {
    const wrapper = el('article', undefined, 'decision-item');
    const row = button('', () => source(item.agent, item.file, item.line), 'item');
    row.append(el('span', /Erreur ouverte/.test(item.kind) ? '!' : /Décision/.test(item.kind) ? '?' : '·', `item-symbol ${/Erreur ouverte/.test(item.kind) ? 'error' : ''}`));
    const text = el('div', undefined, 'item-text'); text.append(el('h3', item.title), el('p', `${item.agent.name} · ${item.detail}`));
    row.append(text, el('span', item.kind, 'badge'), el('span', item.date || '—', 'item-date'), el('span', '↗', 'source-arrow')); wrapper.append(row);
    if (item.decisionKey) {
      const actions = el('div', undefined, 'recommendation');
      actions.append(el('p', item.recommendation ? `Recommandation : ${item.recommendation}` : 'Recommandation non préparée dans le fichier.', item.recommendation ? '' : 'muted'));
      if (item.agreementScope) actions.append(el('p', `Portée de l’accord : ${item.agreementScope}`, 'muted'));
      if (item.acceptance) {
        actions.append(el('p', `Accord enregistré le ${new Date(item.acceptance.acceptedAt).toLocaleString('fr-FR')} · à prendre en compte par l’agent.`, 'agreement-recorded'));
        actions.append(button('Voir l’accord enregistré', () => {
          $('sourceTitle').textContent = 'Accord enregistré'; $('sourcePath').textContent = `${item.agent.path}/ai-memory/${item.acceptance.receiptFile}`;
          $('sourceText').textContent = JSON.stringify(item.acceptance, null, 2); $('source').showModal();
        }, 'skills-source'));
      }
      else if (item.recommendation && !item.acceptanceReason && window.aios?.acceptDecision) actions.append(button('Accepter la recommandation', () => reviewRecommendation(item), 'accept-recommendation'));
      else if (item.acceptanceReason) actions.append(el('p', item.acceptanceReason, 'muted'));
      else if (!window.aios?.acceptDecision) actions.append(el('p', 'Acceptation disponible dans l’application de bureau.', 'muted'));
      wrapper.append(actions);
    }
    $('items').append(wrapper);
  }
  if (!filtered.length) $('items').append(el('p', 'Aucun point extrait pour cette sélection. Les fichiers sources restent consultables ; du texte libre peut contenir d’autres demandes.', 'empty'));
}
async function load(forceRelease = false) {
  if (busy) return; busy = true; $('refresh').disabled = true;
  try {
    let next;
    if (window.aios) next = await window.aios.snapshot(forceRelease === true);
    else { const response = await fetch('/api/snapshot'); if (!response.ok) throw Error(response.status); next = await response.json(); }
    const changed = !snapshot || JSON.stringify([snapshot.agents, snapshot.roots, snapshot.warnings, snapshot.release, snapshot.tools, snapshot.preferredTool]) !== JSON.stringify([next.agents, next.roots, next.warnings, next.release, next.tools, next.preferredTool]); snapshot = next;
    if (changed) {
      const old = kind; $('kind').replaceChildren(new Option('Tous les types', ''));
      for (const k of [...new Set(snapshot.agents.flatMap(a => a.items.map(i => i.kind)))].sort()) $('kind').append(new Option(k, k));
      $('kind').value = old; kind = $('kind').value; render();
    }
    $('status').textContent = `Lecture locale · ${new Date(snapshot.scannedAt).toLocaleTimeString('fr-FR')} · toutes les 15 s`;
  } catch { $('status').textContent = 'Lecture impossible · les données affichées peuvent être périmées'; }
  finally { busy = false; $('refresh').disabled = false; }
}
$('refresh').onclick = () => load(true); $('close').onclick = () => $('source').close();
$('decisionReview').addEventListener('close', () => { decisionReviewId++; });
$('decisionCancel').onclick = () => $('decisionReview').close();
$('search').oninput = e => { query = e.target.value.toLocaleLowerCase('fr'); render(); };
$('kind').onchange = e => { kind = e.target.value; render(); };
if (window.aios?.acceptDecision) {
  document.querySelector('.readonly').textContent = '◉ Consultation · accords explicites';
  document.querySelector('.sidebar-bottom small').textContent = 'Accords sur confirmation uniquement';
}
load(); setInterval(load, 15000);
