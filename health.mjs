import { readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { formFindings } from './fields.mjs';

const required = ['README.md', 'NOYAU-instructions-projet.md', 'noyau-local.md', 'principles.md', 'learned-rules.md', 'examples.md', 'mistakes.md', 'operational-state.md', 'objectives.md', 'capabilities.md', 'VERSION.md'];
const optional = ['report.md', 'equipe.md', 'paire.md', 'repliques.md', 'bonnes-pratiques.md', 'modele.md', 'choix-courants.md'];
const titles = { FILE_MISSING: 'Fichier attendu absent', FILE_OUTSIDE: 'Fichier trouvé hors du dossier mémoire', FILE_UNREADABLE: 'Lecture impossible à vérifier', END_MARKER: 'Marqueur final absent ou différent', VERSION_PROFILE: 'Version hors des profils contrôlés', DUPLICATE_ID: 'Identifiant de point répété', RECOMMENDATION_MISSING: 'Décision sans recommandation écrite', RELATION_REVIEW: 'Relation à examiner', PAIR_CONFLICT: 'Rôles de paire contradictoires', VOLUME_OVER: 'Fichier au-dessus de son plafond', QUEUE_PENDING: 'Dépôts en attente d’intégration', SYNC_DUPLICATE: 'Doublon de synchronisation', DELEGATIONS_INCOMPLETE: 'Délégations de la version absentes', FIELD_FORM: 'Champ lu par AIOS hors de sa forme fixe' };

// Écarts assumés (VERSION.md) : un fichier du gabarit que l'instance a renommé, par choix écrit.
// Ex. « E1 : operational-state.md s'appelle business-state.md ». Le Docteur lit alors le fichier renommé,
// avec son propre marqueur de fin, au lieu de signaler l'original absent.
export function declaredRenames(text = '') {
  const lines = text.split(/\r?\n/), start = lines.findIndex(l => /^#{2,6}\s+.*[ée]carts? assum[ée]s?/i.test(l));
  if (start < 0) return {};
  const end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  const section = lines.slice(start + 1, end < 0 ? undefined : end).join('\n').replace(/[*`]/g, '');
  const renames = {};
  for (const [, from, to] of section.matchAll(/([\w./-]+\.md)\s+(?:s['’]appelle|est renommée?\s+en|devient|est remplacée?\s+par)\s+([\w./-]+\.md)/gi)) {
    if (!watched.includes(from) || from === to || from === 'VERSION.md' || to.includes('..') || to.startsWith('/') || renames[from]) continue;
    renames[from] = to;
  }
  return renames;
}

// Les versions du gabarit contrôlées. Une seule liste : le profil et les fichiers à lire (watched) en sortent tous les deux.
const MINORS = Array.from({ length: 60 - 41 + 1 }, (_, i) => 41 + i);
export function healthProfile(version) {
  // 0.44 et 0.45 gardent les fichiers et marqueurs de la 0.43 (CHANGELOG du gabarit compagnon).
  // 0.46 ajoute le module noyau/delegations.md ; 0.47 garde les mêmes fichiers ; 0.48 ajoute noyau/maintenance-pilote.md ; 0.49, 0.50 et 0.51 gardent les mêmes fichiers ; 0.52 ajoute noyau/salon.md (repliques.md reste facultatif) ; 0.53 ajoute noyau/reunion.md (bonnes-pratiques.md, chez le pilote seul, reste facultatif) ; 0.54 garde les mêmes fichiers et fixe la forme des champs lus (version et grades en « Clé : valeur », en-têtes figés) ; 0.55 et 0.56 gardent les mêmes fichiers ; 0.57 ajoute modele.md, facultatif ; 0.58 ajoute noyau/capacites.md ; 0.59 garde les mêmes fichiers ; 0.60 ajoute choix-courants.md, facultatif, et la délégation « Choix courants ».
  const match = /^0\.(\d+)\.\d+$/.exec(version || '');
  if (!match || !MINORS.includes(Number(match[1]))) return null;
  const minor = Number(match[1]), files = [...required];
  if (minor >= 43) files.push('noyau/recollage.md');
  if (minor >= 46) files.push('noyau/delegations.md');
  if (minor >= 48) files.push('noyau/maintenance-pilote.md');
  if (minor >= 52) files.push('noyau/salon.md');
  if (minor >= 53) files.push('noyau/reunion.md');
  if (minor >= 58) files.push('noyau/capacites.md');
  return { required: files, optional, fixedFields: minor >= 54, hotPointRecommendation: minor !== 41, delegations: minor >= 60 ? DELEGATIONS_060 : minor >= 47 ? DELEGATIONS_047 : minor >= 46 ? DELEGATIONS_046 : [] };
}
// Lignes de « Délégations » que chaque version pose (MIGRATIONS du gabarit compagnon).
const DELEGATIONS_046 = ['Intégration', 'Tri de volume'];
const DELEGATIONS_047 = ['Doublons de synchro', 'Intégration de la file', 'Règles dormantes', 'Tri de volume', 'Découpe préparée', 'Intégration'];
const DELEGATIONS_060 = [...DELEGATIONS_047, 'Choix courants'];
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
  PAIR_CONFLICT: 'Décidez lequel des deux compagnons pilote la paire, puis demandez à l’autre de corriger sa déclaration dans paire.md.',
  VOLUME_OVER: 'Demandez une séance de volume à l’agent, ou mettez-le à jour vers le gabarit 0.47.0 : il triera seul, en archivant sans rien perdre.',
  QUEUE_PENDING: 'Ouvrez une session avec l’agent : il intègre la file au démarrage. Avec le gabarit 0.47.0, il le fait aussi la nuit.',
  SYNC_DUPLICATE: 'Ne supprimez rien. Demandez à l’agent de comparer les deux fichiers : avec le gabarit 0.47.0, il archive seul une copie identique.',
  FIELD_FORM: 'Cliquez sur « Proposer un correctif avec l’IA » : l’agent remet le champ dans sa forme fixe (FORMAT.md du gabarit, contrat 8), sans changer sa valeur, et rien n’est écrit sans votre accord.',
  DELEGATIONS_INCOMPLETE: 'Demandez à l’agent de reprendre l’étape « capabilities.md » de sa dernière migration (MIGRATIONS.md du gabarit) : il ajoute les lignes manquantes, à active.'
};
const activeDelegation = (agent, name) => (agent.delegations || []).find(d => d.name === name && d.state === 'active');
const kb = bytes => `${(bytes / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} Ko`;
// Maintenance de base (gabarit 0.47.0) : poids, file à intégrer, doublons. Des constats « à regarder »,
// jamais « à régler » : quand une délégation est active, l'agent s'en charge seul.
function maintenanceFindings(agent, profile, add) {
  const facts = agent.delegationProgress; if (!facts) return 0;
  let checks = 0;
  const volume = (item, delegation) => {
    checks++; if (item.over <= 0) return;
    const d = activeDelegation(agent, delegation);
    const due = d && (d.value === null || item.over >= d.value);
    const part = item.part ? ` (partie « ${item.part} »)` : '';
    const action = !d ? undefined : due
      ? `Rien à faire maintenant : la délégation « ${delegation} » est active, l’agent ${delegation === 'Tri de volume' ? 'archive ce qui peut sortir' : 'archive les recopies du NOYAU et vous prépare le reste en une décision'} à son prochain démarrage. Ce qui reste au-dessus est vivant : il vous le présentera en séance.`
      : `Sous le seuil de la délégation « ${delegation} » (${d.threshold}). Rien à faire.`;
    add('VOLUME_OVER', 'review', item.file, 1, `${item.file}${part} : ${kb(item.size)} pour un plafond de ${kb(item.ceiling)}, soit +${item.over} %.`, '', action);
  };
  for (const item of facts.volumes || []) volume(item, 'Tri de volume');
  for (const item of facts.cuts || []) volume(item, 'Découpe préparée');
  checks++;
  if (facts.queue >= 3) {
    const d = activeDelegation(agent, 'Intégration de la file');
    add('QUEUE_PENDING', 'review', '_a-integrer/', 1, `${facts.queue} dépôts attendent d’être intégrés dans _a-integrer/.`, '', d ? 'La délégation « Intégration de la file » est active : l’agent intègre seul, même la nuit, et vous laisse en points chauds ce qui demande votre avis. Si la file ne baisse pas d’un jour à l’autre, demandez-lui ce qui bloque (souvent un hôte qui ne sait pas renommer).' : undefined);
  }
  for (const name of facts.duplicates || []) {
    checks++;
    add('SYNC_DUPLICATE', 'review', name, 1, `${name} ressemble à une copie laissée par la synchronisation (Google Drive, OneDrive).`, '', activeDelegation(agent, 'Doublons de synchro') ? 'La délégation « Doublons de synchro » est active : l’agent archive seul une copie identique, et la plus ancienne des deux pour report.md. Si les deux versions diffèrent, il vous demandera laquelle garder.' : undefined);
  }
  if (profile?.delegations.length) {
    checks++;
    const names = new Set((agent.delegations || []).map(d => d.name));
    const missing = profile.delegations.filter(n => !names.has(n));
    if (missing.length) add('DELEGATIONS_INCOMPLETE', 'review', 'capabilities.md', 1, `La version ${agent.version} pose ${profile.delegations.length} lignes dans « Délégations ». Absentes ici : ${missing.join(', ')}.`);
  }
  return checks;
}
// Constats qu'une demande à l'agent peut traiter, en plus des anomalies confirmées.
const repairableRules = new Set(['RECOMMENDATION_MISSING']);
export const isRepairable = finding => finding.severity === 'confirmed' || repairableRules.has(finding.rule);
// Tout fichier qu'un profil exige est lu : la liste se déduit des profils, pour ne jamais en oublier un.
const watched = [...new Set([...required, ...MINORS.flatMap(minor => healthProfile(`0.${minor}.0`).required), ...optional])];

export function auditAgent(agent, records, parseTables) {
  const findings = []; let checks = 0;
  const profile = healthProfile(agent.version);
  const shown = file => records[file]?.name || file;
  const add = (rule, severity, file, line, detail, evidence = '', action = actions[rule]) => findings.push({ id: `${agent.path}|${rule}|${file}|${line}`, agentPath: agent.path, rule, severity, title: titles[rule], action, file, line, detail, evidence: evidence.length > 280 ? evidence.slice(0, 277) + '…' : evidence });
  checks++;
  if (!profile) add('VERSION_PROFILE', 'review', 'VERSION.md', 1, `Version déclarée : ${agent.version || 'non reconnue'}. Les obligations de fichiers et de marqueurs ne sont pas déduites pour cette version.`);
  for (const file of profile ? [...profile.required, ...profile.optional] : [...required, ...optional]) {
    const record = records[file]; checks++;
    if (!record || record.error) {
      const renamed = shown(file) !== file ? ` Écart assumé dans VERSION.md : ${file} s’appelle ${shown(file)} ici.` : '';
      // Seul un fichier cherché et introuvable est absent. Un fichier que le contrôle n'a pas lu ne prouve rien.
      if (record?.error === 'ENOENT') { if (profile?.required.includes(file)) add('FILE_MISSING', 'confirmed', shown(file), 1, `Absent lors du contrôle ; attendu par le profil de format ${agent.version}.${renamed}`); }
      else if (record || profile?.required.includes(file)) add('FILE_UNREADABLE', 'review', shown(file), 1, `Contrôle non réalisé : ${record?.error || 'fichier non lu'}.${renamed}`);
      continue;
    }
    if (record.outside) add('FILE_OUTSIDE', 'review', shown(file), 1, `Présent à la racine du compagnon. Le profil ${agent.version} l’attend dans ai-memory. Le fichier n’est pas absent et ne doit pas être recréé.`);
    if (profile) {
      checks++;
      const lines = record.text.split(/\r?\n/); let last = lines.length - 1;
      while (last >= 0 && !lines[last].trim()) last--;
      const expected = `[fin de ${shown(file).split('/').at(-1)}]`;
      if (lines[last] !== expected) add('END_MARKER', 'confirmed', shown(file), Math.max(1, last + 1), `Dernière ligne non vide attendue : ${expected}. Ce contrôle du disque ne prouve pas la lecture par un LLM.`, last < 0 ? '(fichier vide)' : lines[last]);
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
        if (seen.has(key)) add('DUPLICATE_ID', 'confirmed', shown(file), row.line, `Le point ${id} apparaît déjà dans cette section à la ligne ${seen.get(key)}.`, text.split(/\r?\n/)[row.line - 1]);
        else seen.set(key, row.line);
      }
      const isDecision = file === 'report.md' || row.values.Type === 'décision';
      // In 0.41 the hot-point format did not store a recommendation. Do not backport the rule.
      const expectsRecommendation = (file === 'report.md' && !!profile) || (file === 'operational-state.md' && !!profile?.hotPointRecommendation) || Object.hasOwn(row.values, 'Recommandation');
      const value = (row.values.Recommandation || '').trim();
      if (isDecision && expectsRecommendation && (!value || /^[—–-]$/.test(value))) add('RECOMMENDATION_MISSING', 'review', shown(file), row.line, `Le point ${id || 'sans numéro'} ne porte pas de recommandation écrite. L’agent doit la préparer, ou expliciter pourquoi il n’en propose aucune.`, text.split(/\r?\n/)[row.line - 1]);
    }
  }
  // 0.54.0 : les champs que le code lit ont une forme fixe ; une dérive se voit tout de suite.
  if (profile?.fixedFields) {
    checks++;
    for (const f of formFindings(records, parseTables)) add('FIELD_FORM', 'confirmed', shown(f.file), f.line, f.detail, f.evidence);
  }
  for (const issue of agent.issues || []) if (issue.startsWith('Accords AIOS :')) add('FILE_UNREADABLE', 'review', 'decisions-operateur-aios/', 1, issue);
  checks += maintenanceFindings(agent, profile, add);
  return { agentPath: agent.path, profile: profile ? `Fichiers et marqueurs — version déclarée ${agent.version}` : 'Profil limité : version non couverte', checks, findings };
}

export async function buildHealthReport(data, parseTables) {
  const agents = await Promise.all(data.agents.map(async agent => {
    const records = {};
    const renames = declaredRenames(agent.texts?.['VERSION.md'] || '');
    await Promise.all(watched.map(async file => {
      const name = renames[file] || file;
      try {
        const location = path.join(agent.path, 'ai-memory', ...name.split('/')), info = await lstat(location);
        if (!info.isFile() || info.isSymbolicLink()) throw Error('lien ou fichier non régulier');
        if (info.size > 2000000) throw Error('fichier supérieur à 2 Mo');
        records[file] = { name, text: (name === file ? agent.texts?.[file] : undefined) ?? await readFile(location, 'utf8') };
      } catch (e) {
        const alternate = path.join(agent.path, ...name.split('/'));
        try {
          const info = await lstat(alternate);
          if (e.code === 'ENOENT' && info.isFile() && !info.isSymbolicLink() && info.size <= 2000000) {
            records[file] = { name, text: await readFile(alternate, 'utf8'), outside: true };
            return;
          }
        } catch { /* le fichier reste absent */ }
        records[file] = { name, error: e.code || e.message };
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
  return { checkedAt: data.scannedAt, agents, recurring: [...grouped.values()].filter(g => g.agents.size >= 2).map(g => ({ ...g, agents: [...g.agents] })), scope: 'Contrôles déterministes selon la version déclarée pour les formats 0.41 à 0.60, forme fixe des champs lus à partir de la 0.54, poids, file à intégrer et doublons de synchronisation, et selon les déclarations lisibles. Aucun diagnostic sémantique IA, correction, envoi ou publication.' };
}
