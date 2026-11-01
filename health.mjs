import { readFile, lstat } from 'node:fs/promises';
import path from 'node:path';

const required = ['README.md', 'NOYAU-instructions-projet.md', 'noyau-local.md', 'principles.md', 'learned-rules.md', 'examples.md', 'mistakes.md', 'operational-state.md', 'objectives.md', 'capabilities.md', 'VERSION.md'];
const optional = ['report.md', 'equipe.md', 'paire.md'];
const titles = { FILE_MISSING: 'Fichier attendu absent', FILE_UNREADABLE: 'Lecture impossible à vérifier', END_MARKER: 'Marqueur final absent ou différent', VERSION_PROFILE: 'Version hors des profils contrôlés', DUPLICATE_ID: 'Identifiant de point répété', RECOMMENDATION_MISSING: 'Décision sans recommandation écrite', RELATION_REVIEW: 'Relation à examiner', PAIR_CONFLICT: 'Rôles de paire contradictoires' };

export function auditAgent(agent, records, parseTables) {
  const findings = []; let checks = 0;
  const supported = /^0\.(?:41|42)\.\d+$/.test(agent.version || '');
  const add = (rule, severity, file, line, detail, evidence = '') => findings.push({ id: `${agent.path}|${rule}|${file}|${line}`, agentPath: agent.path, rule, severity, title: titles[rule], file, line, detail, evidence: evidence.length > 280 ? evidence.slice(0, 277) + '…' : evidence });
  checks++;
  if (!supported) add('VERSION_PROFILE', 'review', 'VERSION.md', 1, `Version déclarée : ${agent.version || 'non reconnue'}. Les obligations de fichiers et de marqueurs ne sont pas déduites pour cette version.`);
  for (const file of [...required, ...optional]) {
    const record = records[file]; checks++;
    if (!record || record.error) {
      if (record?.error === 'ENOENT' || !record) { if (supported && required.includes(file)) add('FILE_MISSING', 'confirmed', file, 1, `Absent lors du contrôle ; attendu par le profil de format ${agent.version}.`); }
      else add('FILE_UNREADABLE', 'review', file, 1, `Contrôle non réalisé : ${record.error}.`);
      continue;
    }
    if (supported) {
      checks++;
      const lines = record.text.split(/\r?\n/); let last = lines.length - 1;
      while (last >= 0 && !lines[last].trim()) last--;
      const expected = `[fin de ${file}]`;
      if (lines[last] !== expected) add('END_MARKER', 'confirmed', file, Math.max(1, last + 1), `Dernière ligne non vide attendue : ${expected}. Ce contrôle du disque ne prouve pas la lecture par un LLM.`, last < 0 ? '(fichier vide)' : lines[last]);
    }
  }
  for (const file of ['operational-state.md', 'report.md']) {
    const text = records[file]?.text; if (text === undefined) continue;
    const rows = parseTables(text).filter(r => (file === 'operational-state.md' ? /Points chauds/i : /En attente d.une décision/i).test(r.section) && r.values.Sujet && !r.cells.some(c => /^<.*>$/.test(c) || /^_?ex\./i.test(c)));
    const seen = new Map();
    for (const row of rows) {
      checks++;
      const id = row.values['#'];
      if (id) {
        const key = `${row.section}|${id}`;
        if (seen.has(key)) add('DUPLICATE_ID', 'confirmed', file, row.line, `Le point ${id} apparaît déjà dans cette section à la ligne ${seen.get(key)}.`, text.split(/\r?\n/)[row.line - 1]);
        else seen.set(key, row.line);
      }
      const isDecision = file === 'report.md' || row.values.Type === 'décision';
      // In 0.41 the hot-point format did not store a recommendation. Do not backport the rule.
      const expectsRecommendation = (file === 'report.md' && supported) || /^0\.42\./.test(agent.version || '') || Object.hasOwn(row.values, 'Recommandation');
      const value = (row.values.Recommandation || '').trim();
      if (isDecision && expectsRecommendation && (!value || /^[—–-]$/.test(value))) add('RECOMMENDATION_MISSING', 'review', file, row.line, `Le point ${id || 'sans numéro'} ne porte pas de recommandation écrite. L’agent doit la préparer, ou expliciter pourquoi il n’en propose aucune.`, text.split(/\r?\n/)[row.line - 1]);
    }
  }
  for (const issue of agent.issues || []) if (issue.startsWith('Accords AIOS :')) add('FILE_UNREADABLE', 'review', 'decisions-operateur-aios/', 1, issue);
  return { agentPath: agent.path, profile: supported ? `Fichiers et marqueurs — version déclarée ${agent.version}` : 'Profil limité : version non couverte', checks, findings };
}

export async function buildHealthReport(data, parseTables) {
  const agents = await Promise.all(data.agents.map(async agent => {
    const records = {};
    await Promise.all([...required, ...optional].map(async file => {
      try {
        const location = path.join(agent.path, 'ai-memory', file), info = await lstat(location);
        if (!info.isFile() || info.isSymbolicLink()) throw Error('lien ou fichier non régulier');
        if (info.size > 2000000) throw Error('fichier supérieur à 2 Mo');
        records[file] = { text: agent.texts[file] ?? await readFile(location, 'utf8') };
      } catch (e) { records[file] = { error: e.code || e.message }; }
    }));
    return auditAgent(agent, records, parseTables);
  }));
  const byAgent = new Map(agents.map(a => [a.agentPath, a]));
  function relation(agentPath, file, line, severity, rule, detail) {
    const result = byAgent.get(agentPath); if (!result) return;
    result.checks++;
    result.findings.push({ id: `${agentPath}|${rule}|${file}|${line}`, agentPath, rule, severity, title: titles[rule], file, line: line || 1, detail, evidence: '' });
  }
  for (const group of data.coordination?.groups || []) for (const member of group.members) if (!['resolved'].includes(member.status)) relation(group.coordinatorPath, 'equipe.md', member.line, 'review', 'RELATION_REVIEW', `Déclaration « ${member.name} » : ${member.status}. Un dossier hors du périmètre choisi n’est pas forcément absent du poste.`);
  for (const group of data.missions?.groups || []) for (const member of group.members) {
    if (member.status === 'confirmed') continue;
    const own = member.evidence.find(e => e.ownerPath === group.coordinatorPath) || member.evidence[0];
    relation(own.ownerPath, 'paire.md', own.line, member.status === 'conflict' ? 'confirmed' : 'review', member.status === 'conflict' ? 'PAIR_CONFLICT' : 'RELATION_REVIEW', member.status === 'conflict' ? 'Les deux fichiers déclarent chacun le rôle pilote pour cette paire. Vérifier les déclarations avant toute correction.' : `Relation de pilotage : ${member.status}. Une déclaration d’un seul côté n’établit pas une contradiction.`);
  }
  for (const row of data.missions?.unresolved || []) relation(row.ownerPath, 'paire.md', row.line, 'review', 'RELATION_REVIEW', row.reason);
  const grouped = new Map();
  for (const a of agents) for (const f of a.findings) {
    const group = grouped.get(f.rule) || { rule: f.rule, title: f.title, agents: new Set(), occurrences: 0 };
    group.agents.add(a.agentPath); group.occurrences++; grouped.set(f.rule, group);
  }
  return { checkedAt: data.scannedAt, agents, recurring: [...grouped.values()].filter(g => g.agents.size >= 2).map(g => ({ ...g, agents: [...g.agents] })), scope: 'Contrôles déterministes limités aux formats 0.41/0.42 et aux déclarations lisibles. Aucun diagnostic sémantique IA, correction, envoi ou publication.' };
}
