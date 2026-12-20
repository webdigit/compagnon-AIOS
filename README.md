**English** · [Français](README.fr.md)

# Compagnon AIOS

A local application for supervising agents whose instructions, memory and decisions are kept in folders.

> The interface and the documentation in `docs/` are in French for now. The French version of this page is [`README.fr.md`](README.fr.md).

## Goal

Bring together in one interface the interventions waiting for the operator: capability requests, evaluations, mistakes, rules to review and decision points. The operator should be able to look at the evidence and record a decision without opening each agent separately.

## Principles

- The agents' files remain the source of truth. They stay readable and usable without AIOS.
- AIOS runs on the user's PC, with no hosted platform.
- Claude, Codex or another host works in the agent's folder. AIOS does not need a connection to these applications.
- AIOS does not start any AI reasoning itself. A recorded mission is handled when the host works in the folder concerned.
- Grades and capabilities are tracked per skill, as in Compagnon.
- Decisions are explicit, dated, attributed and traceable. A corrected mistake does not automatically become resolved.
- Concurrent changes and unrecognized files must be flagged; no data may be silently overwritten.

## How the projects fit together

[Compagnon](https://github.com/webdigit/compagnon) provides the seed and its method. Compagnon AIOS provides the management tool. The seed's repository stays independent; none of its files need to change for this framing to apply.

AIOS must be able to select one or more root folders and recognize the instances found in them. Its own folder does not need to be the parent of the agents.

## Documentation (in French)

- [User guide](docs/GUIDE.md)
- [Planned architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Planned interface and features](docs/INTERFACE.md)
- [Signing and Windows blocking](docs/DISTRIBUTION-WINDOWS.md)

**Windows distribution not validated:** the executables currently generated are not signed, and Smart App Control blocks them on the test machine. Do not turn this protection off. Signing with a recognized publisher identity is still needed before delivering to users; the prerequisites and the signature check are described in the guide above.

## Project status

A first read-only prototype is available. It reads existing agents directly and changes none of their files. The write contract remains to be defined.

## Trying the prototype

From the sources, close and restart the application with `npm.cmd start` after an update. **Ouvrir avec Claude CLI** (open with Claude CLI) and **Mettre à jour** (update) now use a built-in terminal, with interactive input, tabs, maximizing, hiding and explicit stop. Claude Code must be installed. AIOS does not change files directly; the Claude session keeps its own permissions. The terminal libraries are installed by `npm.cmd ci`, and its local resources are prepared automatically at startup.

### Windows desktop application

Version 0.3.0, with folder selection, is generated in `dist/v0.3.0-rebuild/Compagnon-AIOS-win32-x64/`. Open `Compagnon-AIOS.exe`. Earlier prototypes stay in their own folders. Close the previous version before starting the new one: AIOS allows only one instance at a time. Keep the whole distribution folder: the executable alone is not enough. Node.js is embedded; no separate installation is needed on the user's machine. This prototype has no installer or distribution signature yet.

To develop from the sources: Node.js 22 or later, `npm ci`, then `npm start`. If npm install scripts are disabled, run `node node_modules/electron/install.js` to download the official engine. `npm run package:win` produces the portable Windows x64 version.

### Browser mode, kept

Open `Demarrer.cmd` or run `npm run start:web`, then go to http://127.0.0.1:4317. This mode requires Node.js installed and a command window left open. Ctrl+C stops the program.

By default, the prototype scans the `Claude` and `Codex` folders of the user profile. In the desktop application, go to **Réglages** (settings) to add, change or remove folders with the Windows picker, then **Enregistrer et relire** (save and reload). The change applies immediately and persists at the next startup. Removing a location does not delete its contents. Cancelling keeps the previous scope. An empty list is allowed; a missing or inaccessible path prevents saving, with an explicit message.

Only AIOS's own configuration is written, never the agents. It lives in `config.local.json`, not versioned, at the root of the project in development, or in the Electron user data folder (`%APPDATA%/compagnon-aios/` on Windows) for the distributed application. Example:

```json
{ "roots": ["C:/path/to/my-agents"] }
```

The view shows a filterable queue, the source files and their modification dates. It rereads the folders every 15 seconds. The roots, data and texts of the agents are neither copied into the repository nor sent to a remote service. Browser mode listens only on the local loopback; the desktop version opens no HTTP server. Electron may create its cache and preferences in its own data folder; the agents' folders are never changed.

Limits: partial extraction of the hot-spot and request tables, and of the M### mistakes; no interpretation of free text, no automatic grade evaluation, no indicator of an active AI session. Rules can be read as source text. An `ai-memory` folder is a candidate, not proof that an agent is active. The diagnostics state the missing files and the limits of the scan.

Browser mode keeps a manual configuration at the root of the project and needs a server restart after a change; the graphical picker is only in the desktop application.

Checks: `npm test` and `npm run test:desktop`. The second checks the view, isolation and the settings flow with a simulated picker and a separate test configuration. No real user setting is changed by this test.

## License

Free use allowed; modification and redistribution forbidden without written consent from WEBDIGIT srl. Details in [LICENSE](LICENSE). The [compagnon](https://github.com/webdigit/compagnon) template remains under CC BY 4.0.
