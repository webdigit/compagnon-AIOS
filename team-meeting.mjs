// La réunion d'équipe et le Responsable qualité (gabarit compagnon 0.53.0, noyau/reunion.md ; choix de JC
// du 21/12/2026). Une fois par semaine, AIOS réunit le pilote et ses membres en trois temps, sans rien
// demander à l'opérateur :
//   1. le pilote écrit ses propositions (reunion/<date>/propositions.md, dans son ai-memory) ;
//   2. le Responsable qualité, une session à part dans un dossier à AIOS, les challenge et écrit son
//      verdict (verdicts/<pilote>-<date>.md, dans son dossier) ;
//   3. le pilote applique le verdict et écrit le résumé pour l'opérateur (reunion/<date>/resume.md).
// AIOS ne raisonne pas : il lit ces fichiers pour savoir où en est la réunion, et lance la session
// suivante. Il n'écrit que dans sa configuration et dans le dossier du Responsable qualité.
import { readFile, lstat, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { QUALITY_PROFILE } from './quality-profile.mjs';

export const MEETING_DAYS = [7, 14];
export const MEETING_DEFAULT = { enabled: true, days: 7, last: null, date: null };
export const MEETING_MINOR = 53;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeMeeting(value = {}) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : MEETING_DEFAULT.enabled,
    days: MEETING_DAYS.includes(v.days) ? v.days : MEETING_DEFAULT.days,
    last: typeof v.last === 'string' && Number.isFinite(Date.parse(v.last)) ? v.last : null,
    date: typeof v.date === 'string' && DATE.test(v.date) ? v.date : null
  };
}
export function meetingDue(settings, now = Date.now()) {
  const s = normalizeMeeting(settings);
  return s.enabled && (!s.last || now - Date.parse(s.last) >= s.days * 86400000);
}
export const meetingVersionOk = version => { const m = /^0\.(\d+)\./.exec(version || ''); return !!m && Number(m[1]) >= MEETING_MINOR; };
export const localDate = (ms = Date.now()) => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${localDate(ms)} ${p(d.getHours())}:${p(d.getMinutes())}`; };

// Un nom de fichier sûr pour le verdict d'un pilote : lettres, chiffres et tirets.
export function pilotSlug(pilot) {
  const base = String(pilot?.folderName || pilot?.name || path.basename(pilot?.path || '') || 'pilote').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'pilote';
}
export const meetingPaths = (pilot, qualityDir, date) => ({
  proposals: path.join(pilot.path, 'ai-memory', 'reunion', date, 'propositions.md'),
  summary: path.join(pilot.path, 'ai-memory', 'reunion', date, 'resume.md'),
  practices: path.join(pilot.path, 'ai-memory', 'bonnes-pratiques.md'),
  verdict: path.join(qualityDir, 'verdicts', `${pilotSlug(pilot)}-${date}.md`)
});

// Un fichier de la réunion : absent, en cours (sans son marqueur de fin) ou prêt.
export async function fileState(location, marker) {
  try {
    const info = await lstat(location);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 500000) return { state: 'unreadable' };
    const text = await readFile(location, 'utf8');
    const last = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).at(-1) || '';
    return { state: last === marker ? 'ready' : 'partial', text };
  } catch (e) { return { state: e.code === 'ENOENT' ? 'missing' : 'unreadable' }; }
}

// Où en est la réunion d'un pilote. Les étapes se lisent sur les fichiers, jamais dans la mémoire d'AIOS :
//   idle      aucune réunion en cours ;
//   proposals le pilote écrit ses propositions ;
//   review    propositions prêtes, verdict du Responsable qualité attendu ;
//   apply     verdict prêt, résumé du pilote attendu ;
//   done      résumé écrit.
export function meetingStage(files) {
  if (!files) return 'idle';
  if (files.summary === 'ready') return 'done';
  if (files.verdict === 'ready') return 'apply';
  if (files.proposals === 'ready') return 'review';
  return 'proposals';
}
export async function readMeeting(pilot, qualityDir, settings) {
  const s = normalizeMeeting(settings);
  const practices = await fileState(path.join(pilot.path, 'ai-memory', 'bonnes-pratiques.md'), '[fin de bonnes-pratiques.md]');
  const base = { ...s, practices: parsePractices(practices.text) };
  if (!s.date) return { ...base, stage: 'idle' };
  const p = meetingPaths(pilot, qualityDir, s.date);
  const [proposals, verdict, summary] = await Promise.all([
    fileState(p.proposals, '[fin de propositions.md]'),
    fileState(p.verdict, `[fin de ${path.basename(p.verdict)}]`),
    fileState(p.summary, '[fin de resume.md]')
  ]);
  const files = { proposals: proposals.state, verdict: verdict.state, summary: summary.state };
  return { ...base, files, stage: meetingStage(files), summary: summary.state === 'ready' ? cleanSummary(summary.text) : null, verdictPath: p.verdict };
}

// Le résumé, pour l'écran : du texte simple, sans le marqueur, borné.
export function cleanSummary(text = '') {
  return text.split(/\r?\n/).filter(l => !/^\[fin de .*\]$/.test(l.trim())).join('\n').replace(/[*_`]/g, '').trim().slice(0, 4000);
}
// Les pratiques de bonnes-pratiques.md, pour la salle de réunion : numéro, pratique, statut, chez qui.
export function parsePractices(text) {
  if (typeof text !== 'string') return [];
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim().replace(/^`|`$/g, ''));
    if (cells.length < 6 || !/^BP\d+$/i.test(cells[0]) || /[<>]/.test(cells[1])) continue;
    const status = cells[4].toLowerCase();
    if (!['en essai', 'généralisée', 'generalisee'].includes(status)) continue;
    out.push({ id: cells[0].toUpperCase(), text: cells[1].slice(0, 200), target: cells[2], status: status.startsWith('g') ? 'généralisée' : 'en essai', where: cells[5] });
    if (out.length >= 40) break;
  }
  return out;
}

export function meetingProposalsPrompt(pilot, date, now = Date.now()) {
  return `[réunion d'équipe · AIOS · ${stamp(now)}] Ouvre la réunion d'équipe de cette semaine : lis noyau/reunion.md et fais son premier temps, rien de plus. Lis bonnes-pratiques.md, puis le rapport de chaque membre de equipe.md et sa section « Retour d'expérience » (jamais leur mémoire). Fais d'abord la revue des pratiques en essai ou généralisées, puis propose au plus cinq leçons, chacune appuyée sur un cas réel cité. Écris ai-memory/reunion/${date}/propositions.md, terminé par [fin de propositions.md], puis arrête-toi et dis « propositions prêtes ». Le Responsable qualité d'AIOS les challengera ensuite. Rien chez un membre, aucune relance, aucune consigne. ${pilot.name ? `Signe ${pilot.name}.` : ''}`.trim();
}
export function meetingApplyPrompt(pilot, date, verdictPath, now = Date.now()) {
  return `[réunion d'équipe · AIOS · ${stamp(now)}] Second temps de la réunion du ${date} : le Responsable qualité a rendu son verdict, ici : ${verdictPath}. Lis-le en entier, marqueur compris, puis suis noyau/reunion.md, « Second temps » : applique ce verdict et lui seul dans bonnes-pratiques.md, et écris ai-memory/reunion/${date}/resume.md pour moi, dix lignes au plus, sans aucune décision à prendre, terminé par [fin de resume.md]. Rien chez un membre, aucune relance, aucune consigne. ${pilot.name ? `Signe ${pilot.name}.` : ''}`.trim();
}
export function qualityPrompt(pilot, date, paths, members = [], now = Date.now()) {
  const reports = members.map(m => `- ${m.name} : ${path.join(m.path, 'ai-memory', 'report.md')}`).join('\n') || '- (aucun membre retrouvé)';
  return `[Responsable qualité · AIOS · ${stamp(now)}] Réunion d'équipe de ${pilot.name || 'le pilote'} du ${date}. Suis ton profil (CLAUDE.md ou AGENTS.md de ce dossier), à la lettre.
Propositions à challenger : ${paths.proposals}
Liste commune en vigueur : ${paths.practices}
Rapports des membres (lis seulement leur section « Retour d'expérience » et ce qu'un cas cité désigne) :
${reports}
Lis ces fichiers-là et ce qu'ils désignent, sans parcourir les autres dossiers : tout ce qu'il te faut est listé ici.
Écris ton verdict, et rien d'autre, dans : ${paths.verdict}
Sa dernière ligne : [fin de ${path.basename(paths.verdict)}]. N'écris nulle part ailleurs, ne t'adresse à personne. Termine en disant « verdict rendu ».`;
}

// Claude Code lit les chemins hors de son dossier si on les lui ouvre. Les dossiers de l'équipe sont
// ouverts en lecture ; l'écriture y est refusée (deny), seul le dossier du Responsable qualité s'écrit.
export function permissionPath(location) {
  const resolved = path.resolve(location).replace(/\\/g, '/');
  const drive = /^([A-Za-z]):\/(.*)$/.exec(resolved);
  // Une parenthèse ferme la règle Read(…) avant la fin du chemin (« Mon Drive (adresse) »), et les
  // caractères de motif changeraient son sens : chacun devient « ? », qui vaut un seul caractère.
  const safe = value => value.replace(/[()[\]*?!#\\]/g, '?');
  return drive ? `//${drive[1].toLowerCase()}/${safe(drive[2])}` : `/${safe(resolved)}`;
}
export function qualitySettings(readDirs) {
  const dirs = [...new Set(readDirs.map(d => path.resolve(d)))];
  return {
    permissions: {
      defaultMode: 'acceptEdits',
      additionalDirectories: dirs,
      allow: dirs.map(d => `Read(${permissionPath(d)}/**)`),
      deny: dirs.flatMap(d => [`Edit(${permissionPath(d)}/**)`, `Write(${permissionPath(d)}/**)`]).concat(['Bash', 'PowerShell', 'Monitor', 'WebFetch', 'WebSearch', 'mcp__*'])
    }
  };
}
// Codex ne lit pas ces réglages : sa session reçoit son propre bac à sable, qui n'écrit que dans son
// dossier, et demande avant d'en sortir.
export const qualityArguments = (mode, provider) => mode === 'quality' && provider === 'codex' ? ['--sandbox', 'workspace-write', '--ask-for-approval', 'on-request'] : [];
async function writeAtomic(file, content) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try { await writeFile(temp, content, { encoding: 'utf8', flag: 'wx' }); await rename(temp, file); }
  finally { await unlink(temp).catch(() => {}); }
}
// Le dossier du Responsable qualité : son profil (CLAUDE.md pour Claude, AGENTS.md pour Codex), ses
// réglages de lecture, et verdicts/. AIOS le (re)pose avant chaque passage : c'est son dossier à lui.
export async function prepareQualityFolder(qualityDir, readDirs) {
  await mkdir(path.join(qualityDir, 'verdicts'), { recursive: true });
  await mkdir(path.join(qualityDir, '.claude'), { recursive: true });
  for (const name of ['CLAUDE.md', 'AGENTS.md']) await writeAtomic(path.join(qualityDir, name), QUALITY_PROFILE);
  await writeAtomic(path.join(qualityDir, '.claude', 'settings.local.json'), JSON.stringify(qualitySettings(readDirs), null, 2) + '\n');
  return qualityDir;
}

// Une réunion commencée va au bout : AIOS la reprend si le terminal du pilote a été fermé en route,
// et une réunion de plus de deux jours est abandonnée (le pilote et la salle sont libérés).
export const MEETING_STALE_DAYS = 2;
export function meetingStale(date, now = Date.now()) {
  if (typeof date !== 'string' || !DATE.test(date)) return false;
  return now - Date.parse(`${date}T00:00:00`) > (MEETING_STALE_DAYS + 1) * 86400000;
}
const RESUME = 'Reprise : la réunion a été interrompue (terminal fermé). Relis ce qui est déjà écrit dans ce dossier de réunion, complète-le sans recommencer ce qui est fait, et va jusqu’au bout de cette étape sans t’arrêter en route. ';

// Ce qu'une étape de la réunion lance, et où. Partagé par l'application de bureau et l'app Claude.
// step : 'open' (premier temps du pilote, ou sa reprise), 'quality' (Responsable qualité), 'apply'
// (second temps), 'abandon' (réunion close sans suite). running(dossier) rend la session ouverte
// dans ce dossier, s'il y en a une : une session de réunion reçoit la suite directement (send) ; une
// autre session fait attendre la réunion.
export async function meetingLaunch({ step, pilot, settings, qualityDir, members = [], running = () => null, now = Date.now() }) {
  if (!pilot?.team) throw Error('Ce compagnon ne coordonne aucune équipe (equipe.md). Actualisez la vue.');
  const s = normalizeMeeting(settings);
  if (step === 'abandon') return { abandon: true, patch: { date: null } };
  if (!meetingVersionOk(pilot.version)) throw Error(`La réunion d'équipe demande le gabarit 0.${MEETING_MINOR}.0 chez ${pilot.name}. Mettez-le à jour d'abord.`);
  // any : le second temps part dans n'importe quelle session ouverte chez le pilote, sans attendre.
  const into = (dir, mode, any = false) => {
    const session = running(dir);
    if (!session) return null;
    if (any || session.mode === mode) return session;
    throw Error('Un terminal est déjà ouvert pour ce compagnon : la réunion attendra.');
  };
  if (step === 'open') {
    const state = s.date && !meetingStale(s.date, now) ? await readMeeting(pilot, qualityDir, s) : null;
    const resume = state?.stage === 'proposals';
    const session = into(pilot.path, 'meeting');
    const date = resume ? s.date : localDate(now);
    const prompt = meetingProposalsPrompt(pilot, date, now);
    return { target: pilot, mode: 'meeting', send: session, prompt: resume ? prompt.replace('] ', `] ${RESUME}`) : prompt, patch: resume ? null : { last: new Date(now).toISOString(), date } };
  }
  if (!s.date) throw Error('Aucune réunion en cours pour ce pilote.');
  const state = await readMeeting(pilot, qualityDir, s), paths = meetingPaths(pilot, qualityDir, s.date);
  if (step === 'quality') {
    if (state.stage !== 'review') throw Error(state.stage === 'proposals' ? 'Les propositions du pilote ne sont pas encore prêtes.' : 'Le verdict est déjà rendu.');
    const session = into(qualityDir, 'quality');
    const { folderNames } = await import('./folder-names.mjs'), folders = [pilot.path, ...members.map(m => m.path)];
    await prepareQualityFolder(qualityDir, [...folders, ...(await Promise.all(folders.map(f => folderNames(f)))).flat()]);
    return { target: { path: qualityDir, name: 'Responsable qualité', quality: true }, mode: 'quality', send: session, prompt: qualityPrompt(pilot, s.date, paths, members, now), patch: null };
  }
  if (step === 'apply') {
    if (state.stage !== 'apply') throw Error(state.stage === 'done' ? 'La réunion est déjà close.' : 'Le verdict du Responsable qualité n’est pas encore rendu.');
    const session = into(pilot.path, 'meeting', true);
    return { target: pilot, mode: 'meeting', send: session, prompt: meetingApplyPrompt(pilot, s.date, paths.verdict, now), patch: null };
  }
  throw Error('Étape de réunion inconnue.');
}
