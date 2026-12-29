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
  // « Au travail » veut dire la même chose ici et sur le Plateau.
  const running = window.aiosTerminal?.runningSessions?.() || [], working = a => officeState(a, running).state === 'work';
  window.aiosMap.render(host, snapshot, { working, theme: window.aiosTheme.current(), language: window.aiosI18n?.lang || 'fr', translate: window.aiosI18n?.t, agentTool: !!window.aios?.saveAgentTool, agentModel: !!window.aios?.saveAgentModel, createAgent: !!window.aios?.createCompanion, tasks: !!window.aios?.saveTask, skills: !!window.aios?.changeCompetency, agentNews: mapAgentNews, every: { round: Object.fromEntries(ROUND_CHOICES), meeting: Object.fromEntries(MEETING_CHOICES) }, canMeet: a => versionAtLeast(a.version, 53), control: mapControl, openFile: source });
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
const mapReload = () => reload();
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
// ---------- Le modèle d'un agent ou de l'équipe, pour une IA. La liste vient du CLI de cet ordinateur ; Claude n'en
// donne pas : ses familles (toujours la dernière version), ou un nom tapé à la main.
const modelLists = new Map(), modelTyping = new Set();
function modelList(provider, redraw) {
  const known = modelLists.get(provider); if (known && (!known.until || Date.now() < known.until)) { if (!known.value) known.waiting.add(redraw); return known.value; }
  const entry = { value: null, until: 0, waiting: new Set([redraw]) }; modelLists.set(provider, entry);
  window.aios.agentModelChoices(provider).then(r => r.ok ? r : { models: [], listed: false }, () => ({ models: [], listed: false })).then(value => { entry.value = value; entry.until = Date.now() + (value.models.length ? 600_000 : 20_000); for (const draw of entry.waiting) draw(); });
  return null;
}
// value null : pas de valeur commune, rien n'est présélectionné. save('') = automatique.
function modelSelect(key, provider, value, disabled, save, redraw) {
  const list = modelList(provider, redraw), out = [], select = el('select'); select.dataset.key = `${key}-select`; select.disabled = disabled || !list; select.setAttribute('aria-label', mapSay('Modèle')); select.setAttribute('data-no-i18n', '');
  if (value === null) { const o = new Option(mapSay('Choisir un modèle pour tous'), '-'); o.disabled = true; select.append(o); }
  select.append(new Option(mapSay('Automatique'), ''));
  const models = list?.models || [];
  for (const m of models.filter(m => !m.hidden || m.id === value)) select.append(new Option(provider === 'claude' ? mapSay(`${m.name}, dernière version`) : m.name, m.id));
  if (value && !models.some(m => m.id === value)) select.append(new Option(value, value));
  if (list && !list.listed) select.append(new Option(mapSay('Autre modèle…'), '+'));
  const typing = modelTyping.has(key) && list && !list.listed; select.value = typing ? '+' : value === null ? '-' : value;
  select.onchange = () => { if (select.value === '+') { modelTyping.add(key); redraw(); return; } modelTyping.delete(key); save(select.value); };
  out.push(select);
  if (typing) {
    const form = el('form', undefined, 'map-line'), input = el('input'); input.type = 'text'; input.required = true; input.maxLength = 80; input.spellcheck = false; input.autocapitalize = 'none'; input.dataset.key = `${key}-name`; input.setAttribute('aria-label', mapSay('Nom exact du modèle')); input.placeholder = mapSay('Nom exact du modèle'); input.disabled = disabled;
    const ok = mapButton(`${key}-ok`, 'Utiliser', null, 'primary'); ok.type = 'submit'; ok.onclick = null; ok.disabled = disabled;
    form.onsubmit = event => { event.preventDefault(); const name = input.value.trim(); if (name) save(name).then(saved => { if (saved) { modelTyping.delete(key); redraw(); } }); };
    form.append(input, ok); out.push(form, el('p', 'Un nom que l’IA ne connaît pas ne bloque rien : la session continue en automatique, et le réglage y revient.', 'muted'));
  }
  return out;
}
const MODEL_SAVED = 'Enregistré chez l’agent, pour les prochaines ouvertures par AIOS. Une session déjà ouverte garde son modèle.';
async function saveModel(agents, provider, model) {
  const result = mapChecked(await window.aios.saveAgentModel(agents.map(a => a.path), provider, model));
  for (const { path, value } of result.saved) for (const a of [...agents, ...(snapshot?.agents || [])]) if (samePath(a.path, path)) a.models = { ...a.models, [provider]: value };
  if (result.failed.length) throw Error(`Pas enregistré chez ${result.failed.map(f => f.name).join(', ')} : ${result.failed[0].error}`);
}
const mapSaved = async (key, work) => { await mapSave(key, work); return !mapMessages.get(key)?.error; };
function mapAgentModel({ agent, provider }) {
  const box = el('div', undefined, 'map-control'), key = `model:${agent.path}:${provider}`;
  box.append(...modelSelect(key, provider, agent.models?.[provider]?.model || '', mapBusy, next => mapSaved(key, async () => { await saveModel([agent], provider, next); return MODEL_SAVED; }), () => renderMap()));
  mapNote(key, box); return box;
}
function mapTeamModel({ agents, provider }) {
  const box = el('div', undefined, 'map-control'), key = `teamModel:${provider}`, toolOf = a => a.tool || snapshot.preferredTool || '';
  const t = window.aiosMap.teamModels(agents, (snapshot.tools || []).filter(x => x.id === provider), toolOf)[0]; if (!t) return box;
  const followers = t.rows.filter(a => !t.exceptions.includes(a)), saved = 'Enregistré chez les agents, pour les prochaines ouvertures par AIOS. Une session déjà ouverte garde son modèle.';
  box.append(...modelSelect(key, provider, t.rule, mapBusy, next => mapSaved(key, async () => { await saveModel(followers, provider, next); return saved; }), () => renderMap()));
  const list = el('ul', undefined, 'map-team');
  for (const a of t.rows) {
    const own = a.models?.[provider]?.model || '', out = t.exceptions.includes(a);
    const b = out ? mapButton(`model:${a.path}`, 'Suivre l’équipe', () => mapSaved(key, async () => { await saveModel([a], provider, t.rule); return saved; })) : mapButton(`model:${a.path}`, 'Faire une exception', () => { window.aiosMap.open([`agent:${a.path}`, 'model']); renderMap(); });
    b.disabled = mapBusy; list.append(mapTeamRow(a, own || 'automatique', out ? 'exception' : '', b, !!own));
  }
  box.append(list); mapNote(key, box); return box;
}
// ---------- Créer un agent : sa fiche, puis sa première session, où il l'inscrit lui-même dans sa mémoire.
// Le brouillon reste ici : la carte peut se redessiner (relecture, choix d'une IA) sans rien effacer.
const freshDraft = () => ({ name: '', role: '', mission: '', limits: '', habits: '', root: '', tool: '', model: '', more: false });
let mapDraft = freshDraft();
// Le nom affiché garde tout ; celui du dossier perd les signes que Windows refuse.
const draftFolder = name => name.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-').replace(/[. ]+$/, '').trim();
function mapNewAgent({ root: fixed }) {
  const box = el('div', undefined, 'map-control map-new'), places = (snapshot.departments || []).filter(d => !d.missing), draft = mapDraft, key = 'newAgent';
  if (!places.length) { box.append(el('p', 'Choisis d’abord le dossier où ranger tes agents.', 'warning'), mapButton('new-roots', 'Choisir un dossier', () => { window.aiosMap.open(['app', 'roots']); renderMap(); }, 'primary')); return box; }
  const root = fixed || (places.length === 1 ? places[0].path : places.some(d => d.path === draft.root) ? draft.root : ''), version = snapshot.release?.version;
  const create = mapButton('new-create', mapBusy ? 'Création…' : 'Créer l’agent', () => createFromDraft(root), 'primary'), ready = () => { create.disabled = mapBusy || !version || !root || !draftFolder(draft.name.trim()) || !draft.role.trim(); };
  let into = box;
  const field = (name, text, control, hint) => { const label = el('label', undefined, 'map-field'); label.append(el('span', text), control); if (hint) label.append(el('small', hint, 'muted')); control.dataset.key = `new-${name}`; control.disabled = mapBusy; into.append(label); return control; };
  const write = (name, text, max, { rows = 0, hint = '', example = '' } = {}) => {
    const input = el(rows ? 'textarea' : 'input'); if (rows) input.rows = rows; else { input.type = 'text'; input.autocomplete = 'off'; }
    input.maxLength = max; input.placeholder = mapSay(example); input.value = draft[name]; input.oninput = () => { draft[name] = input.value; ready(); }; return field(name, text, input, hint);
  };
  write('name', 'Son nom', 80, { example: 'Camille' });
  write('role', 'Son rôle', 160, { example: 'Rédiger les publications LinkedIn', hint: 'Une seule compétence pour commencer : fréquente, et facile à corriger.' });
  write('mission', 'Sa mission, facultatif', 1500, { rows: 3, example: 'Pour qui il travaille, ce qu’il prépare, à quoi ressemble un travail bien fait.' });
  if (!fixed && places.length > 1) {
    const select = el('select'); select.setAttribute('data-no-i18n', ''); const first = new Option(mapSay('Choisir'), ''); first.disabled = true; select.append(first, ...places.map(d => new Option(d.name, d.path))); select.value = root;
    select.onchange = () => { draft.root = select.value; renderMap(); }; field('root', 'Son département', select);
  }
  const tools = (snapshot.tools || []).filter(t => t.supported), standard = tools.find(t => t.id === snapshot.preferredTool), provider = draft.tool || standard?.id;
  const pair = into = el('div', undefined, 'map-pair'); box.append(pair);
  if (window.aios.saveAgentTool) {
    const select = el('select'); select.append(new Option(standard ? `Par défaut (${standard.name})` : 'Par défaut', ''));
    for (const t of tools) { const o = new Option(`${t.name}${t.available ? '' : ' · indisponible'}`, t.id); o.disabled = !t.available; select.append(o); }
    select.value = draft.tool; select.onchange = () => { draft.tool = select.value; draft.model = ''; modelTyping.delete('new-model'); renderMap(); }; field('tool', 'Son IA', select);
  }
  if (window.aios.saveAgentModel && provider) {
    const label = el('div', undefined, 'map-field'); label.append(el('span', 'Son modèle'), ...modelSelect('new-model', provider, draft.model, mapBusy, async next => { draft.model = next; renderMap(); return true; }, () => renderMap())); pair.append(label);
  }
  // Le reste est replié : un nom et un rôle suffisent pour commencer.
  const more = into = el('details', undefined, 'map-more'), summary = el('summary', 'Ses interdits et sa façon de travailler, facultatif'); summary.dataset.key = 'new-more'; more.open = draft.more; more.ontoggle = () => { draft.more = more.open; }; more.append(summary); box.append(more);
  write('limits', 'Ce qu’il ne fait jamais', 1000, { rows: 2, example: 'Citer un client sans mon accord.', hint: 'Il a déjà les interdits du socle commun : ne rien envoyer, ne rien engager sans toi.' });
  write('habits', 'Sa façon de travailler', 1000, { rows: 2, example: 'Il me tutoie, il fait court, il propose deux versions.' });
  ready();
  if (!version) box.append(el('p', snapshot.release?.error || 'La version publiée du gabarit n’est pas confirmée. Actualisez, puis réessayez.', 'warning'));
  box.append(create, el('p', 'AIOS crée son dossier et ouvre sa première session. Ce clic est ton accord pour que l’agent inscrive cette fiche dans sa mémoire. Pour tout le reste, il te demandera.', 'muted'));
  mapNote(key, box); return box;
}
async function createFromDraft(root) {
  if (mapBusy) return;
  const draft = mapDraft, name = draft.name.trim(), folder = draftFolder(name), profile = Object.fromEntries(['name', 'role', 'mission', 'limits', 'habits'].map(k => [k, draft[k].trim()]));
  mapBusy = true; mapMessages.clear(); renderMap();
  let agent = null; const missed = [];
  try {
    const made = mapChecked(await window.aios.createCompanion(root, folder, name === folder ? '' : name));
    await mapReload(); agent = snapshot.agents.find(a => samePath(a.path, made.path));
    if (!agent) throw Error('Le compagnon a été créé, mais la relecture ne le trouve pas.');
    freshCompanions.set(agent.path, { version: made.version, profile }); mapDraft = freshDraft(); modelTyping.delete('new-model');
    // Un réglage refusé n'arrête pas la création : l'agent existe, le choix se refait sur sa fiche.
    try { if (draft.tool) agent.tool = mapChecked(await window.aios.saveAgentTool(agent.path, draft.tool)).tool; } catch (e) { missed.push(`IA pas enregistrée : ${e.message}`); }
    try { if (draft.model && !missed.length) await saveModel([agent], draft.tool || snapshot.preferredTool, draft.model); } catch (e) { missed.push(`Modèle pas enregistré : ${e.message}`); }
    window.aiosMap.openAgent(agent.path);
  } catch (e) { mapMessages.set('newAgent', { error: true, text: e.message }); }
  finally { mapBusy = false; renderMap(); }
  // Une IA refusée : ne pas ouvrir la session avec une autre que celle demandée.
  if (agent && freshCompanions.has(agent.path)) {
    if (!missed.length && !activeTool(agent)) missed.push('Choisissez un CLI disponible dans Réglages.');
    if (missed.length) launchMessages.set(agent.path, { error: true, text: missed.join(' ') }); else await launchSession(agent, 'create');
    renderMap();
  }
}
// Sous la fiche d'un agent tout neuf : sa première session, tant qu'elle n'est pas ouverte, et ce qui s'est passé.
function mapAgentNews(agent) {
  const waiting = freshCompanions.has(agent.path), message = launchMessages.get(agent.path); if (!waiting && !message) return null;
  const box = el('div', undefined, 'map-news');
  if (waiting) { const start = mapButton('new-start', launchingAgent === agent.path ? 'Ouverture du terminal…' : 'Ouvrir sa première session', () => { launchSession(agent, 'create'); renderMap(); }, 'primary'); start.disabled = !!launchingAgent; box.append(start); }
  mapNote('', box, message); return box;
}
// ---------- Les compétences d'un agent (competency-change.mjs) : une phrase, transmise à l'agent, qui l'inscrit lui-même.
// Les brouillons restent ici : une relecture ne les efface pas.
const skillDrafts = new Map(), skillAsks = new Set();
function mapSkill({ agent, name = '' }) {
  const box = el('div', undefined, 'map-control map-new'), key = `skill:${name}|${agent.path}`, skill = (agent.competencies || []).find(s => s.name === name), sure = skillAsks.has(key);
  const running = (window.aiosTerminal?.runningSessions?.() || []).some(s => samePath(s.directory, agent.path)), off = mapBusy || !activeTool(agent);
  if (name) { box.append(el('p', skill?.grade || 'non renseigné', 'map-value')); if (skill?.description) { const p = el('p', skill.description.excerpt); p.setAttribute('data-no-i18n', ''); box.append(p); } }
  const send = (action, text) => mapSave(key, async () => {
    const result = mapChecked(await window.aios.changeCompetency(agent.path, { action, name, text })); skillDrafts.delete(key); skillAsks.delete(key);
    await window.aiosTerminal.open(result.session, { background: !result.pasted });
    return result.pasted ? 'Demande écrite dans son terminal, déjà ouvert : envoie-la avec Entrée.' : 'Demande transmise. La Carte se met à jour dès qu’il l’a inscrite. S’il a une question, il la pose dans son terminal.';
  });
  const input = el('textarea'), label = el('label', undefined, 'map-field'); input.rows = 3; input.maxLength = 1000; input.value = skillDrafts.get(key) || ''; input.disabled = mapBusy; input.dataset.key = 'skill-text';
  input.placeholder = mapSay(name ? 'Elle couvre maintenant aussi les pages du site.' : 'Relancer les devis restés sans réponse.');
  const ok = mapButton('skill-save', name ? 'Modifier' : 'Ajouter la compétence', () => send(name ? 'edit' : 'add', input.value), 'primary'), ready = () => { ok.disabled = off || !input.value.trim(); };
  input.oninput = () => { skillDrafts.set(key, input.value); ready(); }; ready();
  label.append(el('span', name ? 'Que faut-il changer ?' : 'Que doit-il savoir faire ?'), input, el('small', 'Écris-le comme tu le lui dirais.', 'muted')); box.append(label, ...dictationHint());
  const line = el('div', undefined, 'map-line'); line.append(ok);
  const last = (agent.competencies || []).length < 2;
  if (name) { const drop = mapButton('skill-remove', sure ? 'Confirmer le retrait' : 'Retirer', () => { if (sure) { send('remove'); return; } skillAsks.add(key); mapMessages.delete(key); renderMap(); }); drop.disabled = off || last; line.append(drop); }
  box.append(line);
  if (sure) box.append(el('p', 'Il ne l’exercera plus. Son historique reste ; redonnée un jour, elle repartira stagiaire.', 'muted'));
  else if (name && last) box.append(el('p', 'C’est sa seule compétence : pour la retirer, ajoute d’abord la nouvelle.', 'muted'));
  // Juste après l'envoi, le terminal ouvert est celui de cette demande : le résultat suffit.
  if (!mapMessages.has(key)) box.append(el('p', !activeTool(agent) ? 'Choisissez un CLI disponible dans Réglages.' : running ? 'Son terminal est déjà ouvert : la demande y sera écrite, et tu l’enverras avec Entrée.' : name ? 'Ce clic est ton accord : l’agent inscrit le changement dans sa mémoire. Son grade ne change pas.' : 'Ce clic est ton accord : l’agent inscrit la compétence dans sa mémoire.', running ? 'update-hint' : 'muted'));
  mapNote(key, box); return box;
}
// ---------- Les tâches planifiées d'AIOS (agent-tasks.mjs) : une phrase et un horaire.
// Le brouillon reste ici, par agent et par tâche : une relecture ne l'efface pas.
const taskDrafts = new Map(), taskAsks = new Set();
const freshTask = () => ({ text: '', name: '', when: { every: 'day', days: [1], day: 1, times: ['08:00'] } });
const TASK_DAYS = [['lun', 'lundi'], ['mar', 'mardi'], ['mer', 'mercredi'], ['jeu', 'jeudi'], ['ven', 'vendredi'], ['sam', 'samedi'], ['dim', 'dimanche']];
const mapOpenTask = (agent, id) => { window.aiosMap.open([`agent:${agent.path}`, 'rhythm', ...id ? [id] : []]); renderMap(); };
const wholeWhen = when => ({ ...freshTask().when, ...when });
function mapTaskForm(agent, id, initial, task, source = null) {
  const key = `${id}|${agent.path}`; if (!taskDrafts.has(key)) taskDrafts.set(key, initial());
  const draft = taskDrafts.get(key), { when } = draft, box = el('div', undefined, 'map-control map-new map-task'), redraw = () => renderMap();
  const field = (text, control, hint) => { const label = el('label', undefined, 'map-field'); label.append(el('span', text), control); if (hint) label.append(el('small', hint, 'muted')); box.append(label); };
  const input = el('textarea'); input.rows = 3; input.maxLength = 6000; input.value = draft.text; input.disabled = mapBusy; input.dataset.key = 'task-text'; input.placeholder = mapSay('Trie les e-mails arrivés depuis ton dernier passage et prépare les réponses. N’envoie rien.');
  const ready = () => { ok.disabled = mapBusy || !draft.text.trim() || (when.every === 'week' && !when.days.length); };
  input.oninput = () => { draft.text = input.value; ready(); }; field('Que doit-il faire ?', input, 'Écris-le comme tu le lui dirais.');
  const pick = (name, label, on, act, full) => { const b = mapButton(`task-${name}`, label, () => { act(); redraw(); }, 'map-choice'); b.setAttribute('aria-pressed', String(on)); b.disabled = mapBusy; if (full) b.setAttribute('aria-label', mapSay(full)); return b; };
  const group = (label, ...nodes) => { const line = el('div', undefined, 'map-line'); line.setAttribute('role', 'group'); line.setAttribute('aria-label', mapSay(label)); line.append(...nodes); box.append(line); return line; };
  box.append(el('strong', 'Quand ?', 'map-task-title'));
  group('Rythme', ...[['day', 'Chaque jour'], ['week', 'Par semaine'], ['month', 'Par mois']].map(([every, label]) => pick(every, label, when.every === every, () => { when.every = every; })));
  if (when.every === 'week') group('Jours', ...TASK_DAYS.map(([short, full], i) => pick(`day${i + 1}`, short, when.days.includes(i + 1), () => { when.days = when.days.includes(i + 1) ? when.days.filter(d => d !== i + 1) : [...when.days, i + 1].sort(); }, full)));
  if (when.every === 'month') { const select = el('select'); select.setAttribute('data-no-i18n', ''); select.setAttribute('aria-label', mapSay('Jour du mois')); select.dataset.key = 'task-monthday'; select.disabled = mapBusy; for (let d = 1; d <= 31; d++) select.append(new Option(String(d), String(d))); select.value = String(when.day); select.onchange = () => { when.day = Number(select.value); redraw(); }; group('Jour du mois', el('span', 'Le', 'muted'), select, el('span', 'de chaque mois', 'muted')); }
  // Une heure se change sur place ; vidée, elle s'enlève. Plusieurs heures : plusieurs passages par jour.
  const times = when.times.map((t, i) => { const time = el('input'); time.type = 'time'; time.value = t; time.disabled = mapBusy; time.dataset.key = `task-time${i}`; time.setAttribute('aria-label', mapSay('Heure')); time.onchange = () => { const next = when.times.filter((_, k) => k !== i); if (time.value) next.push(time.value); when.times = next.length ? [...new Set(next)].sort() : when.times; redraw(); }; const cell = el('span', undefined, 'map-time'); cell.append(time); if (when.times.length > 1) { const off = mapButton(`task-off${i}`, '✕', () => { when.times = when.times.filter((_, k) => k !== i); redraw(); }); off.setAttribute('aria-label', mapSay('Enlever cette heure')); off.disabled = mapBusy; cell.append(off); } return cell; });
  const add = mapButton('task-addtime', '+ Une heure', () => { const last = Number(when.times[when.times.length - 1].slice(0, 2)); for (let n = 1; n <= 24; n++) { const t = `${String((last + n * (n === 1 ? 4 : 1)) % 24).padStart(2, '0')}:00`; if (!when.times.includes(t)) { when.times = [...when.times, t].sort(); break; } } redraw(); }); add.disabled = mapBusy || when.times.length >= 24;
  group('Heures', ...times, add);
  if (when.every !== 'week' || when.days.length) { const phrase = el('p', window.aiosMap.describeWhen(when), 'map-value is-on map-phrase'); box.append(phrase); }
  const name = el('input'); name.type = 'text'; name.maxLength = 80; name.value = draft.name; name.disabled = mapBusy; name.dataset.key = 'task-name'; name.placeholder = mapSay('Tri des e-mails'); name.oninput = () => { draft.name = name.value; }; field('Son nom, facultatif', name);
  const ok = mapButton('task-save', task ? 'Enregistrer' : source ? 'Copier dans AIOS' : 'Créer la tâche', () => mapSave(key, async () => {
    const from = window.aiosMap.at(), saved = mapChecked(await window.aios.saveTask(agent.path, { ...task && { id: task.id }, ...source && { source: { host: source.host, id: source.id } }, name: draft.name, text: draft.text, when: { every: when.every, days: when.days, day: when.day, times: when.times } }));
    taskDrafts.delete(key); await mapReload(); if (!task) { if (from.startsWith(window.aiosMap.at())) window.aiosMap.open([`agent:${agent.path}`, 'rhythm', `aios:${saved.id}`]); /* sauf si l'on est parti ailleurs pendant la relecture */ mapMessages.set(`task:${saved.id}|${agent.path}`, { error: false, text: source ? 'Copiée. Il reste une étape.' : 'Tâche créée.' }); }
    return 'Enregistré.';
  }), 'primary'); ready(); box.append(ok);
  if (!task) box.append(el('p', 'Elle utilise l’IA, le modèle et les droits de l’agent. Elle part si cet ordinateur est allumé et AIOS ouvert. Un passage manqué est rattrapé une seule fois, au retour.', 'muted'));
  if (!task && mapMessages.get(key)?.error) mapNote(key, box); return box;
}
function mapTakeTask({ agent, source }) {
  const id = `take:${source.host}:${source.id}`, key = `${id}|${agent.path}`, known = taskAsks.has(key);
  if (!taskDrafts.has(key)) {
    if (!known) { taskAsks.add(key); window.aios.readTaskSource(agent.path, { host: source.host, id: source.id }).catch(e => ({ ok: false, error: e.message })).then(r => { taskAsks.delete(key); taskDrafts.set(key, { text: r.text || '', name: source.name, when: wholeWhen(r.when), read: !!r.text, timed: !!r.when }); renderMap(); }); }
    return el('p', 'Lecture de la tâche…', 'muted');
  }
  const draft = taskDrafts.get(key), box = el('div');
  if (!draft.read) box.append(el('p', 'AIOS n’a pas pu lire la consigne de cette tâche : copie-la depuis l’app de ton IA.', 'warning'));
  if (!draft.timed) { const p = el('p', '', 'warning'); p.append(el('span', 'Horaire à choisir. Celui de l’ancienne :'), ' ', el('span', source.schedule)); box.append(p); }
  box.append(mapTaskForm(agent, id, freshTask, null, source)); return box;
}
const TASK_LAST = { running: 'en cours', done: 'terminé', stopped: 'terminal fermé avant la fin', interrupted: 'AIOS fermé avant la fin', failed: 'pas parti' };
function mapTask({ agent, task }) {
  const box = el('div', undefined, 'map-control'), id = `task:${task.id}`, key = `${id}|${agent.path}`, { takeover, last } = task, old = takeover?.name;
  box.append(el('p', window.aiosMap.describeWhen(task.when), 'map-value map-phrase'));
  const act = (name, label, work, done, cls) => { const b = mapButton(`task-${name}`, label, () => mapSave(key, async () => { const r = mapChecked(await work()); if (r.session) await window.aiosTerminal.open(r.session, { background: true }); await mapReload(); return done; }), cls); b.disabled = mapBusy; return b; };
  if (task.enabled && takeover && !takeover.open) {
    const steps = el('ol', undefined, 'map-steps'), step = (text, state) => { const li = el('li'); li.append(el('span', text), el('small', state, state === 'à toi' ? 'warning' : 'muted')); steps.append(li); };
    const cut = { active: `Dans l’app ${takeover.host}, désactive l’ancienne tâche. AIOS ne peut pas le faire à ta place.`, cloud: `L’ancienne tourne dans le cloud, où AIOS ne la voit pas : arrête-la dans l’app ${takeover.host}, puis dis-le ici.`, missing: 'AIOS ne trouve plus l’ancienne tâche. Si tu l’as supprimée, dis-le ici.', unread: 'AIOS n’arrive pas à lire l’état de l’ancienne tâche. Si elle est arrêtée, dis-le ici.' };
    if (old && old !== task.name) { const title = el('p', old, 'map-task-title'); title.setAttribute('data-no-i18n', ''); box.append(title); }
    step('La tâche est copiée dans AIOS.', 'fait'); step(cut[takeover.status] || cut.unread, 'à toi'); step('AIOS prend le relais.', takeover.status === 'active' ? 'automatique' : 'ensuite'); box.append(steps);
    if (takeover.status !== 'active') box.append(act('confirm', 'L’ancienne est arrêtée', () => window.aios.confirmTaskSource(agent.path, task.id), 'AIOS a pris le relais.', 'primary'));
  }
  if (last) {
    const p = el('p', undefined, 'muted'); p.append(el('span', 'Dernier passage :'), ' ', el('span', new Date(last.at).toLocaleString(window.aiosI18n?.locale || 'fr-FR', { dateStyle: 'medium', timeStyle: 'short' })), ', ', el('span', TASK_LAST[last.state] || 'état non lu'));
    if (last.late) p.append(', ', el('span', 'rattrapé')); box.append(p);
  } else box.append(el('p', 'Aucun passage pour le moment.', 'muted'));
  if (task.error || last?.error) box.append(el('p', task.error || last.error, 'warning'));
  if (task.state === 'running') box.append(el('p', 'Le terminal de l’agent est ouvert. S’il a besoin de ton accord, il t’y attend.', 'muted'));
  const line = el('div', undefined, 'map-line');
  line.append(act('toggle', task.enabled ? 'Mettre en pause' : 'Activer', () => window.aios.enableTask(agent.path, task.id, !task.enabled), task.enabled ? 'En pause.' : 'Activée.', task.enabled ? '' : 'primary'));
  if (task.state !== 'waiting') { const run = act('run', 'Lancer maintenant', () => window.aios.runTask(agent.path, task.id), 'Lancée dans le terminal de l’agent.'); run.disabled ||= task.state === 'running'; line.append(run); }
  const sure = taskAsks.has(key), drop = mapButton('task-remove', sure ? 'Confirmer la suppression' : 'Supprimer', () => {
    if (!sure) { taskAsks.add(key); renderMap(); return; }
    taskAsks.delete(key); mapSave(key, async () => { mapChecked(await window.aios.removeTask(agent.path, task.id)); taskDrafts.delete(key); await mapReload(); }); // la fiche disparue, la carte remonte seule à la liste
  }); drop.disabled = mapBusy; line.append(drop); box.append(line); mapNote(key, box);
  const more = el('details', undefined, 'map-more'), summary = el('summary', 'Changer la consigne ou l’horaire'); summary.dataset.key = 'task-more';
  // Le brouillon décide seul si le formulaire est ouvert. Pas d'événement « toggle » : il arrive après coup, et rouvrait
  // le formulaire avec l'ancienne consigne quand l'enregistrement finissait avant lui.
  more.open = taskDrafts.has(key); summary.onclick = e => { e.preventDefault(); if (mapBusy) return; if (!taskDrafts.delete(key)) taskDrafts.set(key, { text: task.text, name: task.name, when: wholeWhen(task.when) }); renderMap(); };
  more.append(summary); if (more.open) more.append(mapTaskForm(agent, id, null, task)); else { const said = el('p', task.text, 'map-said'); said.setAttribute('data-no-i18n', ''); box.append(said); }
  box.append(more); return box;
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
// ---------- Une règle pour tous, et ses exceptions : la même liste pour chaque réglage.
const mapTeamRow = (agent, value, tag, control, ownValue) => {
  const row = el('li'), name = el('strong', agent.name); name.setAttribute('data-no-i18n', '');
  const text = el('span', value, 'muted'); if (ownValue) text.setAttribute('data-no-i18n', '');
  row.append(name, text); if (tag) row.append(el('span', tag, 'map-exception')); if (control) row.append(control); return row;
};
const mapTeamCheck = (key, agent, checked, disabled, change) => {
  const label = el('label', undefined, 'map-check'), input = el('input'); input.type = 'checkbox'; input.checked = checked; input.disabled = disabled; input.dataset.key = key;
  input.setAttribute('aria-label', mapSay(`Suit la règle : ${agent.name}`)); input.onchange = () => change(input.checked); label.append(input); return label;
};
function mapTeamAccord({ agent: pilot, accord: kind }) {
  const t = window.aiosMap.teamAccord(snapshot, pilot, kind), accord = PILOT_ACCORDS[kind], box = el('div', undefined, 'map-control'), off = settingPilot || !window.aios?.setPilotMaintenance;
  const set = (members, status) => setPilot(pilot, members, status, renderMap, kind, pilot.path);
  box.append(el('p', `${accord.count(pilot.name, t.granted.length, t.members.length)}.`));
  // Une exception reste une exception : le bouton ne la reprend que lorsqu'il ne reste qu'elle.
  const rest = t.members.filter(m => !t.granted.includes(m)), next = t.on && t.pending.length ? t.pending : rest, line = el('div', undefined, 'map-line');
  const all = mapButton(`${kind}-all`, t.on && t.pending.length && t.exceptions.length ? 'Pour tous, sauf les exceptions' : t.on && t.exceptions.length ? 'Étendre aux exceptions' : 'Pour toute l’équipe', () => set(next, 'granted'), next === rest && t.on && t.exceptions.length ? '' : 'primary'), none = mapButton(`${kind}-none`, 'Tout reprendre', () => set(t.granted, 'withdrawn'));
  all.disabled = off || !next.length; none.disabled = off || !t.granted.length; line.append(all, none); box.append(line);
  const list = el('ul', undefined, 'map-team');
  for (const m of t.members) {
    const yes = t.granted.includes(m), late = !versionAtLeast(m.version, accord.minor);
    list.append(mapTeamRow(m, yes ? late ? `oui, dès le gabarit 0.${accord.minor}.0` : 'oui' : 'non', t.exceptions.includes(m) ? 'exception' : t.on && !yes ? 'à régler' : '', mapTeamCheck(`${kind}:${m.path}`, m, yes, off, on => set([m], on ? 'granted' : 'withdrawn'))));
  }
  box.append(list);
  const closed = ((snapshot.coordination?.groups || []).find(g => samePath(g.coordinatorPath, pilot.path))?.members || []).filter(m => m.status === 'resolved' && m.targetPath && channelClosed(m));
  if (closed.length) box.append(el('p', `Canal de décision pas ouvert chez ${closed.length} membre${closed.length > 1 ? 's' : ''} : l’accord ne pourra pas s’y appliquer.`, 'warning'), channelButton(pilot, closed, closed.length > 1 ? `Ouvrir le canal pour ces ${closed.length} membres` : 'Ouvrir le canal', pilot.path, renderMap));
  if (!window.aios?.setPilotMaintenance) box.append(el('p', mapDesktopOnly, 'muted'));
  mapNote('', box, pilotMessages.get(pilot.path)); return box;
}
function mapTeamTool({ agents }) {
  const standard = (snapshot.tools || []).find(t => t.id === snapshot.preferredTool), box = mapControl({ kind: 'defaultTool' }) || el('div', undefined, 'map-control'), list = el('ul', undefined, 'map-team');
  for (const a of agents) {
    const tool = (snapshot.tools || []).find(t => t.id === a.tool);
    const b = a.tool ? mapButton(`ai:${a.path}`, 'Suivre l’équipe', () => mapSave('teamTool', async () => { a.tool = mapChecked(await window.aios.saveAgentTool(a.path, '')).tool; return 'Enregistré pour les prochaines ouvertures. Une session déjà ouverte garde son IA.'; }))
      : mapButton(`ai:${a.path}`, 'Faire une exception', () => { window.aiosMap.open([`agent:${a.path}`, 'tool']); renderMap(); });
    b.disabled = mapBusy; list.append(mapTeamRow(a, tool?.name || standard?.name || 'à choisir', a.tool ? 'exception' : '', b));
  }
  box.append(list); mapNote('teamTool', box); return box;
}
// Les agents cochés suivent la règle. Une exception est décochée d'avance : la demande ne lui est pas envoyée.
const mapPicks = new Map();
function mapTeamDelegation({ name, agents, scope }) {
  const t = window.aiosMap.teamDelegations(agents).find(x => x.name === name), box = el('div', undefined, 'map-control'); if (!t) return box;
  const id = `${scope}|${name}`, picks = mapPicks.get(id) || new Map(), sessions = window.aiosTerminal?.runningSessions?.() || [], key = 'teamDelegation';
  const running = a => sessions.some(s => samePath(s.directory, a.path)), exception = r => t.exceptions.includes(r), picked = r => picks.get(r.agent.path) ?? !exception(r);
  const rule = t.rule || t.rows.find(r => r.d.value !== null)?.d || t.rows[0].d, off = mapBusy || changingDelegation || !window.aios?.changeDelegation;
  box.append(el('p', t.rule ? t.rule.threshold && t.rule.state === 'active' ? t.rule.threshold : t.rule.state === 'active' ? 'Active' : t.rule.state === 'retirée' ? 'Retirée' : 'État non reconnu' : 'Chaque agent a sa valeur : il n’y a pas encore de règle commune.', 'map-value'));
  if (t.rule?.threshold && t.rule.state === 'active') box.querySelector('.map-value').setAttribute('data-no-i18n', '');
  const ready = r => picked(r) && !running(r.agent) && !!activeTool(r.agent), send = (change, wanted) => {
    const targets = t.rows.filter(r => ready(r) && wanted(r)); if (!targets.length) { mapMessages.clear(); mapMessages.set(key, { error: false, text: 'Rien à envoyer : les agents cochés y sont déjà.' }); renderMap(); return; }
    const left = t.rows.filter(r => picked(r) && running(r.agent) && wanted(r)).map(r => r.agent.name);
    mapSave(key, async () => {
      const done = []; changingDelegation = true;
      try { for (const { agent } of targets) { const result = mapChecked(await window.aios.changeDelegation(agent.path, { name, ...change })); await window.aiosTerminal.open(result.session); done.push(agent.name); } }
      catch (e) { throw Error(done.length ? `Envoyé à ${done.join(', ')}, puis arrêt. ${e.message}` : e.message); }
      finally { changingDelegation = false; }
      return `Demande envoyée à ${done.join(', ')}. Chacun montre sa ligne avant et après ; actualisez ensuite.${left.length ? ` Pas envoyée, terminal déjà ouvert : ${left.join(', ')}.` : ''}`;
    });
  };
  const count = t.rows.filter(ready).length;
  if (rule.value !== null) {
    const form = el('form', undefined, 'map-line'), input = el('input'); input.type = 'number'; input.min = rule.unit === '%' ? '0' : '1'; input.max = rule.unit === 'dépôts' ? '100' : '1000'; input.step = '1'; input.required = true; input.defaultValue = String(rule.value); input.dataset.key = 'team-value';
    input.setAttribute('aria-label', mapSay(`Nouveau seuil pour ${name}${rule.unit ? ` (${rule.unit})` : ''}`));
    const ok = mapButton('team-threshold', 'Même seuil pour les agents cochés', null, 'primary'); ok.type = 'submit'; ok.onclick = null; ok.disabled = off || !count;
    form.onsubmit = event => { event.preventDefault(); const value = Number(input.value); send({ action: 'threshold', value }, r => r.d.value !== null && r.d.unit === rule.unit && r.d.value !== value); };
    form.append(input, el('span', rule.unit, 'muted'), ok); box.append(form);
  }
  const line = el('div', undefined, 'map-line');
  for (const [action, label, from] of [['activate', 'Activer', 'retirée'], ['retire', 'Retirer', 'active']]) { const b = mapButton(`team-${action}`, label, () => send({ action }, r => r.d.state === from)); b.disabled = off || !t.rows.some(r => ready(r) && r.d.state === from); line.append(b); }
  box.append(line);
  const list = el('ul', undefined, 'map-team');
  for (const r of t.rows) {
    const { agent, d } = r, value = d.state === 'active' ? d.value !== null ? `${d.value}${d.unit ? ` ${d.unit}` : ''}` : 'active' : d.state === 'retirée' ? 'retirée' : 'état non reconnu';
    list.append(mapTeamRow(agent, running(agent) ? `${value} · terminal ouvert` : value, exception(r) ? 'exception' : '', mapTeamCheck(`pick:${agent.path}`, agent, picked(r), mapBusy, on => { picks.set(agent.path, on); mapPicks.set(id, picks); renderMap(); })));
  }
  box.append(list, el('p', window.aios?.changeDelegation ? 'AIOS n’écrit rien : un terminal s’ouvre pour chaque agent coché à changer, et l’agent modifie sa ligne. Un agent dont le terminal est déjà ouvert est laissé de côté.' : mapDesktopOnly, 'muted'));
  mapNote(key, box); return box;
}
function mapControl(c) {
  const { agent } = c;
  switch (c.kind) {
    case 'delegation': return mapDelegation(c);
    case 'update': return mapUpdate(c);
    case 'roots': return mapRoots();
    case 'teamAccord': return mapTeamAccord(c);
    case 'teamTool': return mapTeamTool(c);
    case 'teamDelegation': return mapTeamDelegation(c);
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
    case 'newAgent': return mapNewAgent(c);
    case 'skill': return mapSkill(c);
    case 'newSkill': return mapSkill(c);
    case 'newTask': return mapTaskForm(agent, 'task:new', freshTask, null);
    case 'takeTask': return mapTakeTask(c);
    case 'task': return mapTask(c);
    case 'taskSource': return mapButton('task-take', c.taken ? 'Voir la tâche d’AIOS' : 'Reprendre dans AIOS', () => mapOpenTask(agent, c.taken ? `aios:${c.taken}` : c.source));
    case 'agentModel': return mapAgentModel(c);
    case 'teamModel': return mapTeamModel(c);
    case 'defaultTool': return window.aios?.saveTool ? mapToolSelect('defaultTool', snapshot.preferredTool ? '' : 'Choisir un outil disponible', snapshot.preferredTool, async next => { if (next) snapshot.preferredTool = mapChecked(await window.aios.saveTool(next)).preferredTool; return 'Outil enregistré pour les prochaines ouvertures et mises à jour.'; }) : null;
    case 'theme': return mapChoice('theme', [['light', '☀ Clair'], ['dark', '☾ Sombre']], window.aiosTheme.current(), value => window.aiosTheme.set(value));
    case 'language': return mapChoice('language', [['fr', 'Français'], ['en', 'English']], window.aiosI18n?.lang || 'fr', value => window.aiosI18n.set(value));
    case 'doctor': return mapButton('doctor', 'Ouvrir le Docteur', () => go('health'));
    case 'openAgent': return mapButton('open-agent', 'Voir cet agent sur la carte', () => { window.aiosMap.openAgent(agent.path); renderMap(); });
    default: return null;
  }
}
