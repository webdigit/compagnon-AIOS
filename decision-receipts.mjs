import { readFile, readdir, lstat, realpath, mkdir, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { fingerprint } from './decision-format.mjs';
const folder = 'decisions-operateur-aios';
const schema = 'compagnon-aios.operator-decision.v1';
const locks = new Set();
export async function regular(location, directory = false) {
  const info = await lstat(location);
  if (info.isSymbolicLink() || !(directory ? info.isDirectory() : info.isFile())) throw Error('Chemin non régulier : opération refusée.');
  return info;
}
export async function memoryPath(agent) {
  await regular(agent, true); const memory = path.join(agent, 'ai-memory'); await regular(memory, true);
  if (path.dirname(await realpath(memory)).toLowerCase() !== (await realpath(agent)).toLowerCase()) throw Error('Mémoire hors du dossier de l’agent.');
  return memory;
}
export async function readReceipts(agent) {
  const dir = path.join(await memoryPath(agent), folder);
  try { await regular(dir, true); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const result = [];
  const entries = await readdir(dir); if (entries.length > 5000) throw Error('Trop de fichiers de décision à parcourir.');
  for (const name of entries.filter(n => /^[a-f0-9-]+\.json$/.test(n))) {
    const file = path.join(dir, name); if ((await regular(file)).size > 1000000) throw Error('Reçu de décision trop volumineux.');
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (data.schema !== schema || !/^[a-f0-9]{64}$/.test(data.decisionKey) || !data.id || typeof data.operator !== 'string' || !Number.isFinite(Date.parse(data.acceptedAt)) || typeof data.recommendation !== 'string' || !data.recommendation || data.status !== 'accepted' || data.execution !== 'not-started' || !['report.md', 'operational-state.md', 'capabilities.md', 'mistakes.md'].includes(data.source?.file) || !/^[a-f0-9]{64}$/.test(data.source?.sha256 || '') || !data.source?.sectionId) throw Error('Un reçu de décision est illisible ou incompatible.');
    result.push({ ...data, receiptFile: `${folder}/${name}` });
  }
  return result;
}
export async function currentDecision(agent, key, revision) {
  const { parse } = await import('./lib.mjs');
  if (!/^[a-f0-9]{64}$/.test(key || '') || !/^[a-f0-9]{64}$/.test(revision || '')) throw Error('Référence de décision invalide.');
  const memory = await memoryPath(agent);
  const texts = {};
  for (const file of ['operational-state.md', 'report.md', 'capabilities.md', 'mistakes.md']) {
    try { const p = path.join(memory, file); await regular(p); texts[file] = await readFile(p, 'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const item = parse(texts).items.find(i => i.decisionKey === key);
  if (!item || item.revision !== revision) throw Error('La décision a changé ou disparu. Actualisez avant de décider.');
  return item;
}
// Un accord reste valable quand l'agent retouche sa ligne (date, attente, note de suivi) ou réécrit le
// reste de son fichier sans changer la recommandation : même fichier, même section, même identifiant,
// même texte de recommandation. Hors points chauds, la question doit aussi être la même : un rapport
// renouvelé qui réutilise le numéro 1 pour une autre question demande un nouvel accord.
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim() === b.trim();
export function findReceipt(receipts, item) {
  return receipts.find(r => r.decisionKey === item.decisionKey)
    || (item.sourceId && receipts.find(r => r.source?.file === item.file && r.source?.section === item.sourceSection && r.source?.sectionId === item.sourceId && same(r.recommendation, item.recommendation) && (item.file === 'operational-state.md' || same(r.question, item.title))))
    || null;
}
// Les reçus que le journal d'AIOS reconnaît. Sans journal (lecture seule, tests), tous.
export async function recordedReceipts(agent, receipts, journal) {
  if (!journal) return receipts;
  const known = await Promise.all(receipts.map(r => journal.knows(agent, r)));
  return receipts.filter((_, i) => known[i]);
}
export async function previewDecision(agent, key, revision, { journal } = {}) {
  const item = await currentDecision(agent, key, revision), memory = await memoryPath(agent);
  if (item.acceptanceReason || !item.recommendation) throw Error(item.acceptanceReason || 'Recommandation absente.');
  const receipts = await readReceipts(agent);
  let integrationReady = false;
  try {
    await regular(path.join(memory, 'noyau', 'accords-operateur.md'));
    const kernel = await readFile(path.join(memory, 'NOYAU-instructions-projet.md'), 'utf8');
    integrationReady = kernel.includes('noyau/accords-operateur.md') && kernel.includes('decisions-operateur-aios/');
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return { ...item, integrationReady, ...acceptanceOf(await recordedReceipts(agent, receipts, journal), receipts, item) };
}
function acceptanceOf(recorded, receipts, item) {
  const existing = findReceipt(recorded, item);
  return { existing, unrecorded: !existing && !!findReceipt(receipts, item) };
}
export async function acceptDecision(agent, key, revision, { journal } = {}) {
  if (locks.has(agent)) throw Error('Un accord est déjà en cours d’enregistrement pour cet agent.');
  locks.add(agent); let temporary;
  try {
    const item = await previewDecision(agent, key, revision, { journal });
    if (item.existing) return item.existing;
    const memory = await memoryPath(agent), dir = path.join(memory, folder);
    await mkdir(dir, { recursive: true }); await regular(dir, true);
    if (path.dirname(await realpath(dir)).toLowerCase() !== (await realpath(memory)).toLowerCase()) throw Error('Dossier des accords hors de la mémoire.');
    const receipt = { schema, status: 'accepted', id: randomUUID(), decisionKey: key, acceptedAt: new Date().toISOString(), operator: os.userInfo().username, recordedBy: 'AIOS', source: { file: item.file, section: item.sourceSection, sectionId: item.sourceId, line: item.line, sha256: revision }, question: item.title, recommendation: item.recommendation, agreementScope: item.agreementScope || 'Accord sur le texte de la recommandation ; l’agent doit vérifier ses autorisations avant toute exécution.', operatorResponse: 'Accepter la recommandation', execution: 'not-started' };
    temporary = path.join(dir, `.${receipt.id}.tmp`);
    const handle = await open(temporary, 'wx');
    try { await handle.writeFile(JSON.stringify(receipt, null, 2) + '\n', 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await regular(path.join(memory, item.file));
    if (fingerprint(await readFile(path.join(memory, item.file), 'utf8')) !== revision) throw Error('Le fichier a changé pendant l’enregistrement. Actualisez.');
    await journal?.recordDecision(agent, receipt);
    const target = `${key}-${receipt.id}.json`;
    await rename(temporary, path.join(dir, target)); temporary = null;
    return { ...receipt, receiptFile: `${folder}/${target}` };
  } finally { if (temporary) await unlink(temporary).catch(() => {}); locks.delete(agent); }
}
