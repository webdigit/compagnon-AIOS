// Mise à la corbeille du système, pour la suppression d'un compagnon (agent-delete.mjs). Le chemin passe
// par une variable d'environnement ou un argument, jamais dans le texte de la commande.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { host } from './host.js';

const run = promisify(execFile);
export async function moveToTrash(target) {
  if (host.platform === 'win32') {
    const shell = path.join(host.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // AllDialogs : Windows affiche sa propre confirmation, et demande avant tout effacement définitif
    // si ce disque n'a pas de corbeille.
    const script = "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($env:AIOS_TRASH_PATH, 'AllDialogs', 'SendToRecycleBin')";
    try { await run(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { env: { ...host.env, AIOS_TRASH_PATH: target }, timeout: 120000 }); }
    catch (e) { throw Error(/Cancel|annul/i.test(`${e.stderr}`) ? 'Suppression annulée dans la fenêtre de Windows.' : `Mise à la corbeille impossible : ${(e.stderr || e.message).trim().split(/\r?\n/)[0]}`); }
    return;
  }
  if (host.platform === 'darwin') {
    await run('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'tell application "Finder" to delete (POSIX file (item 1 of argv) as alias)', '-e', 'end run', target], { timeout: 60000 });
    return;
  }
  throw Error('La corbeille n’est pas prise en charge sur ce système.');
}
