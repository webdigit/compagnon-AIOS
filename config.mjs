import { readFile, mkdir, writeFile, rename, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeRound } from './pilot-round.mjs';
import { normalizeMeeting } from './team-meeting.mjs';
import { isSupportedCli } from './cli-tools.mjs';

export function agentDisplayKey(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || directory.includes('\0')) throw Error('Chemin de compagnon invalide.');
  const resolved = path.resolve(directory); return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}
function displayName(value) {
  if (typeof value !== 'string' || value.trim().length > 80 || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw Error('Le nom doit tenir sur une ligne de 80 caractères maximum.');
  return value.trim();
}
function displayNames(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Noms personnalisés invalides.');
  return Object.fromEntries(Object.entries(value).map(([key, name]) => [agentDisplayKey(key), displayName(name)]).filter(([, name]) => name));
}
export function applyAgentDisplayNames(snapshot, names = {}) {
  for (const agent of snapshot.agents) {
    agent.folderName ||= agent.name;
    agent.name = names[agentDisplayKey(agent.path)] || agent.folderName;
  }
  return snapshot;
}
export async function saveAgentDisplayName(file, directory, value, defaults = []) {
  const key = agentDisplayKey(directory), name = displayName(value), current = await loadConfig(file, defaults);
  const names = { ...current.agentDisplayNames };
  if (name) names[key] = name; else delete names[key];
  await writeConfiguration(file, { ...current, agentDisplayNames: names });
  return names;
}

export function normalizeRoots(roots) {
  if (!Array.isArray(roots) || roots.length > 50 || roots.some(r => typeof r !== 'string' || !r.trim() || !path.isAbsolute(r.trim()) || r.includes('\0'))) {
    throw Error('Choisissez au maximum 50 dossiers avec un chemin absolu.');
  }
  const unique = new Map();
  for (const root of roots) {
    const resolved = path.resolve(root.trim());
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (!unique.has(key)) unique.set(key, resolved);
  }
  return [...unique.values()];
}

export async function loadConfig(file, defaults) {
  let config;
  try { config = JSON.parse(await readFile(file, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; config = {}; }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Configuration AIOS invalide.');
  return { ...config, roots: normalizeRoots(config.roots ?? defaults), theme: config.theme === 'light' ? 'light' : 'dark', language: config.language === 'en' ? 'en' : 'fr', agentDisplayNames: displayNames(config.agentDisplayNames), pilotRounds: pilotRounds(config.pilotRounds), teamMeetings: teamMeetings(config.teamMeetings), agentTools: agentTools(config.agentTools) };
}
// L'IA choisie pour un compagnon, dans la configuration d'AIOS. Sans choix, l'outil par défaut s'applique.
function agentTools(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [key, tool] of Object.entries(value)) { try { if (isSupportedCli(tool)) out[agentDisplayKey(key)] = tool; } catch { /* clé illisible : ignorée */ } }
  return out;
}
export const agentTool = (tools, directory) => tools?.[agentDisplayKey(directory)] || '';
export function applyAgentTools(snapshot, tools = {}) {
  for (const agent of snapshot.agents) agent.tool = agentTool(tools, agent.path);
  return snapshot;
}
export async function saveAgentTool(file, directory, tool, defaults = []) {
  const key = agentDisplayKey(directory);
  if (tool !== '' && !isSupportedCli(tool)) throw Error('CLI non pris en charge.');
  const current = await loadConfig(file, defaults), tools = { ...current.agentTools };
  if (tool) tools[key] = tool; else delete tools[key];
  await writeConfiguration(file, { ...current, agentTools: tools });
  return tools;
}
function pilotRounds(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [key, round] of Object.entries(value)) { try { out[agentDisplayKey(key)] = normalizeRound(round); } catch { /* clé illisible : ignorée */ } }
  return out;
}
function teamMeetings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [key, meeting] of Object.entries(value)) { try { out[agentDisplayKey(key)] = normalizeMeeting(meeting); } catch { /* clé illisible : ignorée */ } }
  return out;
}
// Réglage, date et dernière réunion d'équipe d'un pilote, dans la configuration d'AIOS (gabarit 0.53.0).
export async function saveTeamMeeting(file, directory, patch, defaults = []) {
  const key = agentDisplayKey(directory), current = await loadConfig(file, defaults);
  const meetings = { ...current.teamMeetings, [key]: normalizeMeeting({ ...current.teamMeetings[key], ...patch }) };
  await writeConfiguration(file, { ...current, teamMeetings: meetings });
  return meetings;
}
// Réglage et dernière tournée d'un pilote, rangés dans la configuration d'AIOS, jamais chez l'agent.
export async function savePilotRound(file, directory, patch, defaults = []) {
  const key = agentDisplayKey(directory), current = await loadConfig(file, defaults);
  const rounds = { ...current.pilotRounds, [key]: normalizeRound({ ...current.pilotRounds[key], ...patch }) };
  await writeConfiguration(file, { ...current, pilotRounds: rounds });
  return rounds;
}
export function applyPilotRounds(snapshot, rounds = {}) {
  for (const agent of snapshot.agents) if (agent.team) agent.pilotRound = normalizeRound(rounds[agentDisplayKey(agent.path)]);
  return snapshot;
}

export async function saveConfig(file, roots) {
  const normalized = normalizeRoots(roots);
  for (const root of normalized) {
    try { if (!(await stat(root)).isDirectory()) throw Error('pas un dossier'); }
    catch { throw Error(`Dossier absent ou inaccessible : ${root}`); }
  }
  const current = await loadConfig(file, []);
  await writeConfiguration(file, { ...current, roots: normalized });
  return normalized;
}

export async function saveLanguage(file, language, defaults = []) {
  if (!['fr', 'en'].includes(language)) throw Error('Langue non reconnue.');
  const current = await loadConfig(file, defaults);
  await writeConfiguration(file, { ...current, language });
  return language;
}

export async function saveTheme(file, theme, defaults = []) {
  if (!['light', 'dark'].includes(theme)) throw Error('Thème non reconnu.');
  const current = await loadConfig(file, defaults);
  await writeConfiguration(file, { ...current, theme });
  return theme;
}

export async function savePreferredTool(file, preferredTool, defaults = []) {
  if (!isSupportedCli(preferredTool)) throw Error('CLI non pris en charge.');
  const current = await loadConfig(file, defaults);
  await writeConfiguration(file, { ...current, preferredTool });
  return preferredTool;
}

export async function writeConfiguration(file, config) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(config, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    await rename(temp, file);
  } finally { await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
}
