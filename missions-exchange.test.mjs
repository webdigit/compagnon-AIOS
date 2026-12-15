import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { handoffSlug, missionExchanges, parseHandoffFile, readPairExchanges } from './missions-exchange.mjs';

test('le dernier dépôt dit chez qui l’échange attend', () => {
  assert.equal(handoffSlug('Hermès'), 'hermes');
  assert.equal(parseHandoffFile('2026-11-02_124346_10-reponse-lots.md').missionId, '10');
  assert.equal(parseHandoffFile('2026-10-26_150559_D01-demande-decisions.md').missionId, 'D01');
  const exchanges = missionExchanges({
    pilotFiles: [
      { name: '2026-11-01_172510_10-demande-lots.md', head: '# 10 · Demande : lots de plus de 30 jours\n' },
      { name: '2026-10-28_172537_05-revue-essai.md', head: '# Revue ancienne\n' }
    ],
    executorFiles: [
      { name: '2026-11-02_124346_10-reponse-lots.md', head: '# 10 · Réponse : lots prêts\n' },
      { name: '2026-11-02_122719_12-demande-instruction.md', head: '' }
    ]
  });
  const mission10 = exchanges.find(item => item.id === '10');
  assert.equal(mission10.authorSide, 'executor');
  assert.equal(mission10.waitingFor, 'pilot');
  assert.equal(mission10.kindLabel, 'réponse');
  assert.equal(mission10.title, 'lots prêts');
  assert.equal(mission10.atLabel, '2 novembre 2026 à 12 h 43');
  const onlyPilot = missionExchanges({ pilotFiles: [{ name: '2026-11-02_122719_12-demande-instruction.md', head: '# Mission 12 : instruire les décisions\n' }], executorFiles: [] });
  assert.equal(onlyPilot[0].waitingFor, 'executor');
  assert.equal(onlyPilot[0].title, 'instruire les décisions');
  const tied = missionExchanges({
    pilotFiles: [{ name: '2026-11-02_120000_03-demande-sujet.md', head: '# Demande\n' }],
    executorFiles: [{ name: '2026-11-02_120000_03-reponse-sujet.md', head: '# Réponse\n' }]
  });
  assert.equal(tied[0].waitingFor, '');
  assert.match(tied[0].waitingNote, /même heure/);
});

test('les fichiers rangés dans _clos ne sont pas des missions en cours', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-missions-'));
  const pilot = path.join(root, 'Vincent');
  const executor = path.join(root, 'Amandine');
  await mkdir(path.join(pilot, 'handoff', 'amandine', '_clos'), { recursive: true });
  await mkdir(path.join(executor, 'handoff', 'Vincent'), { recursive: true });
  await writeFile(path.join(pilot, 'handoff', 'amandine', '_clos', '2026-10-24_115505_01-demande-close.md'), '# Close\n');
  await writeFile(path.join(pilot, 'handoff', 'amandine', '2026-11-01_172510_10-demande-lots.md'), '# 10 · Demande : lots ouverts\n');
  await writeFile(path.join(executor, 'handoff', 'Vincent', '2026-11-02_124346_10-reponse-lots.md'), '# 10 · Réponse : lots répondus\n');
  const exchanges = await readPairExchanges({ path: pilot }, { path: executor }, 'Amandine');
  assert.deepEqual(exchanges.map(item => item.id), ['10']);
  assert.equal(exchanges[0].waitingFor, 'pilot');
});
