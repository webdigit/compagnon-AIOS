// Les accords enregistrés par AIOS sur cet ordinateur. Le reçu posé chez un agent reste la trace que
// l'agent lit ; ce journal, rangé avec la configuration d'AIOS, dit lesquels viennent d'un clic fait ici.
// Un reçu absent du journal (autre ordinateur, dossier restauré, écrit par quelqu'un d'autre) ne compte
// pas comme un accord : AIOS le montre et attend une confirmation, sans rien lancer seul.
import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fingerprint } from './decision-format.mjs';

const HASH = /^[a-f0-9]{64}$/;
const place = directory => path.resolve(directory).toLowerCase();
// L'empreinte du contenu du reçu, sans ce qu'AIOS y ajoute à la lecture.
export function receiptFingerprint(receipt) {
  const { receiptFile, kind, ...content } = receipt;
  return fingerprint(JSON.stringify(content));
}

export function createAgreementJournal(file) {
  // Relu à chaque fois : l'application de bureau et l'app Claude partagent ce fichier.
  let writing = Promise.resolve();
  async function load() {
    let data = {};
    try { data = JSON.parse(await readFile(file, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }
    const decisions = {}, pilots = {};
    for (const [key, list] of Object.entries(data?.decisions || {})) if (Array.isArray(list)) decisions[key] = list.filter(h => HASH.test(h));
    for (const [key, hash] of Object.entries(data?.pilots || {})) if (HASH.test(hash)) pilots[key] = hash;
    return { decisions, pilots };
  }
  function change(work) {
    const next = writing.then(async () => {
      const current = await load(); work(current);
      await mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      try { await writeFile(temp, JSON.stringify({ version: 1, ...current }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' }); await rename(temp, file); }
      finally { await unlink(temp).catch(() => {}); }
    });
    writing = next.catch(() => {});
    return next;
  }
  const pilotKey = (memberPath, kind) => `${kind}|${place(memberPath)}`;
  return {
    async knows(agentPath, receipt) { return ((await load()).decisions[place(agentPath)] || []).includes(receiptFingerprint(receipt)); },
    recordDecision: (agentPath, receipt) => change(s => { const list = s.decisions[place(agentPath)] ||= [], hash = receiptFingerprint(receipt); if (!list.includes(hash)) list.push(hash); }),
    // Un seul accord vaut par membre et par sujet, le dernier enregistré : un ancien reçu ne revient pas.
    async knowsPilot(memberPath, kind, receipt) { return (await load()).pilots[pilotKey(memberPath, kind)] === receiptFingerprint(receipt); },
    recordPilot: entries => change(s => { for (const { memberPath, kind, receipt } of entries) s.pilots[pilotKey(memberPath, kind)] = receiptFingerprint(receipt); })
  };
}

const STATES = { maintenance: 'pilotMaintenance', update: 'pilotUpdate', practices: 'pilotPractices' };
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && place(a) === place(b);

// Marque chaque accord « au pilote » d'un parcours (recorded) et rend ceux qui attendent une confirmation :
// accordés, au pilote actuel de l'agent, mais absents du journal.
export async function checkPilotAgreements(data, journal) {
  const waiting = [];
  for (const agent of data.agents) for (const [kind, field] of Object.entries(STATES)) {
    const receipt = agent[field]?.asMember;
    if (!receipt) continue;
    receipt.recorded = await journal.knowsPilot(agent.path, kind, withoutMark(receipt));
    if (receipt.recorded || receipt.status !== 'granted') continue;
    const group = (data.coordination?.groups || []).find(g => same(g.coordinatorPath, receipt.pilotPath) && g.members.some(m => m.status === 'resolved' && same(m.targetPath, agent.path)));
    if (group) waiting.push({ memberPath: agent.path, member: agent.name, pilotPath: group.coordinatorPath, pilot: data.agents.find(a => same(a.path, group.coordinatorPath))?.name || receipt.pilot, kind, at: receipt.at, fingerprint: receiptFingerprint(withoutMark(receipt)) });
  }
  return waiting;
}
const withoutMark = ({ recorded, ...receipt }) => receipt;

// Confirme les accords montrés à l'opérateur, et eux seuls : l'empreinte affichée doit être celle du
// dernier parcours. Rien n'est écrit chez les agents.
export async function confirmPilotAgreements(data, journal, shown) {
  if (!Array.isArray(shown) || !shown.length || shown.length > 500) throw Error('Aucun accord à confirmer.');
  const waiting = await checkPilotAgreements(data, journal), entries = [];
  for (const item of shown) {
    const found = waiting.find(w => w.kind === item?.kind && w.fingerprint === item?.fingerprint && same(w.memberPath, item?.memberPath));
    if (!found) throw Error('Un accord a changé depuis l’affichage. Actualisez avant de confirmer.');
    entries.push({ memberPath: found.memberPath, kind: found.kind, receipt: withoutMark(data.agents.find(a => same(a.path, found.memberPath))[STATES[found.kind]].asMember) });
  }
  await journal.recordPilot(entries);
  return { confirmed: entries.length };
}
