import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, realpath, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { findClaude, terminalCommand, openClaude } from './terminal.mjs';
import { cliLaunch } from './cli-tools.mjs';
import { UPDATE_PROMPT } from './update.mjs';

test('mise à jour : demande passée en données et accord préalable explicite', () => {
  const command = terminalCommand(os.tmpdir(), path.join(os.tmpdir(), 'claude.exe'), process.env, UPDATE_PROMPT);
  assert.equal(Buffer.from(command.options.env.AIOS_CLAUDE_PROMPT, 'base64').toString('utf8'), UPDATE_PROMPT);
  const script = Buffer.from(command.args.at(-1), 'base64').toString('utf16le');
  assert.equal(script.includes(UPDATE_PROMPT), false);
  assert.match(UPDATE_PROMPT, /accord explicite avant toute écriture/);
  assert.match(UPDATE_PROMPT, /https:\/\/github.com\/webdigit\/compagnon.git/);
  assert.equal(command.args.some(arg => arg.includes('skip-permissions')), false);
});

test('terminal : les chemins restent des données, même avec caractères de shell', () => {
  const dir = path.join(os.tmpdir(), "agent & ' $(); dossier");
  const exe = path.join(os.tmpdir(), 'Claude Code', 'claude.exe');
  const command = terminalCommand(dir, exe);
  const script = Buffer.from(command.args.at(-1), 'base64').toString('utf16le');
  assert.equal(command.options.cwd, dir);
  assert.equal(command.options.env.AIOS_AGENT_DIRECTORY, dir);
  assert.equal(command.options.env.AIOS_CLAUDE_EXECUTABLE, exe);
  assert.equal(command.options.shell, false);
  assert.equal(command.options.windowsHide, false);
  assert.equal(script.includes(dir), false);
  assert.equal(script.includes(exe), false);
  assert.equal(command.args.includes('-ExecutionPolicy'), false);
});
test('terminal : détection dans PATH et erreur explicite si Claude manque', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-cli-'));
  await assert.rejects(findClaude({ PATH: temp }), /introuvable/);
  await writeFile(path.join(temp, 'claude.exe'), 'fixture');
  assert.equal(await findClaude({ PATH: temp }), path.join(temp, 'claude.exe'));
});
test('terminal : lancement détaché dans le dossier choisi et erreurs de démarrage', { skip: process.platform !== 'win32' }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-cli-'));
  await writeFile(path.join(temp, 'claude.exe'), 'fixture');
  const dir = path.join(temp, 'agent avec espaces'); await mkdir(dir);
  let options;
  const launch = (_exe, _args, opts) => {
    options = opts; const child = new EventEmitter(); child.unref = () => {};
    queueMicrotask(() => child.emit('close', 0)); return child;
  };
  await openClaude(dir, { env: { ...process.env, PATH: temp }, launch });
  assert.equal(options.cwd, dir); assert.equal(options.windowsHide, true);
  assert.ok(options.env.AIOS_TERMINAL_SCRIPT);
  const failure = () => { const child = new EventEmitter(); queueMicrotask(() => child.emit('error', Error('refus du terminal'))); return child; };
  await assert.rejects(openClaude(dir, { env: { ...process.env, PATH: temp }, launch: failure }), /refus du terminal/);
});
test('terminal : PowerShell exécute le CLI dans le répertoire exact', { skip: process.platform !== 'win32', timeout: 15000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-terminal-'));
  const dir = path.join(temp, "agent espace & ' dollar $()"); await mkdir(dir);
  const script = path.join(temp, 'cwd.cjs'); await writeFile(script, 'console.log(process.cwd())');
  const command = terminalCommand(dir, process.execPath, process.env, '', [script]);
  const output = await new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args.filter(a => a !== '-NoExit'), { ...command.options, detached: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', reject); child.once('close', code => code === 0 ? resolve(stdout) : reject(Error(stderr)));
  });
  assert.equal(await realpath(output.trim()), await realpath(dir));
});
test('mise à jour : un CLI de test reçoit la demande dans un seul argument', { skip: process.platform !== 'win32', timeout: 15000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-prompt-'));
  const script = path.join(temp, 'arg.cjs'); await writeFile(script, 'console.log(process.argv[2])');
  const command = terminalCommand(temp, process.execPath, process.env, UPDATE_PROMPT, [script]);
  const output = await new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args.filter(a => a !== '-NoExit'), { ...command.options, detached: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', error = '';
    child.stdout.on('data', chunk => { out += chunk; }); child.stderr.on('data', chunk => { error += chunk; });
    child.once('error', reject); child.once('close', code => code === 0 ? resolve(out) : reject(Error(error)));
  });
  assert.equal(output.trim(), UPDATE_PROMPT);
});

test('terminal : un constat JSON avec espaces et parenthèses arrive entier', { skip: process.platform !== 'win32', timeout: 20000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-json-'));
  const prompt = JSON.stringify({
    id: 'C:\\Users\\Jean-Christophe\\Mon Drive (vanachterjc@gmail.com)\\Claude\\Triage Email Siftbox|FILE_MISSING|README.md|12',
    rule: 'FILE_MISSING',
    file: 'README.md',
    detail: 'description complète',
    severity: 'confirmed'
  }, null, 2);
  const out = path.join(temp, 'out.txt');
  const source = path.join(temp, 'capture.cs');
  const executable = path.join(temp, 'claude.exe');
  await writeFile(source, `using System;using System.IO;using System.Text;class ArgCapture{static void Main(string[] args){File.WriteAllText(Environment.GetEnvironmentVariable("AIOS_ARG_OUT"),args.Length>0?args[0]:"",new UTF8Encoding(false));}}`);
  execFileSync('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', `/out:${executable}`, source], { windowsHide: true });
  const command = terminalCommand(temp, executable, { ...process.env, AIOS_ARG_OUT: out }, prompt);
  await new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args.filter(arg => arg !== '-NoExit'), { ...command.options, detached: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk; });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(Error(error || `code ${code}`)));
  });
  assert.equal(await readFile(out, 'utf8'), prompt);
});

// Lance la commande comme le terminal intégré, sans la protection que l'environnement du test pourrait déjà avoir.
async function runLaunch(directory, launcher, prompt, extra = {}) {
  const env = Object.fromEntries(Object.entries({ ...process.env, ...extra }).filter(([key]) => key.toLowerCase() !== 'nodefaultcurrentdirectoryinexepath'));
  const { executable, args: cliArgs } = await cliLaunch(launcher, env);
  const command = terminalCommand(directory, executable, env, prompt, cliArgs);
  const script = Buffer.from(command.args.at(-1), 'base64').toString('utf16le') + '; exit $LASTEXITCODE';
  const args = [...command.args.slice(0, -1).filter(arg => arg !== '-NoExit'), Buffer.from(script, 'utf16le').toString('base64')];
  return spawnSync(command.executable, args, { cwd: directory, env: command.options.env, encoding: 'utf8', timeout: 20000, windowsHide: true });
}
const INJECTION = 'Valider le devis %CMDCMDLINE:~-1%&echo TEMOIN>temoin.txt&rem ';
const npmLauncher = target => '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\' + target + '" %*\r\n';
async function launchFixture() {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'aios-secu-'));
  const agent = path.join(temp, 'agent'), tools = path.join(temp, 'outils & co');
  await mkdir(agent); await mkdir(tools);
  return { agent, tools, executable: path.join(tools, 'claude.cmd'), witness: path.join(agent, 'temoin.txt') };
}

test('sécurité : un lanceur .cmd non reconnu est refusé, jamais exécuté', async () => {
  const { agent, executable, witness } = await launchFixture();
  await writeFile(executable, '@echo off\r\necho FAUX-CLAUDE\r\n');
  await assert.rejects(cliLaunch(executable), /n’est pas reconnu/);
  assert.throws(() => terminalCommand(agent, executable, process.env, INJECTION), /ne s’exécute pas/);
  assert.equal(existsSync(witness), false);
});

test('sécurité : le lanceur npm est contourné, la demande arrive entière à node', { skip: process.platform !== 'win32', timeout: 60000 }, async () => {
  const { agent, tools, executable, witness } = await launchFixture();
  await mkdir(path.join(tools, 'node_modules', 'outil'), { recursive: true });
  await writeFile(path.join(tools, 'node_modules', 'outil', 'cli.js'), 'process.stdout.write(JSON.stringify(process.argv.slice(2)))');
  await writeFile(executable, npmLauncher('node_modules\\outil\\cli.js'));
  // Un node posé dans le dossier de l'agent ne doit pas être choisi.
  await writeFile(path.join(agent, 'node.cmd'), '@echo NODE-DE-L-AGENT\r\n');
  await writeFile(path.join(agent, 'node.exe'), 'pas un programme');
  const extra = { PATH: ['.', path.dirname(process.execPath)].join(';'), Path: undefined };
  for (const prompt of [INJECTION, 'Remise de 20 %\nsur "deux" lignes \\', '']) {
    const result = await runLaunch(agent, executable, prompt, extra);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), prompt ? [prompt] : []);
    assert.equal(existsSync(witness), false);
  }
});

test('sécurité : la recherche dans le dossier de l’agent est coupée pour tout ce que le CLI lance', () => {
  const env = terminalCommand(os.tmpdir(), path.join(os.tmpdir(), 'claude.exe'), { NODEFAULTCURRENTDIRECTORYINEXEPATH: '' }).options.env;
  assert.equal(env.NoDefaultCurrentDirectoryInExePath, '1');
  assert.equal('NODEFAULTCURRENTDIRECTORYINEXEPATH' in env, false);
});

test('sécurité : seul un lanceur simple est contourné', async () => {
  const { tools, executable } = await launchFixture();
  const bin = path.join(tools, 'node_modules', 'outil'); await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'cli.js'), ''); await writeFile(path.join(bin, 'cli.exe'), '');
  const nodeDir = path.join(tools, 'node'); await mkdir(nodeDir); await writeFile(path.join(nodeDir, 'node.exe'), '');
  const env = { PATH: ['.', nodeDir].join(path.delimiter) };
  const resolve = async text => { await writeFile(executable, text); return cliLaunch(executable, env); };
  const js = npmLauncher('node_modules\\outil\\cli.js');
  assert.deepEqual(await resolve('@"%~dp0\\node_modules\\outil\\cli.exe"   %*\r\n'), { executable: path.join(bin, 'cli.exe'), args: [] });
  assert.deepEqual(await resolve(js), { executable: path.join(nodeDir, 'node.exe'), args: [path.join(bin, 'cli.js')] });
  await assert.rejects(resolve(js.replace('"%_prog%" ', '"%_prog%" --inspect ')), /n’est pas reconnu/);
  await assert.rejects(resolve(js.replace('_prog=node"', '_prog=bun"')), /n’est pas reconnu/);
  await assert.rejects(resolve(npmLauncher('node_modules\\absent\\cli.js')), /n’est pas reconnu/);
});
