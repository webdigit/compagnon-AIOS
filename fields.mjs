// Les champs qu'AIOS lit chez un agent, à forme fixe (gabarit compagnon 0.54.0, FORMAT.md contrat 8).
// Deux formes, et deux seulement :
// - des lignes « Clé : valeur », la clé en début de ligne, plusieurs clés sur une ligne séparées
//   par « · » : la version (VERSION.md) et les grades (« Grades actuels » de capabilities.md) ;
// - des tableaux dont les premières colonnes portent des intitulés figés, contrôlés par le Docteur.
// Une instance plus ancienne garde ses tableaux : AIOS les lit encore, en repli.

const plain = s => String(s ?? '').replace(/[*`]/g, '').trim();

export const GRADE_KEYS = ['Compétence', 'Grade', 'Depuis le', 'Accordé par'];
export const GRADES = ['stagiaire', 'junior', 'medior', 'médior', 'senior', 'expert', 'non évaluée'];
export const VERSION_KEYS = ['Gabarit', 'Version courante', 'Dépôt de référence', 'Copie locale', 'Instance', 'Posée le', 'Alignée sur', 'Écran'];

// Intitulés figés des tableaux que le code lit par nom : les premières colonnes, dans cet ordre.
export const FROZEN_TABLES = [
  { file: 'operational-state.md', section: /Points chauds/i, label: 'Points chauds', columns: ['#', 'Sujet', 'Attente', 'Type', 'Depuis', 'Recommandation'] },
  { file: 'report.md', section: /En attente d.une décision/i, label: 'En attente d’une décision', columns: ['#', 'Sujet', 'Ce qui manque pour trancher', 'Recommandation'] },
  { file: 'capabilities.md', section: /Registre/i, label: 'Registre', columns: ['Date', 'Capacité', 'Décision', 'Par', 'Rappels'] },
  { file: 'capabilities.md', section: /^Délégations/i, label: 'Délégations', columns: ['Délégation', 'Seuil', "Ce que l'agent fait seul", 'État', 'Où en est'] },
  { file: 'equipe.md', section: /^Les membres$/i, label: 'Les membres', columns: ['Membre', 'Projet', 'Rapport', 'Tâche programmée', 'Passage attendu', 'Relançable', 'Décisions', 'Consignes', "Ce qu'il m'adresse", 'Depuis le'] },
  { file: 'paire.md', section: /^Mes paires$/i, label: 'Mes paires', columns: ['Collègue', 'Son projet', "Ce qu'il m'adresse", 'Mon rôle', 'Chantier', 'Relais', 'Depuis le'] }
];

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Une ligne « Clé : valeur · Clé : valeur ». La première clé est en début de ligne ; les suivantes
// ne sont reconnues que juste après « · » et seulement si elles sont connues, pour qu'un « · » ou
// un « : » dans une valeur reste du texte.
export function keyLine(line, keys) {
  const first = new RegExp(`^\\s*(${keys.map(escape).join('|')})\\s*:\\s*`).exec(line);
  if (!first) return null;
  const rest = line.slice(first[0].length);
  const next = new RegExp(`\\s+·\\s+(${keys.map(escape).join('|')})\\s*:\\s*`, 'g');
  const values = {}; let key = first[1], start = 0, m;
  while ((m = next.exec(rest))) { values[key] = rest.slice(start, m.index).trim(); key = m[1]; start = m.index + m[0].length; }
  values[key] = rest.slice(start).trim();
  return values;
}

// Sections hors blocs de code, avec le numéro de chaque ligne (à partir de 1).
function sectionLines(text = '') {
  let section = '', fence = false; const out = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (/^\s*(?:```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^#{1,6} /.test(line)) { section = plain(line.replace(/^#+ /, '')); continue; }
    out.push({ section, line: index + 1, text: line });
  }
  return out;
}

// « Version courante : 0.54.0 », en début de ligne. null si la ligne n'y est pas.
export function versionLine(text = '') {
  for (const { text: line } of sectionLines(text)) {
    const values = keyLine(line, ['Version courante']);
    if (values) return values['Version courante'];
  }
  return null;
}

// modele.md (gabarit 0.57.0) : une ligne par IA, et la trace d'un retour en automatique.
export const MODEL_KEYS = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' };
export const RESET_KEYS = ['Remis en automatique', 'Modèle', 'Le'];
// Un nom de modèle finit sur une ligne de commande : forme stricte, jamais une option (premier caractère).
export const validModel = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:@/[\]-]{0,79}$/.test(value) && value.toLowerCase() !== 'automatique';
export function modelLines(text = '') {
  const values = [], resets = [];
  for (const { line, text: raw } of sectionLines(text)) {
    const reset = keyLine(raw, RESET_KEYS);
    if (reset) { if (Object.hasOwn(reset, RESET_KEYS[0])) resets.push({ line, text: raw, values: reset }); continue; }
    const found = keyLine(raw, Object.values(MODEL_KEYS));
    if (found) values.push({ line, text: raw, key: Object.keys(found)[0], value: Object.values(found)[0] });
  }
  return { values, resets };
}

// Les fiches de « Grades actuels » : une ligne par compétence, au format des tableaux lus (values, line).
export function gradeLines(text = '') {
  return sectionLines(text).filter(l => /Grades actuels/i.test(l.section)).flatMap(l => {
    const found = keyLine(l.text, GRADE_KEYS);
    if (!found) return [];
    const values = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, plain(v)]));
    return [{ section: l.section, line: l.line, cells: GRADE_KEYS.map(k => values[k] || ''), values }];
  });
}

const placeholder = v => /^<[^>]*>$/.test(plain(v)) || /^_?ex\./i.test(plain(v));
// Le premier mot d'une valeur, comme AIOS et l'écran la lisent : ce qui suit (virgule, date, parenthèse) est libre.
export const firstWord = v => plain(v).toLowerCase().match(/^non évaluée(?![\p{L}])|^[\p{L}-]+/u)?.[0] || '';
const date = v => /^\d{2}\/\d{2}\/\d{4}$/.test(plain(v));

// Ce que le Docteur contrôle à partir de la 0.54.0. Chaque constat : { file, line, detail, evidence }.
export function formFindings(records, parseTables) {
  const out = [];
  const text = file => records[file]?.text;
  const push = (file, line, detail, evidence = '') => out.push({ file, line: line || 1, detail, evidence });
  const raw = (file, line) => (text(file) || '').split(/\r?\n/)[line - 1] || '';

  const version = text('VERSION.md');
  if (version !== undefined) {
    const lines = sectionLines(version).filter(l => keyLine(l.text, ['Version courante']));
    if (!lines.length) push('VERSION.md', 1, 'Aucune ligne « Version courante : x.y.z » en début de ligne. Depuis la 0.54.0, l’en-tête de VERSION.md est en lignes « Clé : valeur », plus en tableau.');
    else if (lines.length > 1) push('VERSION.md', lines[1].line, `« Version courante » apparaît ${lines.length} fois. Une seule ligne fait foi.`, lines[1].text);
    else if (!/^v?\d+\.\d+\.\d+$/.test(plain(keyLine(lines[0].text, ['Version courante'])['Version courante'])) || /[*`]/.test(lines[0].text) || /^\s/.test(lines[0].text)) push('VERSION.md', lines[0].line, 'La ligne doit être exactement « Version courante : x.y.z », sans gras, sans accent grave, sans retrait.', lines[0].text);
  }

  const capabilities = text('capabilities.md');
  if (capabilities !== undefined) {
    const section = sectionLines(capabilities).filter(l => /Grades actuels/i.test(l.section));
    if (!/^#{1,6} .*Grades actuels/im.test(capabilities)) push('capabilities.md', 1, 'Section « Grades actuels » introuvable.');
    let note = false; // une note (citation, commentaire, italique) court jusqu'à la ligne vide
    for (const [i, l] of section.entries()) {
      const t = l.text.trim();
      if (!t) { note = false; continue; }
      if (t.startsWith('>') || t.startsWith('<!--') || t.startsWith('_')) { note = true; continue; }
      if (note) continue;
      if (t.startsWith('|')) { if (!section[i - 1]?.text.trim().startsWith('|')) push('capabilities.md', l.line, 'Ligne de tableau dans « Grades actuels ». Depuis la 0.54.0, un grade s’écrit sur une ligne « Compétence : … · Grade : … · Depuis le : … · Accordé par : … ».', l.text); continue; }
      const values = keyLine(l.text, GRADE_KEYS);
      if (!values) { if (/\b(?:stagiaire|junior|m[eé]dior|senior|expert)\b/i.test(t)) push('capabilities.md', l.line, 'Grade écrit hors de la forme fixe « Compétence : … · Grade : … · Depuis le : … · Accordé par : … ».', l.text); continue; }
      if (Object.values(values).some(placeholder)) continue;
      const missing = GRADE_KEYS.filter(k => !Object.hasOwn(values, k));
      const grade = firstWord(values.Grade);
      if (missing.length) push('capabilities.md', l.line, `Clé absente ou mal écrite : ${missing.join(', ')}.`, l.text);
      else if (!GRADES.includes(grade)) push('capabilities.md', l.line, `Grade « ${values.Grade} » hors du vocabulaire : ${GRADES.filter(g => g !== 'médior').join(', ')}.`, l.text);
      else if (!date(values['Depuis le'])) push('capabilities.md', l.line, `« Depuis le » doit être une date jj/mm/aaaa (lu : « ${values['Depuis le']} »).`, l.text);
    }
  }

  const modele = text('modele.md');
  if (modele !== undefined) {
    const { values } = modelLines(modele);
    for (const key of Object.values(MODEL_KEYS)) {
      const mine = values.filter(v => v.key === key);
      if (mine.length > 1) push('modele.md', mine[1].line, `« ${key} » apparaît ${mine.length} fois. Une seule ligne par IA : en attendant, AIOS reste en automatique.`, mine[1].text);
      else if (mine.length && mine[0].value.toLowerCase() !== 'automatique' && !validModel(mine[0].value)) push('modele.md', mine[0].line, `« ${key} » doit valoir « automatique » ou un nom de modèle sans espace : en attendant, AIOS reste en automatique.`, mine[0].text);
    }
  }

  for (const spec of FROZEN_TABLES) {
    const source = text(spec.file); if (source === undefined) continue;
    const lines = source.split(/\r?\n/); let section = '', fence = false;
    for (const [index, line] of lines.entries()) {
      if (/^\s*(?:```|~~~)/.test(line)) { fence = !fence; continue; }
      if (fence) continue;
      if (/^#{1,6} /.test(line)) { section = plain(line.replace(/^#+ /, '')); continue; }
      if (!spec.section.test(section) || !line.trim().startsWith('|') || lines[index - 1]?.trim().startsWith('|')) continue;
      const header = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(plain);
      const wrong = spec.columns.findIndex((c, i) => header[i] !== c);
      if (wrong >= 0) push(spec.file, index + 1, `En-tête figé de « ${spec.label} » : la colonne ${wrong + 1} doit s’appeler « ${spec.columns[wrong]} »${header[wrong] ? ` (lu : « ${header[wrong]} »)` : ' (absente)'}. Les premières colonnes sont, dans l’ordre : ${spec.columns.join(' | ')}.`, line);
    }
  }

  const rows = (file, section) => text(file) === undefined ? [] : parseTables(text(file)).filter(r => section.test(r.section) && !r.cells.some(placeholder));
  for (const row of rows('operational-state.md', /Points chauds/i)) {
    if (!row.values.Sujet || !Object.hasOwn(row.values, 'Type')) continue;
    if (!['décision', 'attente'].includes(row.values.Type)) push('operational-state.md', row.line, `Type « ${row.values.Type} » : seuls « décision » et « attente » sont lus.`, raw('operational-state.md', row.line));
  }
  for (const row of rows('capabilities.md', /Registre/i)) {
    const decision = row.values['Décision'] ?? ''; if (!Object.hasOwn(row.values, 'Décision')) continue;
    if (/^en attente\b/i.test(decision) && decision !== 'en attente') push('capabilities.md', row.line, `Une demande en attente s’écrit exactement « en attente » dans « Décision » (lu : « ${decision} »). Les précisions vont dans « Rappels » ou au journal.`, raw('capabilities.md', row.line));
    else if (!/^en attente\b/i.test(decision) && /\ben attente\b/i.test(decision) && !plain(row.values.Par)) push('capabilities.md', row.line, `« en attente » est écrit au milieu de la cellule « Décision » (lu : « ${decision} ») : AIOS ne la compte pas comme une demande. Écrire exactement « en attente », ou la décision prise et son auteur dans « Par ».`, raw('capabilities.md', row.line));
  }
  for (const row of rows('equipe.md', /^Les membres$/i)) for (const key of ['Relançable', 'Décisions', 'Consignes']) {
    if (!row.values.Membre || !Object.hasOwn(row.values, key)) continue;
    if (!['oui', 'non'].includes(plain(row.values[key]).toLowerCase())) push('equipe.md', row.line, `« ${key} » de ${row.values.Membre} vaut « ${row.values[key]} » : seuls « oui » et « non » sont lus.`, raw('equipe.md', row.line));
  }
  for (const row of rows('paire.md', /^Mes paires$/i)) {
    if (!row.values['Collègue'] || !Object.hasOwn(row.values, 'Mon rôle')) continue;
    if (!['pilote', 'exécutant'].includes(row.values['Mon rôle'])) push('paire.md', row.line, `« Mon rôle » vaut « ${row.values['Mon rôle']} » : seuls « pilote » et « exécutant » sont lus.`, raw('paire.md', row.line));
  }

  const mistakes = text('mistakes.md');
  if (mistakes !== undefined) for (const match of mistakes.matchAll(/^## (M\d+\s*[:：].*)(?:\r?\n)([\s\S]*?)(?=^## |$(?![\s\S]))/gm)) {
    if (/exemple fictif/i.test(match[1])) continue;
    const line = mistakes.slice(0, match.index).split('\n').length;
    const statuses = [...match[2].matchAll(/^Statut\s*:\s*(.*)$/gim)].map(m => m[1]);
    const id = match[1].match(/^M\d+/)[0];
    if (statuses.length !== 1) push('mistakes.md', line, `${id} porte ${statuses.length} ligne${statuses.length > 1 ? 's' : ''} « Statut : » en début de ligne ; il en faut une, et une seule.`, `## ${match[1]}`);
    else if (!['ouverte', 'corrigée', 'résolue'].includes(firstWord(statuses[0]))) push('mistakes.md', line, `Statut de ${id} : « ${statuses[0].trim()} ». Le premier mot doit être « ouverte », « corrigée » ou « résolue ».`, `## ${match[1]}`);
  }
  return out;
}
