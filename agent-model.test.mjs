import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TEMPLATE, parseModels, withModel, writeModel, readModels, modelArguments, modelRefused, typedByUser, createAgentModels } from './agent-model.mjs';
import { formFindings } from './fields.mjs';

const agent = async (text, name = 'Alice') => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aios-modele-')); await mkdir(path.join(dir, 'ai-memory'));
  if (text !== undefined) await writeFile(path.join(dir, 'ai-memory/modele.md'), text);
  return { path: dir, name, file: path.join(dir, 'ai-memory/modele.md') };
};
const model = (text, id = 'claude') => parseModels(text)[id].model;

test('lecture : tout ce qui n’est pas un nom de modèle net vaut automatique', () => {
  assert.equal(model(''), ''); assert.equal(model(TEMPLATE), ''); assert.equal(model(TEMPLATE, 'gemini'), '');
  assert.equal(model('Claude : opus\nCodex : automatique'), 'opus'); assert.equal(model('Claude : Automatique'), '');
  assert.equal(model('Claude : claude-sonnet-x[1m]'), 'claude-sonnet-x[1m]');
  for (const trap of ['--dangerously-skip-permissions', '-p', 'opus --add-dir /', 'opus; rm -rf ~', 'opus"', '$(id)', '`id`', '%PATH%', 'a&b', 'a|b', "a'b", 'é', 'x'.repeat(81)]) assert.equal(model(`Claude : ${trap}`), '', trap);
  assert.equal(model('Claude : opus\nClaude : haiku'), '', 'deux lignes : aucune ne gagne');
  assert.equal(model('```\nClaude : opus\n```'), '', 'un exemple n’est pas un réglage');
});
test('écriture : seule la ligne change, le reste et les fins de ligne sont rendus tels quels', () => {
  const text = TEMPLATE.replace('Codex : automatique', 'Codex : gpt-a\n\nNote de JC.').replace(/\n/g, '\r\n'), next = withModel(text, 'claude', 'opus');
  assert.equal(next, text.replace('Claude : automatique', 'Claude : opus')); assert.equal(withModel(next, 'claude', ''), text);
  assert.equal(model(withModel('# Libre\n', 'gemini', 'g-1'), 'gemini'), 'g-1'); assert.equal(model(withModel('Claude : a\nClaude : b\n', 'claude', 'c')), 'c');
});
test('refus : retour à automatique avec sa trace, effacée au choix suivant', () => {
  const refused = withModel(withModel('', 'claude', 'vieux-1'), 'claude', '', 'vieux-1', new Date(2026, 11, 27));
  assert.match(refused, /^Claude : automatique$/m); assert.match(refused, /^Remis en automatique : Claude · Modèle : vieux-1 · Le : 27\/12\/2026$/m);
  assert.deepEqual(parseModels(refused).claude.reset, { model: 'vieux-1', date: '27/12/2026' }); assert.equal(parseModels(refused).codex.reset, null);
  assert.match(refused, /\[fin de modele\.md\]\s*$/); assert.deepEqual(formFindings({ 'VERSION.md': { text: 'Version courante : 0.57.0' }, 'modele.md': { text: refused } }, () => []).filter(f => f.file === 'modele.md'), []);
  assert.equal(parseModels(withModel(refused, 'claude', 'opus')).claude.reset, null);
});
test('fichier : créé au premier choix seulement, jamais par un lien, sans reste', async () => {
  const a = await agent(); await writeModel(a.path, 'claude', ''); assert.deepEqual(await readdir(path.dirname(a.file)), []);
  await writeModel(a.path, 'claude', 'opus'); assert.deepEqual(await readdir(path.dirname(a.file)), ['modele.md']); assert.equal((await readModels(a.path)).models.claude.model, 'opus');
  await writeModel(a.path, 'claude', '', { refused: 'haiku', expected: 'haiku' }); assert.equal(model(await readFile(a.file, 'utf8')), 'opus', 'un choix plus récent est gardé');
  await assert.rejects(writeModel(a.path, 'claude', '--help'), /non reconnu/); await assert.rejects(writeModel(a.path, 'autre', 'x'), /non pris en charge/);
  if (process.platform !== 'win32') { const b = await agent(), target = path.join(a.path, 'ailleurs.md'); await writeFile(target, 'intact'); await symlink(target, b.file); await assert.rejects(writeModel(b.path, 'claude', 'opus')); assert.equal(await readFile(target, 'utf8'), 'intact'); }
});
test('lancement : rien en automatique, retour prévu pour Claude', () => {
  assert.deepEqual(modelArguments('codex', ''), []); assert.deepEqual(modelArguments('claude', 'opus'), ['--model', 'opus', '--fallback-model', 'default']); assert.deepEqual(modelArguments('gemini', 'g'), ['--model', 'g']);
});
test('refus reconnu dans l’écran réel des CLI, avec le nom exact seulement', () => {
  // Claude Code 2.1.358, texte coupé et coloré comme dans le terminal.
  assert.equal(modelRefused('claude', 'claude-opus-3-9', '\x1b[2m⎿  Switched to Opus because\x1b[1Cclaude-opus-\r\n   3-9 is not\x1b[0m available'), 'continue');
  assert.equal(modelRefused('claude', 'claude-opus-3-9', "There's an issue with the selected model\r\n(claude-opus-3-9). It may not exist"), 'arret');
  assert.equal(modelRefused('claude', 'opus', 'because claude-opus-3-9 is not available'), '');
  assert.equal(modelRefused('codex', 'gpt-x', "The 'gpt-x' model is not supported when using Codex with a ChatGPT account."), 'arret');
  assert.equal(modelRefused('gemini', 'g-9', 'Error: invalid --model g-9'), 'arret');
  assert.equal(modelRefused('gemini', 'g-9', 'invalid model selection (--model "g-9"): is not recognized as a known model'), 'arret');
  assert.equal(modelRefused('codex', 'gpt-x', 'model gpt-x ready'), '');
  assert.equal(typedByUser('\x1b[1;1R'), false); assert.equal(typedByUser('\x1b[I'), false); assert.equal(typedByUser('a'), true); assert.equal(typedByUser('\r'), true);
});
test('listes : lues chez le CLI, un modèle disparu revient en automatique avant l’ouverture', async () => {
  let calls = 0; const models = createAgentModels({ runCli: async id => { calls++; if (id === 'codex') return 'note\n{"models":[{"slug":"gpt-a","display_name":"A","visibility":"list"},{"slug":"gpt-b","visibility":"hide"}]}'; return 'Fetching available models...\ng-1\tG Un\ng-2   G Deux (High)\n'; } });
  assert.deepEqual((await models.choices('codex')).models.map(m => [m.id, m.hidden]), [['gpt-a', false], ['gpt-b', true]]);
  assert.deepEqual((await models.choices('gemini')).models, [{ id: 'g-1', name: 'G Un' }, { id: 'g-2', name: 'G Deux (High)' }]); await models.choices('codex'); assert.equal(calls, 2);
  const a = await agent('Codex : gpt-a\nGemini : parti-1\n');
  assert.deepEqual(await models.forLaunch(a.path, 'codex'), { model: 'gpt-a' }); const gone = await models.forLaunch(a.path, 'gemini');
  assert.equal(gone.model, ''); assert.match(gone.notice, /parti-1 n’est pas disponible sous Gemini : remis en automatique/); assert.equal((await readModels(a.path)).models.gemini.reset.model, 'parti-1');
  await assert.rejects(models.save([a], 'codex', 'gpt-z'), /pas dans la liste/);
});
test('sans liste ni fichier : l’ouverture n’est jamais bloquée', async () => {
  const models = createAgentModels({ runCli: async () => { throw Error('absent'); } }), a = await agent('Codex : gpt-a\n'), b = await agent();
  assert.deepEqual(await models.forLaunch(a.path, 'codex'), { model: 'gpt-a' }); assert.deepEqual(await models.forLaunch(b.path, 'claude'), { model: '' }); assert.deepEqual(await models.forLaunch('/inexistant', 'claude'), { model: '' });
});
test('équipe : un échec chez l’un n’empêche pas les autres', async () => {
  const models = createAgentModels({ runCli: async () => '' }), a = await agent(), b = { path: '/inexistant', name: 'Bob' }, done = await models.save([a, b], 'claude', 'haiku');
  assert.deepEqual([done.saved.length, done.failed.map(f => f.name)], [1, ['Bob']]); assert.equal(a.models.claude.model, 'haiku'); await assert.rejects(models.save([b], 'claude', 'haiku'));
});

// De vrais terminaux, avec un faux CLI qui refuse le modèle comme Codex.
let pty = null; try { const { default: p } = await import('node-pty'); p.spawn('/bin/true', [], {}); pty = await import('./pty-sessions.mjs'); } catch { /* pas de binaire node-pty sur cette plateforme */ }
const until = async check => { for (let i = 0; i < 200 && !check(); i++) await new Promise(r => setTimeout(r, 25)); assert.ok(check(), 'délai dépassé'); };
test('modèle refusé au lancement : la même demande repart une seule fois en automatique', { skip: !pty || process.platform === 'win32', timeout: 20000 }, async () => {
  const a = await agent('Codex : gpt-vieux\n'), events = [], launched = [], models = createAgentModels({ runCli: async () => '' });
  const sessions = new pty.TerminalSessions(e => events.push(e), async ({ prompt, model }) => { launched.push([prompt, model]); return { executable: '/bin/sh', args: ['-c', `${model ? '' : 'echo "RECU $P";'} echo "The '$M' model is not supported when using Codex"; ${model ? 'exit 1' : 'sleep 30'}`], options: { cwd: a.path, env: { ...process.env, P: prompt, M: 'gpt-vieux' } } }; }, models);
  try {
    const opening = sessions.start(a, 'session', 'ma demande', 'codex'); await assert.rejects(sessions.start(a, 'session', 'double', 'codex'), /s’ouvre déjà/);
    const s = await opening;
    await until(() => sessions.state(s.id).output.includes('RECU ma demande') && events.some(e => e.type === 'model')); await new Promise(r => setTimeout(r, 200));
    assert.deepEqual(launched, [['ma demande', 'gpt-vieux'], ['ma demande', '']]); assert.equal(sessions.state(s.id).running, true); assert.equal(events.some(e => e.type === 'exit'), false);
    assert.match(sessions.state(s.id).notice, /gpt-vieux n’est pas disponible/); assert.match(await readFile(a.file, 'utf8'), /^Codex : automatique$/m);
  } finally { sessions.dispose(); }
});
test('modèle refusé après une saisie : signalé, réglage corrigé, session laissée en place', { skip: !pty || process.platform === 'win32', timeout: 20000 }, async () => {
  const a = await agent('Codex : gpt-vieux\n'), events = []; let launched = 0;
  const sessions = new pty.TerminalSessions(e => events.push(e), async () => { launched++; return { executable: '/bin/sh', args: ['-c', `read x; echo "Unknown model: gpt-vieux"; sleep 30`], options: { cwd: a.path, env: process.env } }; }, createAgentModels({ runCli: async () => '' }));
  try {
    const s = await sessions.start(a, 'session', 'x', 'codex'); sessions.write(s.id, 'ok\r'); await until(() => events.some(e => e.type === 'model'));
    assert.equal(launched, 1); assert.equal(sessions.state(s.id).running, true); assert.equal((await readModels(a.path)).models.codex.model, '');
  } finally { sessions.dispose(); }
});
