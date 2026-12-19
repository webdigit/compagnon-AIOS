import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createAgentDeletion, teamReferences } from './agent-delete.mjs';

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-delete-'));
  const dir = path.join(root, 'Test-Agent');
  await mkdir(path.join(dir, 'ai-memory'), { recursive: true });
  await writeFile(path.join(dir, 'ai-memory', 'README.md'), '# x\n');
  const trashed = [];
  const deletion = createAgentDeletion({ trash: async p => { trashed.push(p); await rm(p, { recursive: true }); }, findRunning: () => false });
  return { root, dir, agent: { name: 'Test', path: dir }, trashed, deletion };
}

test('suppression : code et nom du dossier exigés, code à usage unique, puis corbeille', async () => {
  const { root, dir, agent, trashed, deletion } = await fixture();
  const plan = await deletion.prepare(agent, [root], [agent]);
  assert.match(plan.code, /^\d{4}$/); assert.equal(plan.folder, 'Test-Agent');
  await assert.rejects(deletion.confirm(agent, [root], plan.token, 'Test-Agent', plan.code === '0000' ? '0001' : '0000'), /code recopié/);
  // Un essai raté consomme le code.
  await assert.rejects(deletion.confirm(agent, [root], plan.token, 'Test-Agent', plan.code), /expiré/);
  const again = await deletion.prepare(agent, [root], [agent]);
  await assert.rejects(deletion.confirm(agent, [root], again.token, 'test-agent', again.code), /nom du dossier/);
  const last = await deletion.prepare(agent, [root], [agent]);
  await deletion.confirm(agent, [root], last.token, 'Test-Agent', last.code);
  assert.deepEqual(trashed, [dir]); assert.equal(await lstat(dir).catch(() => null), null);
});

test('suppression : refusée pour un dossier parcouru, hors périmètre, sans mémoire, contenant un compagnon ou avec terminal ouvert', async () => {
  const { root, dir, agent, deletion } = await fixture();
  await assert.rejects(deletion.prepare({ name: 'Racine', path: root }, [root], []), /dossier parcouru/);
  await assert.rejects(deletion.prepare(agent, [path.join(os.tmpdir(), 'ailleurs')], []), /pas dans un dossier parcouru/);
  const plain = path.join(root, 'Simple'); await mkdir(plain);
  await assert.rejects(deletion.prepare({ name: 'Simple', path: plain }, [root], []), /pas un compagnon/);
  await mkdir(path.join(dir, 'Enfant', 'ai-memory'), { recursive: true });
  await assert.rejects(deletion.prepare(agent, [root], []), /autre compagnon/);
  await rm(path.join(dir, 'Enfant'), { recursive: true });
  await mkdir(path.join(dir, 'Clients', 'Petit', 'ai-memory'), { recursive: true });
  await assert.rejects(deletion.prepare(agent, [root], []), /autre compagnon \(Clients.Petit\)/);
  await rm(path.join(dir, 'Clients'), { recursive: true });
  // Les sauvegardes de migration du compagnon lui-même ne sont pas un autre compagnon.
  await mkdir(path.join(dir, '_archive', 'migration', '0.47-vers-0.48', 'ai-memory'), { recursive: true });
  await mkdir(path.join(dir, '_archive', 'ai-memory'), { recursive: true });
  await mkdir(path.join(dir, '_ecran', 'ai-memory'), { recursive: true });
  assert.match((await deletion.prepare(agent, [root], [])).code, /^\d{4}$/);
  const busy = createAgentDeletion({ trash: async () => {}, findRunning: () => true });
  await assert.rejects(busy.prepare(agent, [root], []), /terminal est ouvert/);
});

test('suppression : les équipes qui citent le dossier sont signalées, pas modifiées', () => {
  const agent = { name: 'Test', path: '/r/Test-Agent' };
  const refs = teamReferences(agent, [agent, { name: 'Vincent', path: '/r/Vincent', texts: { 'equipe.md': '| Test-Agent | actif |' } }, { name: 'Autre', path: '/r/Autre', texts: {} }]);
  assert.deepEqual(refs, [{ name: 'Vincent', path: '/r/Vincent', file: 'equipe.md' }]);
});
