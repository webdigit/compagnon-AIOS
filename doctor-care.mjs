import { readFile, writeFile, mkdir, rename, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fingerprint } from './decision-format.mjs';
import { trackCare, CARE_RETRY_MS, CARE_TRIES } from './pilot-care.mjs';
import { trackRecos, RECOS_RETRY_MS, RECOS_REV } from './pilot-recos.mjs';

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
const TEMPLATE_RAW = 'https://raw.githubusercontent.com/webdigit/compagnon/refs/tags';
// fetcher : fetch, ou curl dans l'app Claude (le réseau de la page y est bloqué).
export function createDoctorCare(file, fetcher = globalThis.fetch) {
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
    // Avant une réparation sans opérateur : une copie des fichiers, à l'octet près, dans le dossier d'AIOS, et les
    // modules absents téléchargés à la version du compagnon. Une copie impossible arrête tout.
    async secureRepair(directory, findings, version) {
      const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '');
      const backup = path.join(path.dirname(file), 'soins-archives', `${stamp}-${path.basename(directory).replace(/[^\p{L}\p{N}_-]/gu, '_')}-${randomUUID().slice(0, 8)}`), referenceDir = path.join(backup, 'reference'), references = {};
      for (const name of new Set(findings.filter(f => f.rule !== 'FILE_MISSING').map(f => f.file))) {
        const source = path.join(directory, 'ai-memory', ...name.split('/')), target = path.join(backup, 'avant', ...name.split('/')), info = await lstat(source);
        if (!info.isFile() || info.isSymbolicLink()) throw Error(`${name} n’est pas un fichier ordinaire : réparation refusée.`);
        const content = await readFile(source); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, content, { flag: 'wx' });
        if (Buffer.compare(Buffer.from(await readFile(target)), Buffer.from(content))) throw Error(`Copie de ${name} incomplète : réparation refusée.`);
      }
      for (const name of new Set(findings.filter(f => f.rule === 'FILE_MISSING').map(f => f.file))) {
        try {
          if (!/^\d+\.\d+\.\d+$/.test(version || '')) continue;
          const response = await fetcher(`${TEMPLATE_RAW}/v${version}/template/${name}`, { signal: AbortSignal.timeout(15000) }), text = response.ok ? await response.text() : '';
          if (!text.trimEnd().endsWith(`[fin de ${name.split('/').at(-1)}]`)) continue;
          const target = path.join(referenceDir, ...name.split('/')); await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, text, { encoding: 'utf8', flag: 'wx' }); references[name] = target;
        } catch { /* sans référence, ce fichier attendra l'accord de l'opérateur */ }
      }
      return { backup, referenceDir, references };
    },
    // Le soin demandé au nom du pilote : noté avant l'ouverture, pour ne jamais partir deux fois.
    careRequested: (directory, pilot, proposal) => transact(data => {
      const care = entry(data, directory), tracked = care.autoCare || {};
      if (!proposal.keys.length || proposal.keys.some(key => !tracked[key] || tracked[key].askedAt)) throw Error('Ce soin a déjà été demandé.');
      for (const key of proposal.keys) tracked[key].askedAt = new Date().toISOString();
      append(care, 'pilot-care', proposal.repairs?.length ? `Réparation simple demandée au nom de ${pilot}, copie des fichiers gardée` : `Correctif demandé au nom de ${pilot}, rien n’est écrit sans votre accord`, { pilot, ...(proposal.backup ? { backup: proposal.backup } : {}), asked: proposal.findings, message: proposal.message, revision: proposal.revision });
    }),
    // Le soin demandé par l'opérateur (« Soigner maintenant ») : noté une fois le terminal ouvert, autant de fois qu'il
    // le demande. Le pilote ne redemandera pas ces problèmes.
    careByOperator: (directory, proposal) => transact(data => {
      const care = entry(data, directory), at = new Date().toISOString(); care.autoCare ||= {};
      for (const key of proposal.keys) care.autoCare[key] = { seenAt: at, ...care.autoCare[key], askedAt: at };
      append(care, 'operator-care', proposal.repairs?.length ? 'Soin demandé par l’opérateur, copie des fichiers gardée' : 'Soin demandé par l’opérateur, rien n’est écrit sans votre accord', { ...(proposal.backup ? { backup: proposal.backup } : {}), asked: proposal.findings, message: proposal.message, revision: proposal.revision });
    }),
    // L'agent a vérifié et conclu à une fausse alerte : ces constats, tels quels, ne le retiennent plus à l'infirmerie.
    careFalseAlarm: (directory, prints) => transact(data => {
      const care = entry(data, directory);
      for (const [key, print] of Object.entries(prints)) if (care.autoCare?.[key]) care.autoCare[key].falseAlarm = print;
      append(care, 'care-false-alarm', 'Fausse alerte : l’agent a vérifié, rien n’a été changé');
    }),
    careFailed: (directory, keys) => transact(data => {
      const care = entry(data, directory);
      for (const key of keys) {
        const tracked = care.autoCare?.[key]; if (!tracked) continue;
        tracked.failures = (tracked.failures || 0) + 1;
        if (tracked.failures < CARE_TRIES) { tracked.askedAt = null; tracked.retryAt = new Date(Date.now() + CARE_RETRY_MS).toISOString(); }
      }
      append(care, 'pilot-care-failed', 'Le terminal du soin ne s’est pas ouvert, rien n’a été demandé');
    }),
    // Les recommandations d'entretien demandées au nom du pilote (pilot-recos.mjs) : notées avant l'ouverture, une seule fois.
    recosRequested: (directory, pilot, proposal, backup) => transact(data => {
      const care = entry(data, directory), tracked = care.autoRecos || {};
      if (!proposal.keys.length || proposal.keys.some(key => !tracked[key] || tracked[key].askedAt)) throw Error('Ces recommandations ont déjà été demandées.');
      for (const key of proposal.keys) Object.assign(tracked[key], { askedAt: new Date().toISOString(), rev: RECOS_REV, ...(proposal.wide ? { wide: true } : {}) });
      append(care, 'pilot-recos', `${proposal.wide ? 'Choix courants acceptés' : 'Recommandations d’entretien acceptées'} au nom de ${pilot}, copie des fichiers gardée`, { pilot, backup, asked: proposal.items, message: proposal.message, revision: proposal.revision });
    }),
    recosFailed: (directory, keys) => transact(data => {
      const care = entry(data, directory);
      for (const key of keys) if (care.autoRecos?.[key]) delete care.autoRecos[key].askedAt;
      care.recosRetryAt = new Date(Date.now() + RECOS_RETRY_MS).toISOString();
      append(care, 'pilot-recos-failed', 'Le terminal ne s’est pas ouvert, aucune recommandation n’a été transmise');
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
        care.autoCare = trackCare(care.autoCare, audit.findings);
        const recos = trackRecos(care.autoRecos, agent); care.autoRecos = recos.tracked;
        for (const title of recos.settled) append(care, 'pilot-recos-settled', `Ne t’attend plus : ${title}`);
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
