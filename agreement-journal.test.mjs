import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createAgreementJournal, checkPilotAgreements, confirmPilotAgreements } from './agreement-journal.mjs';
import { setPilotMaintenance, readPilotReceipts } from './pilot-maintenance.mjs';
import { acceptDecision, previewDecision } from './decision-receipts.mjs';
import { prepareDecisionReply } from './decision-replies.mjs';
import { pendingMemberUpdates, teamMembersOf } from './member-updates.mjs';
import { discover } from './lib.mjs';

async function team() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aios-accords-')), pilot = path.join(root, 'vincent'), member = path.join(root, 'compta');
  for (const dir of [pilot, member]) await mkdir(path.join(dir, 'ai-memory'), { recursive: true });
  await writeFile(path.join(pilot, 'ai-memory', 'equipe.md'), `## Les membres\n\n| Membre | Projet |\n|---|---|\n| Compta | ${member} |\n`);
  const journalFile = path.join(root, '.local', 'accords.json'), journal = createAgreementJournal(journalFile);
  return { root, pilot, member, journalFile, journal, scan: () => discover([root], { journal }) };
}
const demand = '2026-12-21_131358_U01-demande-mise-a-jour.md';
const pending = (data, pilotPath) => { const pilot = data.agents.find(a => a.path === pilotPath); return pendingMemberUpdates(pilot, teamMembersOf(pilot, data.coordination, p => data.agents.find(a => a.path === p))); };

test('accords au pilote : donnés ici, ils valent ; écrits par un autre, ils attendent une confirmation', async () => {
  const { pilot, member, journal, journalFile, scan } = await team();
  await mkdir(path.join(pilot, 'handoff', 'compta'), { recursive: true });
  await writeFile(path.join(pilot, 'handoff', 'compta', demand), `# U01\n\n[fin de ${demand}]\n`);
  // Un reçu valide de forme, mais qu'AIOS n'a pas enregistré.
  await setPilotMaintenance(await scan(), pilot, [member], 'granted', 'update');
  let data = await scan();
  assert.equal(data.unrecordedAgreements.length, 1);
  assert.equal(data.unrecordedAgreements[0].kind, 'update');
  assert.deepEqual(await pending(data, pilot), []);
  // Une empreinte qui n'est pas celle affichée est refusée.
  await assert.rejects(confirmPilotAgreements(data, journal, [{ ...data.unrecordedAgreements[0], fingerprint: '0'.repeat(64) }]), /a changé/);
  assert.deepEqual(await confirmPilotAgreements(data, journal, data.unrecordedAgreements), { confirmed: 1 });
  data = await scan();
  assert.deepEqual(data.unrecordedAgreements, []);
  assert.equal((await pending(data, pilot)).length, 1);
  // Le journal se relit après redémarrage.
  assert.deepEqual((await discover([path.dirname(pilot)], { journal: createAgreementJournal(journalFile) })).unrecordedAgreements, []);
});

test('accords au pilote : un ancien accord ne revient pas quand le retrait est effacé', async () => {
  const { pilot, member, journal, scan } = await team();
  await setPilotMaintenance(await scan(), pilot, [member], 'granted', 'maintenance', { journal });
  assert.deepEqual((await scan()).unrecordedAgreements, []);
  const old = (await readPilotReceipts(member)).receipts[0];
  await new Promise(r => setTimeout(r, 1100));
  await setPilotMaintenance(await scan(), pilot, [member], 'withdrawn', 'maintenance', { journal });
  assert.deepEqual((await scan()).unrecordedAgreements, []);
  const data = await scan(), agent = data.agents.find(a => a.path === member);
  agent.pilotMaintenance.asMember = old;
  assert.equal((await checkPilotAgreements(data, journal)).length, 1);
});

test('décisions : un reçu inconnu n’est pas repris, une nouvelle acceptation l’est', async () => {
  const { root, member, journal, scan } = await team();
  await writeFile(path.join(member, 'ai-memory', 'report.md'), '## En attente d’une décision\n\n| # | Sujet | Recommandation | Ce qui manque pour trancher |\n|---|---|---|---|\n| 1 | Relancer le client | Envoyer le rappel | Accord |\n');
  const find = async () => (await scan()).agents.find(a => a.path === member).items[0];
  const item = await find();
  await acceptDecision(member, item.decisionKey, item.revision);
  let seen = await find();
  assert.equal(seen.acceptance, null); assert.equal(seen.unrecordedAcceptance, true);
  const preview = await previewDecision(member, item.decisionKey, item.revision, { journal });
  assert.equal(preview.existing, null); assert.equal(preview.unrecorded, true);
  assert.ok(await prepareDecisionReply({ path: member }, item.decisionKey, item.revision, { journal }));
  const accepted = await acceptDecision(member, item.decisionKey, item.revision, { journal });
  seen = await find();
  assert.equal(seen.acceptance.id, accepted.id); assert.equal(seen.unrecordedAcceptance, undefined);
  assert.equal((await readdir(path.join(member, 'ai-memory', 'decisions-operateur-aios'))).length, 2);
  // Le même reçu copié chez un autre agent n'y vaut rien.
  assert.equal(await journal.knows(path.join(root, 'vincent'), accepted), false);
});

test('journal illisible : aucun accord n’est tenu pour enregistré', async () => {
  const { journalFile, member } = await team();
  await mkdir(path.dirname(journalFile), { recursive: true }); await writeFile(journalFile, '{abîmé');
  const journal = createAgreementJournal(journalFile);
  assert.equal(await journal.knows(member, { id: 'x' }), false);
  await journal.recordDecision(member, { id: 'x' });
  assert.equal(await journal.knows(member, { id: 'x' }), true);
  assert.ok(JSON.parse(await readFile(journalFile, 'utf8')).decisions);
});

test('mémoire : un fichier qui est un lien n’est pas lu', { skip: process.platform === 'win32' }, async () => {
  const { root, member, scan } = await team();
  await writeFile(path.join(root, 'prive.txt'), 'contenu privé');
  await symlink(path.join(root, 'prive.txt'), path.join(member, 'ai-memory', 'report.md'));
  const agent = (await scan()).agents.find(a => a.path === member);
  assert.equal(agent.texts['report.md'], undefined);
  assert.ok(agent.issues.some(i => /report\.md : lien/.test(i)));
});
