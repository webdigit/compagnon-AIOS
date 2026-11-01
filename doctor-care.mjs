import { readFile, writeFile, mkdir, rename, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fingerprint } from './decision-format.mjs';

const personalFiles = ['ai-memory/noyau-local.md', 'CLAUDE.md', 'AGENTS.md', 'GEMINI.md'];
async function personalState(directory) {
  return Object.fromEntries(await Promise.all(personalFiles.map(async file => {
    try {
      const location = path.join(directory, file), info = await lstat(location);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 2000000) return [file, { state: 'unreadable' }];
      return [file, { state: 'present', hash: fingerprint(await readFile(location, 'utf8')) }];
    } catch (e) { return [file, { state: e.code === 'ENOENT' ? 'missing' : 'unreadable' }]; }
  })));
}
function reached(version, target) {
  if (![version, target].every(v => /^\d+\.\d+\.\d+$/.test(v || ''))) return false;
  const a = version.split('.').map(BigInt), b = target.split('.').map(BigInt), i = a.findIndex((v, n) => v !== b[n]);
  return i < 0 || a[i] > b[i];
}
export function createDoctorCare(file) {
  let queue = Promise.resolve();
  const transact = operation => {
    const result = queue.then(async () => {
      let data;
      try {
        const info = await lstat(file);
        if (!info.isFile() || info.isSymbolicLink()) throw Error('Dossier de soins non régulier.');
        if (info.size > 20000000) throw Error('Dossier de soins trop volumineux.');
        data = JSON.parse(await readFile(file, 'utf8'));
        if (data.schema !== 1 || !Array.isArray(data.agents) || data.agents.some(a => typeof a.agentPath !== 'string' || !Array.isArray(a.events))) throw Error('Dossier de soins incompatible.');
      } catch (e) { if (e.code !== 'ENOENT') throw e; data = { schema: 1, agents: [] }; }
      const before = JSON.stringify(data), value = await operation(data);
      if (JSON.stringify(data) !== before) {
        await mkdir(path.dirname(file), { recursive: true });
        const temporary = `${file}.${randomUUID()}.tmp`;
        const payload = JSON.stringify(data, null, 2) + '\n';
        if (Buffer.byteLength(payload) > 20000000) throw Error('Dossier de soins trop volumineux.');
        try { await writeFile(temporary, payload, { flag: 'wx', mode: 0o600 }); await rename(temporary, file); }
        finally { await unlink(temporary).catch(() => {}); }
      }
      return value;
    });
    queue = result.catch(() => {}); return result;
  };
  const entry = (data, directory) => {
    let agent = data.agents.find(a => a.agentPath.toLowerCase() === directory.toLowerCase());
    if (!agent) { if (data.agents.length >= 2000) throw Error('Limite de dossiers de soins atteinte.'); agent = { agentPath: directory, events: [], pendingUpdate: null }; data.agents.push(agent); }
    return agent;
  };
  const append = (agent, type, title, details = {}) => {
    const event = { id: randomUUID(), at: new Date().toISOString(), type, title, ...details };
    agent.events.push(event); agent.events = agent.events.slice(-200); return event;
  };
  return {
    beginUpdate: (agent, target) => transact(async data => {
      const care = entry(data, agent.path);
      if (care.pendingUpdate) return false;
      care.pendingUpdate = { target, from: agent.version, startedAt: new Date().toISOString(), personal: await personalState(agent.path), beforeFindings: care.events.findLast(e => e.type === 'check')?.findings || [] };
      append(care, 'update-started', `Mise à jour demandée : ${agent.version || '?'} → ${target}`, { target });
      return true;
    }),
    launchFailed: directory => transact(data => {
      const care = entry(data, directory); care.pendingUpdate = null;
      append(care, 'update-launch-failed', 'Ouverture de la mise à jour échouée — aucun résultat attesté');
    }),
    repairRequested: (directory, proposal, prepared) => transact(data => {
      const care = entry(data, directory);
      append(care, 'repair-requested', prepared ? 'Demande de correctif préparée — non envoyée' : 'Demande de correctif transmise au démarrage du CLI', { finding: proposal.finding, message: proposal.message, revision: proposal.revision });
    }),
    noteAgreement: (directory, text) => transact(data => {
      if (typeof text !== 'string' || !text.trim() || text.length > 4000 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw Error('Décrivez le correctif validé (4 000 caractères maximum).');
      const care = entry(data, directory);
      append(care, 'operator-validation', 'Validation déclarée par l’opérateur — application non attestée', { note: text.trim() });
    }),
    observe: data => transact(async saved => {
      const result = [];
      for (const agent of data.agents) {
        const care = entry(saved, agent.path), audit = data.health.agents.find(a => a.agentPath === agent.path);
        if (!audit) continue;
        const signature = fingerprint(JSON.stringify([agent.version, audit.profile, audit.findings]));
        if (signature !== care.lastCheck) {
          append(care, 'check', 'Contrôle des fichiers', { version: agent.version, findings: audit.findings, checks: audit.checks });
          care.lastCheck = signature;
        }
        const update = care.pendingUpdate;
        if (update && reached(agent.version, update.target)) {
          const after = await personalState(agent.path);
          const personal = personalFiles.map(file => ({ file, status: update.personal[file]?.state !== 'present' ? 'sans référence initiale' : after[file].state === 'missing' ? 'absent après mise à jour' : after[file].state !== 'present' ? 'lecture impossible' : after[file].hash === update.personal[file].hash ? 'inchangé' : 'modifié — à relire' }));
          const beforeIds = new Set((update.beforeFindings || []).map(f => f.id)), afterIds = new Set(audit.findings.map(f => f.id));
          append(care, 'post-update', 'Contrôle après mise à jour', { from: update.from, target: update.target, version: agent.version, findings: audit.findings, checks: audit.checks, personal, newFindings: audit.findings.filter(f => !beforeIds.has(f.id)), noLongerObserved: (update.beforeFindings || []).filter(f => !afterIds.has(f.id)) });
          care.pendingUpdate = null;
        }
        result.push(structuredClone(care));
      }
      return result;
    })
  };
}
