import { readFile, lstat } from 'node:fs/promises';
import path from 'node:path';

const required = ['README.md', 'NOYAU-instructions-projet.md', 'noyau-local.md', 'principles.md', 'learned-rules.md', 'examples.md', 'mistakes.md', 'operational-state.md', 'objectives.md', 'capabilities.md', 'VERSION.md'];
const optional = ['report.md', 'equipe.md', 'paire.md'];
const titles = { FILE_MISSING: 'Fichier attendu absent', FILE_OUTSIDE: 'Fichier trouvé hors du dossier mémoire', FILE_UNREADABLE: 'Lecture impossible à vérifier', END_MARKER: 'Marqueur final absent ou différent', VERSION_PROFILE: 'Version hors des profils contrôlés', DUPLICATE_ID: 'Identifiant de point répété', RECOMMENDATION_MISSING: 'Décision sans recommandation écrite', RELATION_REVIEW: 'Relation à examiner', PAIR_CONFLICT: 'Rôles de paire contradictoires' };

export function healthProfile(version) {
  // 0.44 et 0.45 gardent les fichiers et marqueurs de la 0.43 (CHANGELOG du gabarit compagnon).
  const match = /^0\.(41|42|43|44|45)\.\d+$/.exec(version || '');
  if (!match) return null;
  const files = [...required];
  if (Number(match[1]) >= 43) files.push('noyau/recollage.md');
  return { required: files, optional, hotPointRecommendation: match[1] !== '41' };
}
// Ce que l'opérateur fait d'un constat, dit en clair sous chaque carte du Docteur.
const actions = {
  FILE_MISSING: 'Cliquez sur « Proposer un correctif avec l’IA » : l’agent prépare le fichier manquant depuis le gabarit, et rien n’est écrit sans votre accord.',
  FILE_OUTSIDE: 'Ne recréez pas le fichier. Déplacez-le dans le dossier ai-memory du compagnon, ou demandez-le à l’agent à sa prochaine session.',
  FILE_UNREADABLE: 'Vérifiez que le fichier est bien présent sur ce poste (pour Google Drive ou OneDrive : disponible hors connexion), puis cliquez sur Actualiser.',
  END_MARKER: 'Ouvrez la source pour vérifier que le fichier n’a pas été coupé, puis cliquez sur « Proposer un correctif avec l’IA » pour remettre la dernière ligne attendue.',
  VERSION_PROFILE: 'Rien à faire dans le compagnon. AIOS ne connaît pas encore les règles de cette version du gabarit : ses fichiers ne sont simplement pas contrôlés en détail. Mettez AIOS à jour quand une nouvelle version sort.',
  DUPLICATE_ID: 'Demandez à l’agent, à sa prochaine session, de renuméroter le point en double.',
  RECOMMENDATION_MISSING: 'Cliquez sur « Demander sa recommandation à l’agent » : il la prépare dans le terminal et ne l’écrit qu’après votre accord.',
  RELATION_REVIEW: 'Rien d’urgent. Si ce compagnon fait bien partie de l’équipe, ajoutez son dossier aux dossiers parcourus dans Réglages ; sinon, corrigez la déclaration avec l’agent.',
  PAIR_CONFLICT: 'Décidez lequel des deux compagnons pilote la paire, puis demandez à l’autre de corriger sa déclaration dans paire.md.'
};
// Constats qu'une demande à l'agent peut traiter, en plus des anomalies confirmées.
const repairableRules = new Set(['RECOMMENDATION_MISSING']);
export const isRepairable = finding => finding.severity === 'confirmed' || repairableRules.has(finding.rule);
const watched = [...new Set([...required, 'noyau/recollage.md', ...optional])];

export function auditAgent(agent, records, parseTables) {
  const findings = []; let checks = 0;
  const profile = healthProfile(agent.version);
  const add = (rule, severity, file, line, detail, evidence = '') => findings.push({ id: `${agent.path}|${rule}|${file}|${line}`, agentPath: agent.path, rule, severity, title: titles[rule], action: actions[rule], file, line, detail, evidence: evidence.length > 280 ? evidence.slice(0, 277) + '…' : evidence });
  checks++;
  if (!profile) add('VERSION_PROFILE', 'review', 'VERSION.md', 1, `Version déclarée : ${agent.version || 'non reconnue'}. Les obligations de fichiers et de marqueurs ne sont pas déduites pour cette version.`);
  for (const file of profile ? [...profile.required, ...profile.optional] : [...required, ...optional]) {
    const record = records[file]; checks++;
    if (!record || record.error) {
      if (record?.error === 'ENOENT' || !record) { if (profile?.required.includes(file)) add('FILE_MISSING', 'confirmed', file, 1, `Absent lors du contrôle ; attendu par le profil de format ${agent.version}.`); }
      else add('FILE_UNREADABLE', 'review', file, 1, `Contrôle non réalisé : ${record.error}.`);
      continue;
    }
    if (record.outside) add('FILE_OUTSIDE', 'review', file, 1, `Présent à la racine du compagnon. Le profil ${agent.version} l’attend dans ai-memory. Le fichier n’est pas absent et ne doit pas être recréé.`);
    if (profile) {
      checks++;
      const lines = record.text.split(/\r?\n/); let last = lines.length - 1;
      while (last >= 0 && !lines[last].trim()) last--;
      const expected = `[fin de ${file.split('/').at(-1)}]`;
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
      const expectsRecommendation = (file === 'report.md' && !!profile) || (file === 'operational-state.md' && !!profile?.hotPointRecommendation) || Object.hasOwn(row.values, 'Recommandation');
      const value = (row.values.Recommandation || '').trim();
      if (isDecision && expectsRecommendation && (!value || /^[—–-]$/.test(value))) add('RECOMMENDATION_MISSING', 'review', file, row.line, `Le point ${id || 'sans numéro'} ne porte pas de recommandation écrite. L’agent doit la préparer, ou expliciter pourquoi il n’en propose aucune.`, text.split(/\r?\n/)[row.line - 1]);
    }
  }
  for (const issue of agent.issues || []) if (issue.startsWith('Accords AIOS :')) add('FILE_UNREADABLE', 'review', 'decisions-operateur-aios/', 1, issue);
  return { agentPath: agent.path, profile: profile ? `Fichiers et marqueurs — version déclarée ${agent.version}` : 'Profil limité : version non couverte', checks, findings };
}

export async function buildHealthReport(data, parseTables) {
  const agents = await Promise.all(data.agents.map(async agent => {
    const records = {};
    await Promise.all(watched.map(async file => {
      try {
        const location = path.join(agent.path, 'ai-memory', ...file.split('/')), info = await lstat(location);
        if (!info.isFile() || info.isSymbolicLink()) throw Error('lien ou fichier non régulier');
        if (info.size > 2000000) throw Error('fichier supérieur à 2 Mo');
        records[file] = { text: agent.texts[file] ?? await readFile(location, 'utf8') };
      } catch (e) {
        const alternate = path.join(agent.path, ...file.split('/'));
        try {
          const info = await lstat(alternate);
          if (e.code === 'ENOENT' && info.isFile() && !info.isSymbolicLink() && info.size <= 2000000) {
            records[file] = { text: await readFile(alternate, 'utf8'), outside: true };
            return;
          }
        } catch { /* le fichier reste absent */ }
        records[file] = { error: e.code || e.message };
      }
    }));
    return auditAgent(agent, records, parseTables);
  }));
  const byAgent = new Map(agents.map(a => [a.agentPath, a]));
  function relation(agentPath, file, line, severity, rule, detail) {
    const result = byAgent.get(agentPath); if (!result) return;
    result.checks++;
    result.findings.push({ id: `${agentPath}|${rule}|${file}|${line}`, agentPath, rule, severity, title: titles[rule], action: actions[rule], file, line: line || 1, detail, evidence: '' });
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
  return { checkedAt: data.scannedAt, agents, recurring: [...grouped.values()].filter(g => g.agents.size >= 2).map(g => ({ ...g, agents: [...g.agents] })), scope: 'Contrôles déterministes selon la version déclarée pour les formats 0.41 à 0.45, et selon les déclarations lisibles. Aucun diagnostic sémantique IA, correction, envoi ou publication.' };
}
