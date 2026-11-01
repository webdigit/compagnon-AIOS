import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, realpath, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { findClaude, terminalCommand, openClaude } from './terminal.mjs';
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
  const executable = path.join(temp, 'claude.cmd'); await writeFile(executable, '@echo off\r\ncd\r\n');
  const command = terminalCommand(dir, executable);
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
  const executable = path.join(temp, 'claude.cmd');
  await writeFile(executable, '@echo off\r\nchcp 65001 >nul\r\necho(%~1\r\n');
  const command = terminalCommand(temp, executable, process.env, UPDATE_PROMPT);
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
