import { parseQuips } from './quips.mjs';
import { memoryActivity } from './activity.mjs';
import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { competencyDescription } from './competency-descriptions.mjs';
import { decisionFields, fingerprint } from './decision-format.mjs';
import { findReceipt, readReceipts, recordedReceipts } from './decision-receipts.mjs';
import { isRealDirectory } from './directory-entries.mjs';
import { checkPilotAgreements } from './agreement-journal.mjs';
import { buildHealthReport } from './health.mjs';
import { attachMissionExchanges } from './missions-exchange.mjs';
import { parseDelegations, delegationProgress } from './delegations.mjs';
import { readModels, parseModels, MODEL_FILE } from './agent-model.mjs';
import { parseChoices, CHOICES_FILE } from './everyday-choices.mjs';
import { versionLine, gradeLines } from './fields.mjs';
import { readPilotReceipts, pilotState } from './pilot-maintenance.mjs';

export const files = ['operational-state.md', 'capabilities.md', 'mistakes.md', 'learned-rules.md', 'VERSION.md', 'objectives.md', 'equipe.md', 'principles.md', 'paire.md', 'report.md', 'repliques.md', 'procedures.md', 'choix-courants.md'];
const clean = s => s.replace(/[*`]/g, '').trim();

// Parse tables only outside fenced examples. Retain original cells for inspection.
export function tables(text) {
  let section = '', header = null, fence = false;
  const result = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (/^\s*```/.test(line)) { fence = !fence; header = null; continue; }
    if (fence) continue;
    if (/^#{1,6} /.test(line)) { section = clean(line.replace(/^#+ /, '')); header = null; }
    if (!line.trim().startsWith('|')) { header = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(clean);
    if (cells.every(c => /^:?-+:?$/.test(c))) continue;
    if (!header) { header = cells; continue; }
    result.push({ section, line: index + 1, cells, values: Object.fromEntries(header.map((h, i) => [h, cells[i] || ''])) });
  }
  return result;
}

// Depuis la 0.54.0 : « Version courante : x.y.z » en début de ligne. Avant : la ligne d'un tableau, lue en repli.
export function parseVersion(text = '') {
  const row = tables(text).find(r => r.cells[0]?.toLowerCase() === 'version courante');
  const value = clean(versionLine(text) ?? row?.cells[1] ?? '');
  return value.match(/^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?=\s|$)/)?.[1] || null;
}

export function parse(memory) {
  const items = [];
  const stateRows = tables(memory['operational-state.md'] || '');
  for (const row of stateRows) {
    if (!/Points chauds/i.test(row.section)) continue;
    if (!row.values.Sujet || /<.*>/.test(row.values.Sujet)) continue;
    const type = row.values.Type;
    // The optional Recommandation column is resolved by name by decisionFields, as in report.md.
    const decision = type === 'décision' ? decisionFields(memory['operational-state.md'], 'operational-state.md', row, stateRows) : {};
    items.push({ kind: type === 'attente' ? 'Attente' : type === 'décision' ? 'Décision' : 'Point à examiner', title: row.values.Sujet, detail: row.values.Attente || row.cells.join(' · '), date: row.values.Depuis || '', file: 'operational-state.md', line: row.line, ...decision });
  }
  const reportRows = tables(memory['report.md'] || '');
  for (const row of reportRows) {
    if (!/En attente d.une décision/i.test(row.section) || !row.values.Sujet || /<.*>/.test(row.values.Sujet) || row.cells.some(c => /^<.*>$/.test(c) || /^_?ex\./i.test(c))) continue;
    items.push({ kind: 'Décision', title: row.values.Sujet, detail: row.values['Ce qui manque pour trancher'] || '', date: '', file: 'report.md', line: row.line, ...decisionFields(memory['report.md'], 'report.md', row, reportRows) });
  }
  const capabilityRows = tables(memory['capabilities.md'] || '');
  for (const row of capabilityRows) {
    if (!/Registre/i.test(row.section) || !/^en attente\b/i.test(row.values['Décision'] || '')) continue;
    if (row.cells.some(c => /^<.*>$/.test(c) || /^_?ex\./i.test(c))) continue;
    const title = row.values['Capacité'] || row.cells.join(' · ');
    const kind = /constat|pas une demande|sans issue/i.test(title) ? 'Point à examiner' : 'Autorisation / évaluation';
    items.push({ kind, title, detail: row.cells.join(' · '), date: row.values.Date || '', file: 'capabilities.md', line: row.line, ...(kind === 'Autorisation / évaluation' ? decisionFields(memory['capabilities.md'], 'capabilities.md', row, capabilityRows) : {}) });
  }
  const mistakes = memory['mistakes.md'] || '';
  const mistakeBlocks = [...mistakes.matchAll(/^## (M\d+\s*[:：].*)(?:\r?\n)([\s\S]*?)(?=^## |$(?![\s\S]))/gm)];
  const mistakeRows = mistakeBlocks.map(match => ({ section: 'Erreurs', line: mistakes.slice(0, match.index).split('\n').length, values: { '#': match[1].match(/^M\d+/)[0] } }));
  for (const [index, match] of mistakeBlocks.entries()) {
    if (/exemple fictif/i.test(match[1])) continue;
    const status = match[2].match(/^Statut\s*:\s*[*`]*(ouverte|corrigée|résolue)\b/im)?.[1];
    if (status !== 'ouverte' && status !== 'corrigée') continue;
    let fence = false; const recommendations = [];
    for (const line of match[2].split(/\r?\n/)) {
      if (/^\s*(?:```|~~~)/.test(line)) { fence = !fence; continue; }
      if (fence) continue;
      const field = line.match(/^\s*(?:\*\*)?Recommandation(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.*)$/i);
      if (field) recommendations.push(clean(field[1]));
    }
    const row = mistakeRows[index]; row.values.Recommandation = recommendations.length === 1 ? recommendations[0] : '';
    const decision = recommendations.length ? decisionFields(mistakes, 'mistakes.md', row, mistakeRows) : {};
    if (recommendations.length > 1) decision.acceptanceReason = 'Plusieurs recommandations dans cette erreur : acceptation ambiguë.';
    if (decision.decisionKey) decision.decisionKey = fingerprint(JSON.stringify([decision.decisionKey, match[0]]));
    items.push({ kind: status === 'ouverte' ? 'Erreur ouverte' : 'Prévention à prouver', title: clean(match[1]), detail: status === 'ouverte' ? 'Incident déclaré ouvert. Consulter le contexte avant intervention.' : 'Incident corrigé ; la prévention reste à prouver sur un cas comparable.', date: '', file: 'mistakes.md', line: row.line, sourceId: row.values['#'], ...decision });
  }
  // Depuis la 0.54.0, une ligne « Compétence : … · Grade : … » par compétence ; le tableau d'avant est lu en repli.
  const gradeFiches = gradeLines(memory['capabilities.md'] || '');
  const gradeRows = gradeFiches.length ? gradeFiches : tables(memory['capabilities.md'] || '').filter(r => /Grades actuels/i.test(r.section));
  const grades = gradeRows.map(r => r.values);
  const competencies = gradeRows.flatMap(({ values: row, line }) => {
    const name = row['Compétence'];
    if (!name || /<.*>/.test(name)) return [];
    const match = clean(row.Grade || '').toLowerCase().match(/^(stagiaire|junior|m[eé]dior|senior|expert|non évaluée)\b/);
    return [{ name, grade: match ? match[1].replace('médior', 'medior') : null, since: row['Depuis le'] || '', decidedBy: row['Accordé par'] || '', description: competencyDescription(memory, name, row, line) }];
  });
  const members = tables(memory['equipe.md'] || '').filter(row => /^Les membres$/i.test(row.section) && row.values.Membre && !/<.*>/.test(row.values.Membre)).map(row => ({ name: row.values.Membre, project: row.values.Projet || '', report: row.values.Rapport || '', decisions: (row.values['Décisions'] || '').replace(/[*`]/g, '').trim().toLowerCase(), address: (row.values["Ce qu'il m'adresse"] || '').replace(/[`]/g, '').trim(), line: row.line }));
  const pairs = tables(memory['paire.md'] || '').filter(row => /^Mes paires$/i.test(row.section) && row.values['Collègue'] && !/<.*>/.test(row.values['Collègue'])).map(row => ({ name: row.values['Collègue'], project: row.values['Son projet'] || '', role: row.values['Mon rôle']?.toLowerCase() || '', worksite: row.values.Chantier || '', line: row.line }));
  const delegations = parseDelegations(memory['capabilities.md'] || '');
  return { items, grades, competencies, delegations, pairs, version: parseVersion(memory['VERSION.md']), team: Object.hasOwn(memory, 'equipe.md') ? { members } : null };
}

const normalized = value => value.normalize('NFKC').replace(/\\/g, '/').replace(/\s+/gu, ' ').trim().toLowerCase();
const system = p => /^(?:[a-z]:|\/)\//.test(p) ? 'windows' : p.startsWith('/') ? 'posix' : '';
const FOREIGN = { windows: /(?:^|[\s,;:(])([a-z]:\/)/, posix: /(?:^|[\s,;:(])(\/[^/\s])/ };
// Un chemin écrit sur un autre système (Windows lu sur un Mac, ou l'inverse) ne se retrouve jamais tel quel : le même
// Drive y a une autre racine. Seul le dossier final compte alors, puis ses parents pour départager des homonymes.
function matchForeignPath(agents, project) {
  const found = [];
  for (const agent of agents) {
    const here = system(normalized(agent.path)), start = here && FOREIGN[here === 'windows' ? 'posix' : 'windows'].exec(project);
    if (!start) continue;
    const text = project.slice(start.index + start[0].length - start[1].length), own = normalized(agent.path).split('/').filter(Boolean), name = own.at(-1);
    for (let at = text.indexOf(`/${name}`); name && at >= 0; at = text.indexOf(`/${name}`, at + 1)) {
      // Le nom doit clore le chemin : « Projet » ne vaut ni « Projet X », ni « Projet/Autre », ni « Projet (client)/Autre ».
      const end = at + 1 + name.length, rest = text.slice(end);
      if (!/^\/?\s*(?:$|[,;(])/.test(rest) || /^\s*\([^)]*\)\//.test(rest)) continue;
      const parts = text.slice(0, end).split('/').filter(Boolean);
      let common = 0; while (common < Math.min(parts.length, own.length) && parts.at(-1 - common) === own.at(-1 - common)) common++;
      found.push({ agent, length: name.length, common }); break;
    }
  }
  const longest = Math.max(...found.map(f => f.length)), named = found.filter(f => f.length === longest), common = Math.max(...named.map(f => f.common));
  return named.filter(f => f.common === common).map(f => f.agent);
}
function matchProject(agents, projectText) {
  const project = normalized(projectText);
  let matches = agents.filter(a => {
    const p = normalized(a.path), start = project.indexOf(p);
    return start >= 0 && (start + p.length === project.length || /[\s,()]/.test(project[start + p.length]));
  });
  let matchedBy = 'path';
  if (!matches.length) { matches = matchForeignPath(agents, project); matchedBy = 'foreign-path'; }
  if (!matches.length) { matches = agents.filter(a => normalized(a.name) === normalized(projectText.split(',')[0])); matchedBy = 'project-name'; }
  return { target: matches.length === 1 ? matches[0] : null, ambiguous: matches.length > 1, matchedBy };
}
export function missionsGraph(agents) {
  const edges = new Map(), unresolved = [];
  for (const owner of agents) for (const pair of owner.pairs || []) {
    const { target, ambiguous } = matchProject(agents, pair.project);
    if (!target || !['pilote', 'exécutant'].includes(pair.role)) {
      unresolved.push({ ownerPath: owner.path, ...pair, reason: !['pilote', 'exécutant'].includes(pair.role) ? 'Rôle non reconnu' : ambiguous ? 'Association ambiguë' : 'Dossier non identifié' }); continue;
    }
    const pilot = pair.role === 'pilote' ? owner : target, executor = pair.role === 'pilote' ? target : owner;
    const key = JSON.stringify([pilot.path, executor.path]);
    const edge = edges.get(key) || { pilot, executor, name: pair.role === 'pilote' ? pair.name : owner.name, evidence: [] };
    if (pair.role === 'pilote') edge.name = pair.name;
    edge.evidence.push({ ownerPath: owner.path, role: pair.role, line: pair.line }); edges.set(key, edge);
  }
  const groups = new Map(), involved = new Set();
  for (const edge of edges.values()) {
    const { pilot, executor, evidence } = edge;
    let status = evidence.some(e => e.ownerPath === pilot.path && e.role === 'pilote') && evidence.some(e => e.ownerPath === executor.path && e.role === 'exécutant') ? 'confirmed' : 'one-sided';
    if (pilot.path === executor.path) status = 'self';
    else if (edges.has(JSON.stringify([executor.path, pilot.path]))) status = 'conflict';
    const group = groups.get(pilot.path) || { coordinatorPath: pilot.path, members: [], sourcePaths: [] };
    group.members.push({ name: edge.name, project: executor.name, targetPath: executor.path, status, evidence });
    group.sourcePaths = [...new Set([...group.sourcePaths, ...evidence.map(e => e.ownerPath)])];
    groups.set(pilot.path, group); involved.add(pilot.path); involved.add(executor.path);
  }
  return { groups: [...groups.values()], unresolved, unlinked: agents.filter(a => !involved.has(a.path)).map(a => a.path) };
}
export function coordinationGraph(agents) {
  const groups = agents.filter(a => a.team).map(coordinator => ({
    coordinatorPath: coordinator.path,
    members: coordinator.team.members.map(member => {
      const { target, ambiguous, matchedBy } = matchProject(agents, member.project);
      return { ...member, targetPath: target?.path || null, matchedBy: target ? matchedBy : null, status: ambiguous ? 'ambiguous' : !target ? 'unresolved' : target.path === coordinator.path ? 'self' : target.team ? 'coordinator-member' : 'resolved' };
    })
  }));
  const involved = new Set(groups.flatMap(g => [g.coordinatorPath, ...g.members.map(m => m.targetPath).filter(Boolean)]));
  return { groups, unlinked: agents.filter(a => !involved.has(a.path)).map(a => a.path) };
}

// Dossiers jamais parcourus : sauvegardes de migration (_archive), écran, gabarit, outils.
export const IGNORED_DIRS = new Set(['.git', 'node_modules', '_archive', 'template', '.local', '.venv', 'venv', '_ecran']);

export async function discover(roots, { journal } = {}) {
  const agents = [], warnings = [];
  const ignored = IGNORED_DIRS;
  async function visit(dir, depth) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (e) { warnings.push(`${dir} : ${e.code}`); return; }
    const memoryEntry = entries.find(e => e.name === 'ai-memory');
    const memory = memoryEntry && await isRealDirectory(dir, memoryEntry);
    if (memory) {
      const texts = {}, metadata = {}, issues = [];
      for (const file of files) {
        try {
          const location = path.join(dir, 'ai-memory', file);
          const info = await lstat(location);
          if (info.isSymbolicLink() || !info.isFile()) throw new Error('lien ou fichier non régulier, non lu');
          if (info.size > 2_000_000) throw new Error('fichier supérieur à 2 Mo');
          texts[file] = await readFile(location, 'utf8');
          metadata[file] = { modified: info.mtime.toISOString() };
        } catch (e) { if (!(['equipe.md', 'principles.md', 'paire.md', 'report.md', 'repliques.md', 'procedures.md', CHOICES_FILE].includes(file) && e.code === 'ENOENT')) issues.push(`${file} : ${e.code === 'ENOENT' ? 'absent' : e.code || e.message}`); }
      }
      const parsed = parse(texts);
      try {
        const receipts = await readReceipts(dir), recorded = await recordedReceipts(dir, receipts, journal);
        for (const item of parsed.items) if (item.decisionKey) {
          item.acceptance = findReceipt(recorded, item);
          if (!item.acceptance && findReceipt(receipts, item)) item.unrecordedAcceptance = true;
        }
      } catch (e) {
        issues.push(`Accords AIOS : ${e.message}`);
        for (const item of parsed.items) if (item.decisionKey) item.acceptanceReason = 'Lecture des accords impossible : vérifier les diagnostics.';
      }
      parsed.delegationProgress = await delegationProgress(dir);
      try { const { receipts, issues: bad } = await readPilotReceipts(dir); parsed.pilotMaintenance = pilotState(receipts, dir, 'maintenance'); parsed.pilotUpdate = pilotState(receipts, dir, 'update'); parsed.pilotPractices = pilotState(receipts, dir, 'practices'); issues.push(...bad); }
      catch (e) { issues.push(`Reçus de maintenance : ${e.message}`); }
      parsed.activityAt = await memoryActivity(dir, Object.values(metadata).map(m => m.modified));
      // Pas dans « files » : écrit par AIOS au clic, il ferait passer l'agent pour actif sur le Plateau.
      try { const { text, models } = await readModels(dir); parsed.models = models; if (text) texts[MODEL_FILE] = text; }
      catch (e) { parsed.models = parseModels(''); issues.push(`${MODEL_FILE} : ${e.code || e.message}`); }
      parsed.quips = parseQuips(texts['repliques.md']);
      parsed.choices = parseChoices(texts[CHOICES_FILE]);
      agents.push({ name: path.basename(dir), path: dir, texts, metadata, issues, ...parsed });
    }
    if (depth >= 5) return;
    for (const entry of entries) if (!ignored.has(entry.name) && entry.name !== 'ai-memory' && await isRealDirectory(dir, entry)) await visit(path.join(dir, entry.name), depth + 1);
  }
  for (const root of [...new Set(roots.map(r => path.resolve(r)))]) await visit(root, 0);
  const unique = [...new Map(agents.map(a => [a.path.toLowerCase(), a])).values()];
  const missions = missionsGraph(unique);
  await attachMissionExchanges(unique, missions);
  const data = { scannedAt: new Date().toISOString(), roots, warnings, coordination: coordinationGraph(unique), missions, agents: unique.sort((a, b) => a.name.localeCompare(b.name, 'fr')) };
  if (journal) data.unrecordedAgreements = await checkPilotAgreements(data, journal);
  data.health = await buildHealthReport(data, tables);
  return data;
}
