import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from './lib.mjs';
import { acceptDecision } from './decision-receipts.mjs';
import { createTransmissions, createTerminalEngine, CLOSURE_PROMPT } from './transmissions.mjs';

const source = "## En attente d'une décision\n| # | Sujet | Recommandation | Options |\n|---|---|---|---|\n| 1 | Choisir ? | Choisir A pour son délai. | A: Lundi<br>B: Mardi |\n";
const tools = async () => [{ id: 'claude', available: true, supported: true }, { id: 'codex', available: true, supported: true }];

function fakeEngine(id = 'terminal') {
  const sessions = new Map(), starts = [], sends = [];
  return {
    starts, sends, sessions,
    id,
    start: async (agent, kind, message, provider) => { starts.push({ agent, kind, message, provider }); const s = { id: `${id}-${starts.length}`, directory: agent.path, running: true }; sessions.set(s.id, s); return s; },
    send: async (sessionId, message) => { sends.push({ sessionId, message }); },
    findActive: agent => [...sessions.values()].find(s => s.directory === agent.path && s.running) || null,
    session: sessionId => sessions.get(sessionId) || null
  };
}
async function setup({ accepted = true, engine = fakeEngine(), ...options } = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-transmissions-'));
  await mkdir(path.join(directory, 'ai-memory')); await writeFile(path.join(directory, 'ai-memory/report.md'), source);
  const item = parse({ 'report.md': source }).items[0];
  if (accepted) await acceptDecision(directory, item.decisionKey, item.revision);
  const transmissions = createTransmissions({ engines: { terminal: engine }, checkTools: tools, getPreferredTool: () => 'codex', ...options });
  return { directory, agent: { path: directory, name: 'Test' }, item, engine, transmissions, ref: { key: item.decisionKey, revision: item.revision } };
}

test('transmissions : le moteur est choisi par le module (terminal par défaut, autre moteur possible)', async () => {
  const t = await setup();
  const started = await t.transmissions.deliver({ agent: t.agent, kind: 'decision', ref: t.ref });
  assert.equal(started.status, 'started'); assert.equal(t.engine.starts.length, 1);
  assert.equal(t.engine.starts[0].kind, 'decision'); assert.equal(t.engine.starts[0].provider, 'codex');
  const sdk = fakeEngine('sdk'), terminal = fakeEngine();
  const other = await setup({ engine: terminal, engines: { terminal, sdk }, chooseEngine: (_agent, kind) => kind === 'decision' ? 'sdk' : 'terminal' });
  await other.transmissions.deliver({ agent: other.agent, kind: 'decision', ref: other.ref });
  assert.equal(sdk.starts.length, 1); assert.equal(terminal.starts.length, 0);
  const missing = await setup({ chooseEngine: () => 'absent' });
  await assert.rejects(missing.transmissions.deliver({ agent: missing.agent, kind: 'decision', ref: missing.ref }), /Moteur de transmission indisponible/);
});

test('transmissions : le moteur terminal enveloppe TerminalSessions sans rien changer', async () => {
  const writes = [], terminals = { start: async () => ({ id: 's1' }), write: (id, data) => writes.push([id, data]), findRunning: dir => (dir === '/a' ? { id: 's1' } : null), state: id => { if (id !== 's1') throw Error('Session introuvable.'); return { id, running: true }; } };
  const engine = createTerminalEngine(terminals);
  assert.equal(engine.id, 'terminal'); assert.equal(engine.findActive({ path: '/a' }).id, 's1'); assert.equal(engine.session('x'), null);
  terminals.write = (id, data) => writes.push(['patched', id, data]); // wrappers installed later must see the write
  engine.send('s1', 'bonjour');
  assert.deepEqual(writes, [['patched', 's1', 'bonjour']]);
});

test('transmissions : session déjà ouverte → message préparé, sans écriture ni ouverture', async () => {
  const t = await setup();
  t.engine.sessions.set('open', { id: 'open', directory: t.directory, running: true });
  const decision = await t.transmissions.deliver({ agent: t.agent, kind: 'decision', ref: t.ref });
  assert.equal(decision.status, 'prepared'); assert.equal(decision.session.id, 'open');
  const mistake = await t.transmissions.deliver({ agent: t.agent, kind: 'mistake', ref: { sourceId: 'M1', revision: 'a'.repeat(64) } }).catch(e => e);
  assert.ok(mistake instanceof Error); // real prepare refuses an unknown error: no session touched
  const m = await setup({ prepare: { mistake: async () => ({ message: 'Analyse', revision: 'a'.repeat(64) }) } });
  m.engine.sessions.set('open', { id: 'open', directory: m.directory, running: true });
  const prepared = await m.transmissions.deliver({ agent: m.agent, kind: 'mistake', ref: { sourceId: 'M1', revision: 'a'.repeat(64) } });
  assert.equal(prepared.status, 'prepared'); assert.equal(prepared.prepared, true);
  const reply = await t.transmissions.deliver({ agent: t.agent, kind: 'reply', ref: t.ref }).catch(e => e);
  assert.match(reply.message, /accord est déjà enregistré/);
  assert.equal(t.engine.starts.length, 0); assert.equal(t.engine.sends.length, 0);
  assert.equal(m.engine.starts.length, 0); assert.equal(m.engine.sends.length, 0);
});

test('transmissions : une source modifiée est refusée, à l’ouverture comme à l’envoi', async () => {
  const t = await setup();
  t.engine.sessions.set('open', { id: 'open', directory: t.directory, running: true });
  await writeFile(path.join(t.directory, 'ai-memory/report.md'), source.replace('Choisir A', 'Choisir B'));
  await assert.rejects(t.transmissions.send({ kind: 'decision', sessionId: 'open', agent: t.agent, ref: t.ref }), /changé|disparu/);
  await assert.rejects(t.transmissions.deliver({ agent: t.agent, kind: 'decision', ref: t.ref }), /changé|disparu/);
  const r = await setup({ accepted: false });
  r.engine.sessions.set('open', { id: 'open', directory: r.directory, running: true });
  await writeFile(path.join(r.directory, 'ai-memory/report.md'), source.replace('Choisir A', 'Choisir C'));
  await assert.rejects(r.transmissions.send({ kind: 'reply', sessionId: 'open', agent: r.agent, ref: { ...r.ref, text: 'Je choisis A' } }), /changé|Actualisez|disparu/);
  const h = await setup({ prepare: { health: async () => { throw Error('Le constat a changé. Relisez la proposition avant de continuer.'); } } });
  await assert.rejects(h.transmissions.deliver({ agent: h.agent, kind: 'health', ref: { id: 'x', revision: 'b'.repeat(64) } }), /changé/);
  await assert.rejects(h.transmissions.deliver({ agent: h.agent, kind: 'health', ref: { id: 'x' } }), /Prévisualisez/);
  assert.equal(t.engine.sends.length + r.engine.sends.length + h.engine.starts.length, 0);
});

test('transmissions : l’envoi d’un accord écrit le texte construit dans le principal', async () => {
  const t = await setup();
  t.engine.sessions.set('open', { id: 'open', directory: t.directory, running: true });
  const sent = await t.transmissions.send({ kind: 'decision', sessionId: 'open', agent: t.agent, ref: { ...t.ref, text: 'texte forgé par l’interface' } });
  assert.equal(sent.status, 'sent'); assert.equal(t.engine.sends.length, 1);
  const written = t.engine.sends[0].message;
  assert.ok(written.startsWith('\x1b[200~') && written.endsWith('\x1b[201~\r'));
  assert.match(written, /j’accepte la recommandation suivante : Choisir A pour son délai/);
  assert.match(written, /Reçu local : ai-memory\/decisions-operateur-aios\//);
  assert.doesNotMatch(written, /forgé/);
  assert.equal(await readFile(path.join(t.directory, 'ai-memory/report.md'), 'utf8'), source);
  // Another agent's session, a stopped session and an invalid reply are refused.
  t.engine.sessions.set('other', { id: 'other', directory: '/autre', running: true });
  await assert.rejects(t.transmissions.send({ kind: 'decision', sessionId: 'other', agent: t.agent, ref: t.ref }), /autre agent/);
  t.engine.sessions.get('open').running = false;
  await assert.rejects(t.transmissions.send({ kind: 'decision', sessionId: 'open', agent: t.agent, ref: t.ref }), /arrêtée/);
  const r = await setup({ accepted: false });
  r.engine.sessions.set('open', { id: 'open', directory: r.directory, running: true });
  await assert.rejects(r.transmissions.send({ kind: 'reply', sessionId: 'open', agent: r.agent, ref: { ...r.ref, text: 'a\u0007b' } }), /caractères de contrôle/);
  await r.transmissions.send({ kind: 'reply', sessionId: 'open', agent: r.agent, ref: { ...r.ref, text: 'Je choisis\n  l’option B' } });
  assert.equal(r.engine.sends[0].message, 'Je choisis l’option B\r');
  await r.transmissions.send({ kind: 'closure', sessionId: 'open' });
  assert.equal(r.engine.sends[1].message, CLOSURE_PROMPT + '\r');
});

test('transmissions : verrou d’ouverture partagé contre les demandes concurrentes', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const engine = fakeEngine(), slowStart = engine.start;
  engine.start = async (...args) => { await gate; return slowStart(...args); };
  const t = await setup({ engine });
  const first = t.transmissions.deliver({ agent: t.agent, kind: 'decision', ref: t.ref });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(t.transmissions.opening, true);
  await assert.rejects(t.transmissions.deliver({ agent: t.agent, kind: 'reply', ref: t.ref }), /en cours/);
  await assert.rejects(t.transmissions.exclusive('Une ouverture est déjà en cours.', async () => 'ouverture interactive'), /déjà en cours/);
  release();
  assert.equal((await first).status, 'started');
  assert.equal(t.transmissions.opening, false); assert.equal(engine.starts.length, 1);
  assert.equal(await t.transmissions.exclusive('occupé', async () => 'libre'), 'libre');
});

test('transmissions : l’envoi dans le terminal ne passe jamais par le presse-papiers', async () => {
  const code = await readFile(new URL('./transmissions.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /from ['"]electron['"]|require\(['"]electron['"]\)|clipboard\.\w/);
  const panel = await readFile(new URL('./public/terminal-panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /copyDecisionMessage|copyDecisionReply|navigator\.clipboard/);
});

test('transmissions : tous les accords d’un compagnon partent dans un seul message', async () => {
  const many = "## En attente d'une décision\n| # | Sujet | Recommandation | Options |\n|---|---|---|---|\n| 1 | Choisir ? | Choisir A pour son délai. | A: Lundi<br>B: Mardi |\n| 2 | Publier ? | Publier vendredi. | |\n";
  const directory = await mkdtemp(path.join(os.tmpdir(), 'aios-transmissions-'));
  await mkdir(path.join(directory, 'ai-memory')); await writeFile(path.join(directory, 'ai-memory/report.md'), many);
  const items = parse({ 'report.md': many }).items.filter(i => i.decisionKey);
  assert.equal(items.length, 2);
  const engine = fakeEngine(), transmissions = createTransmissions({ engines: { terminal: engine }, checkTools: tools, getPreferredTool: () => 'claude' });
  const agent = { path: directory, name: 'Test' }, ref = { items: items.map(i => ({ key: i.decisionKey, revision: i.revision })) };
  await assert.rejects(transmissions.deliver({ agent, kind: 'decisions', ref }), /Enregistrez votre accord/);
  for (const i of items) await acceptDecision(directory, i.decisionKey, i.revision);
  const done = await transmissions.deliver({ agent, kind: 'decisions', ref });
  assert.equal(done.status, 'started'); assert.equal(done.count, 2); assert.equal(engine.starts.length, 1);
  const message = engine.starts[0].message;
  assert.match(message, /Je suis toutes tes recommandations/);
  assert.match(message, /1\. Point 1 de report\.md \(« Choisir \? »\) : Choisir A pour son délai\./);
  assert.match(message, /2\. Point 2 de report\.md/);
  assert.equal((message.match(/decisions-operateur-aios\//g) || []).length, 2);
  await assert.rejects(transmissions.deliver({ agent, kind: 'decisions', ref }), /terminal est déjà ouvert/);
  await assert.rejects(transmissions.deliver({ agent, kind: 'decisions', ref: { items: [] } }), /Aucun accord/);
});

test('transmissions : chaque compagnon part avec son IA, sans bascule silencieuse', async () => {
  const list = [{ id: 'claude', name: 'Claude CLI', available: true, supported: true }, { id: 'codex', name: 'Codex CLI', available: false, supported: true }, { id: 'gemini', name: 'Gemini (Antigravity)', available: true, supported: true }];
  let own = 'gemini', standard = 'claude';
  const t = await setup({ checkTools: async () => list, getPreferredTool: () => standard, getAgentTool: agent => agent.name === 'Test' ? own : '' });
  await t.transmissions.deliver({ agent: t.agent, kind: 'decision', ref: t.ref });
  assert.equal(t.engine.starts[0].provider, 'gemini');
  assert.equal(await t.transmissions.provider({ path: '/autre', name: 'Autre' }), 'claude');
  own = 'codex'; await assert.rejects(t.transmissions.provider(t.agent), /Codex CLI est l’IA choisie/);
  // Le Responsable qualité ne tourne que sous une IA dont AIOS sait limiter les droits.
  standard = 'gemini'; const quality = { path: '/qualite', quality: true };
  assert.equal(await t.transmissions.provider(quality), 'claude');
  list[0].available = false; await assert.rejects(t.transmissions.provider(quality), /Responsable qualité a besoin/);
});
