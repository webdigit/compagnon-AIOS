// Le soin demandé par le pilote (demande de JC du 28/12/2026) : quand le Docteur signale un problème « à
// régler » chez un membre au repos, AIOS lui demande une proposition de correctif, au nom de son pilote.
// C'est la demande du bouton « Proposer un correctif avec l'IA » : l'agent propose, l'opérateur dit oui ou non.
// Les réparations simples (plus bas) se font sans attendre, après une copie des fichiers dans le dossier d'AIOS.
// Garde-fous : un constat doit durer, il n'est demandé qu'une fois, et rien ne part sans l'accord
// « maintenance par le pilote » donné sur cet ordinateur.
import { editRules } from './folder-names.mjs';
import path from 'node:path';
import { lstat } from 'node:fs/promises';
import { fingerprint } from './decision-format.mjs';

export const CARE_WAIT_MS = 10 * 60000;        // le constat doit tenir 10 min : un fichier en cours d'écriture ou de synchro n'est pas une panne
export const CARE_QUIET_MS = 7 * 86400000;     // un problème qui revient dans la semaine n'est pas redemandé
export const CARE_RETRY_MS = 60 * 60000;       // un terminal qui ne s'ouvre pas : nouvel essai une heure plus tard
export const CARE_TRIES = 3;

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// Un conflit de rôle dans une paire se tranche par l'opérateur : l'agent ne peut pas le proposer seul.
export const isCareable = finding => finding.severity === 'confirmed' && finding.rule !== 'PAIR_CONFLICT';
// Le numéro de ligne bouge quand le fichier grandit : il ne fait pas un nouveau problème.
export function careKey(finding) {
  const detail = ['DUPLICATE_ID', 'FIELD_FORM'].includes(finding.rule) ? String(finding.detail || '').replace(/ligne \d+/g, 'ligne') : '';
  return `${finding.rule}|${finding.file}|${detail}`;
}

// La mémoire des constats d'un compagnon, tenue dans le dossier de soins : { clé: { seenAt, askedAt?, goneAt?, failures? } }.
export function trackCare(previous, findings, now = Date.now()) {
  const next = {}, before = previous && typeof previous === 'object' ? previous : {}, at = new Date(now).toISOString();
  const recent = entry => entry.askedAt && now - Date.parse(entry.askedAt) < CARE_QUIET_MS;
  const keys = new Set(findings.filter(isCareable).map(careKey));
  for (const key of keys) {
    const entry = before[key];
    if (!entry || (entry.goneAt && !recent(entry))) next[key] = { seenAt: at };
    else { const { goneAt, ...kept } = entry; next[key] = kept; }
  }
  for (const [key, entry] of Object.entries(before)) if (!keys.has(key) && recent(entry)) { const { falseAlarm, ...kept } = entry; next[key] = { ...kept, goneAt: entry.goneAt || at }; }
  return next;
}
export const careDue = (tracked, now = Date.now()) => Object.entries(tracked || {})
  .filter(([, e]) => !e.goneAt && !e.askedAt && now - Date.parse(e.seenAt) >= CARE_WAIT_MS && !(e.retryAt && now < Date.parse(e.retryAt))).map(([key]) => key);

// Le pilote qui peut demander un soin pour ce compagnon : son coordinateur (equipe.md), accord de maintenance
// enregistré ici, réglage actif. Jamais pour lui-même.
export function carePilot(agent, data, active = round => round?.care !== false) {
  const receipt = agent.pilotMaintenance?.asMember;
  if (receipt?.status !== 'granted' || receipt.recorded !== true) return null;
  const group = (data.coordination?.groups || []).find(g => same(g.coordinatorPath, receipt.pilotPath) && g.members.some(m => m.status === 'resolved' && same(m.targetPath, agent.path)));
  const pilot = group && data.agents.find(a => same(a.path, group.coordinatorPath));
  return pilot?.team && !same(pilot.path, agent.path) && active(pilot.pilotRound) ? pilot : null;
}

// ---------- Les fausses alertes (29/12/2026, premier vrai soin chez JC : le fichier « absent » était là).
// Dernière vérification avant d'ouvrir un soin, faite à part du Docteur : un fichier dit absent est cherché sur le disque.
export async function stillMissing(directory, finding) {
  if (finding.rule !== 'FILE_MISSING') return true;
  try { return !(await lstat(path.join(directory, 'ai-memory', ...finding.file.split('/')))).isFile(); } catch (e) { return e.code === 'ENOENT'; }
}
// L'agent qui a tout vérifié et n'a rien trouvé termine par ce mot. La demande le décrit sans l'écrire : son écho ne compte pas.
export const falseAlarmMark = code => `AIOS-FAUSSE-ALERTE-${code}`;
export const falseAlarmRequest = code => `Si, après vérification, tous ces constats sont de fausses alertes et que tu n’attends rien de moi, ajoute une toute dernière ligne faite des mots AIOS, FAUSSE, ALERTE et ${code}, dans cet ordre, reliés par des tirets, sans espace : AIOS classera l’alerte et refermera la session. Au moindre doute, n’écris pas cette ligne.`;
// Ce que l'agent a vérifié : ce constat-là, dans cette version. S'il change, il redevient « à régler ».
export const alarmPrint = (version, f) => fingerprint(JSON.stringify([version || '', f.rule, f.file, f.detail || '', f.evidence || '']));
const screen = output => String(output || '').slice(-60000).replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\r\n]/g, '');
// À chaque lecture, avant le Docteur : les soins où l'agent a écrit ce mot. L'alerte classée, l'interface clôture le soin.
export async function settleFalseAlarms(terminals, doctor) {
  for (const s of terminals.sessions.values()) {
    if (!s.falseAlarm || s.falseAlarm.settled || !screen(s.output).includes(falseAlarmMark(s.falseAlarm.code))) continue;
    await doctor.careFalseAlarm(s.directory, s.falseAlarm.prints); s.falseAlarm.settled = true;
  }
}
// Un constat classé reste visible, « à regarder » : il ne retient plus l'agent à l'infirmerie.
function dismissFalseAlarms(agent, data, tracked) {
  for (const f of (data.health?.agents || []).find(a => a.agentPath === agent.path)?.findings || []) {
    const entry = isCareable(f) && tracked?.[careKey(f)];
    if (!entry?.falseAlarm || entry.falseAlarm !== alarmPrint(agent.version, f)) continue;
    f.severity = 'review'; f.action = 'Rien à faire. L’agent a vérifié et n’a rien trouvé : fausse alerte. Si le constat change, le Docteur le signalera de nouveau.';
  }
}

// Pose agent.pilotCare = { pilot, pilotPath, keys, repair } quand une demande est due, et agent.careAskedAt quand elle est déjà partie.
export function attachPilotCare(data, now = Date.now()) {
  for (const agent of data.agents) {
    const tracked = (data.doctor || []).find(c => same(c.agentPath, agent.path))?.autoCare;
    dismissFalseAlarms(agent, data, tracked);
    agent.careAskedAt = Object.values(tracked || {}).filter(e => e.askedAt && !e.goneAt && !e.falseAlarm).map(e => e.askedAt).sort().at(-1) || null;
    const keys = careDue(tracked, now), pilot = keys.length ? carePilot(agent, data) : null;
    agent.pilotCare = pilot ? { pilot: pilot.name, pilotPath: pilot.path, keys, repair: pilot.pilotRound?.repair !== false } : null;
  }
  return data;
}

// Les réparations simples (accord donné par JC le 28/12/2026) : elles remettent une forme connue, sans rien
// juger. Un module du gabarit absent, une dernière ligne, un champ à forme fixe. Un fichier de mémoire absent
// n'en est pas une : le recréer vide cacherait une perte. Un fichier qui porte aussi un autre problème non plus.
const SAFE_FILE = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*\.md$/;
export function simpleRepairs(findings) {
  const simple = f => SAFE_FILE.test(f.file) && (['END_MARKER', 'FIELD_FORM'].includes(f.rule) || (f.rule === 'FILE_MISSING' && f.file.startsWith('noyau/')));
  const confirmed = findings.filter(f => f.severity === 'confirmed'), mixed = new Set(confirmed.filter(f => !simple(f)).map(f => f.file));
  return confirmed.filter(f => simple(f) && !mixed.has(f.file));
}
// Claude demande d'ordinaire avant chaque écriture : ici personne n'est devant l'écran. La session reçoit donc le
// droit d'écrire les seuls fichiers à réparer, relatifs au dossier du compagnon, et de lire les modules de
// référence. Tout le reste continue de demander. Les autres CLI gardent leurs propres demandes.
export function careArguments(provider, files, referenceDir = '', names = []) {
  if (provider !== 'claude' || !files.length) return [];
  if (files.some(f => !SAFE_FILE.test(f))) throw Error('Fichier à réparer inattendu.');
  const directories = [...names, ...(referenceDir ? [referenceDir] : [])];
  return ['--settings', JSON.stringify({ permissions: { allow: editRules(files, names), ...(directories.length ? { additionalDirectories: directories } : {}) } })];
}
