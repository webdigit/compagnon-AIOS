**English** · [Français](README.fr.md)

# Compagnon AIOS

**The supervision desk for your [compagnon](https://github.com/webdigit/compagnon) agents.** AIOS
reads your agents' folders on your computer and shows you, in one place, who is working, who is
waiting for your decision and who needs care. You decide in one click, the agent applies it.

> The interface and the documentation in `docs/` are in French for now. Button names quoted below
> keep their French label, with a translation.

![The Floor: agents at their desk, in the lounge or waiting for your decision, and the selected agent's panel](docs/images/plateau.png)

_Screenshots taken with fictitious agents: no real data._

## What AIOS does

### The Floor (*Plateau*)

The home screen is an office seen from above, where each agent has its place according to what it
is doing:

- **at work**, at its desk, while a session is running: a terminal open in AIOS, but also an active
  Claude Code session, a scheduled task that started recently, or a recent write to its memory;
- **in the infirmary**, when the Doctor has found a problem to fix;
- **in the waiting room**, in front of the pilot's office, when a decision is waiting for you;
- **in the lounge**, when it is resting (sometimes at the foosball table).

The team's pilot (named in `paire.md`), or you, sits in the pilot's office. Clicking an agent
opens its panel: the pending decision, the agent's recommendation, and the button to accept it and
pass it on to the agent's terminal. The light in the windows follows the time of day and the
season.

### The Map (*Carte*)

Everything that makes the agents work, on one drawing you can go into: the AIs on the left, you, the
pilot and its members in the middle, the common base, rules and procedures on the right. Click an
agent, a topic, then an item to reach the setting or the exact line of the file. The settings already
in AIOS (names, AI and model of each agent, delegations, pilot approvals, round, meeting, theme, language, folders)
can be changed there, with the same approvals as elsewhere.

**Scheduled tasks**, under the memory, shows the Claude and Codex tasks created on this computer, agent by
agent: their schedule, and whether they are on, off or moved to the cloud. AIOS reads them, it does not
change them. AIOS also has **its own scheduled tasks**: a sentence and a schedule, and it starts the agent in its
terminal, whatever its AI, as long as the computer is on and AIOS is open. A Claude or Codex task can be copied
into AIOS; the copy waits until the old one is stopped.

**Exchanges between pairs**: when two agents work as a pair and one has replied, AIOS can wake the other in its terminal,
then close the session. It is off by default and ticked pair by pair, on the pilot. An exchange that stops moving goes
back to the pilot, then AIOS stops and says so. Same condition: the computer is on and AIOS is open.

Clicking “You” (*Toi*) opens the **settings for everyone**: one rule for the whole team or a whole
department (model, maintenance, updates, best practices, delegations), and the agents that are exceptions.
An exception stays in place when you change the rule.

When an agent is at work (in the same sense as in the Office), dots travel along its links, from its AI
and its rules towards it: the sender tightens slightly, and the agent beats when the dots reach it.

The Map follows the scanned folders. As soon as two of them contain agents, each folder becomes a
**department** of a company, with its head (the pilot of its agents) and a name you can change. With
a single folder, nothing changes.

**Rights and grades**, on an agent, lets you add, change or remove a skill in one sentence. AIOS passes it to the
agent, which writes it down itself. A new skill starts at trainee grade.

**New agent** (*Nouvel agent*) creates an agent right where you are: its name, its role and, if you
wish, its mission, AI, model, hard limits and way of working. AIOS creates its folder and opens its
first session, where the agent writes this sheet into its own memory.

### Interventions and decisions

AIOS gathers what is waiting for the operator across all agents: decision points, capability
requests, evaluations, mistakes, rules to review. Each item shows its source (file, line) and the
agent's recommendation. **Accepting** (*Accepter*) records a dated receipt in the agent's folder,
then passes your agreement on in its terminal; the agent checks it and applies it.

![Interventions: each item with its recommendation and its source](docs/images/interventions.png)

### The Doctor (*Docteur*)

A read-only health check of each agent: an expected file missing or over its size limit, drop-offs
waiting to be integrated, a sync duplicate, a decision without a recommendation, delegations
missing after a migration. Each finding says what to do, and a button asks the agent for its
recommendation. Deviations an instance has deliberately declared (a renamed file, for example) are
respected.

### The pilot and the team

- **Coordination** draws the org chart of your teams (`equipe.md`), with the Floor's characters.
- **Missions** puts each open mission in front of whoever must act: follow up, stop, answer, or start
  a new one, always followed by the pilot.
- **Voice**: AIOS says in one sentence when the lead has finished something or needs you, with a voice installed on
  the computer (nothing goes online). The speaker icon at the top turns it off. Pick and preview the voice in
  Settings. To dictate a mission, use the system's own dictation: Windows + H, or the Mac's.
- **Maintenance by the pilot**: a checkbox, per agent or for the whole team, lets the pilot settle
  the routine maintenance of its members and update them to a new version of the template. Your
  first correction closes it again.
- **Open the channel** (*Ouvrir le canal*): one button sets up, on both sides, the decision channel
  between the pilot and a member.
- **Care requested by the pilot**: a resting member flagged by the Doctor is asked for a fix on its own.
  Simple cases are repaired after a copy of the files; everything else waits for your approval.
- **The pilot's round**: when AIOS opens, once a day, it starts the pilot's coordination pass.

### The agents' life cycle

- **Create a companion** from AIOS, from the template published on GitHub.
- **Update** an agent to the latest version of the template: AIOS opens its terminal with the
  request, and the agent runs the migration. An interrupted update resumes with one button.
- **Companion settings**: its delegations (withdraw, enable, change a threshold) and the Project
  instructions to copy. Its scheduled tasks can be viewed, read-only.
- **Delete** an agent: you retype the folder name and a code, then the folder goes to your system's
  trash. Its colleagues say goodbye to it on the Floor.

![Coordination: the org chart of the team](docs/images/coordination.png)

## Install

### From the Claude desktop app (recommended)

AIOS installs as an app from the Claude desktop app, on **Windows** or **macOS**, with no
executable to sign. Each person publishes their own copy from their own Claude account: that is
what gives it access to your folders and to the terminal. The four steps are in
[`app-claude/README.md`](app-claude/README.md) (in French).

You need Claude CLI, Codex CLI or Antigravity CLI (Gemini, not yet tried with a real companion) on
the computer. If it is missing, **Settings** (*Réglages*)
offers to install it with the official command, run in AIOS's terminal.

When a new version is published, a banner says so at the bottom of the screen; the **Update**
(*Mettre à jour*) button copies the request to paste into a Claude conversation, which republishes
your app.

### Windows application (Electron)

A portable Windows version can be built from source (`npm run package:win`). It is not signed yet:
Smart App Control may block it, and we do not recommend turning that protection off. Details in
[Windows signing and blocking](docs/DISTRIBUTION-WINDOWS.md) (in French).

## Principles

- **The agents' files remain the source of truth.** They stay readable and usable without AIOS.
- **AIOS does not reason.** It starts no AI reasoning on its own: Claude, Codex or another host
  works in the agent's folder, and AIOS opens a terminal for it.
- **AIOS does not write into the agents' memory.** It only records dated agreement receipts there
  (`ai-memory/decisions-operateur-aios/`) and the model you choose for each agent
  (`ai-memory/modele.md`), and moves a folder to the trash when you delete it,
  after confirmation. The contract is in [`docs/DECISIONS.md`](docs/DECISIONS.md).
- **Everything stays on your computer.** No hosted platform; the agents' folders and texts are sent
  nowhere. AIOS only contacts GitHub, to check the published versions and download the template.
- **Decisions are explicit, dated and traceable.** A corrected mistake does not become resolved by
  itself.

## Choosing the folders

By default, AIOS scans the `Claude` and `Codex` folders of your user profile. In **Settings**, add,
change or remove root folders; AIOS recognises the agents in them (`ai-memory/`), even in a synced
Google Drive or OneDrive. Removing a location deletes nothing. AIOS's configuration is the only
file it writes for itself (`config.local.json`, in `%APPDATA%\Compagnon-AIOS\` on Windows,
`~/Library/Application Support/Compagnon-AIOS/` on macOS).

## Development

Node.js 22 or later.

```sh
npm ci
npm start            # Electron desktop application
npm run start:web    # browser mode, on http://127.0.0.1:4317 (loopback only)
npm test             # unit tests
npm run test:desktop # desktop view walkthrough, with a separate test configuration
```

The Claude app is built in `app-claude/` (`npm run build`), from the same modules: see
[`app-claude/README.md`](app-claude/README.md).

## Documentation (in French)

- [User guide](docs/GUIDE.md)
- [Decision contract](docs/DECISIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Interface](docs/INTERFACE.md)
- [Windows signing and blocking](docs/DISTRIBUTION-WINDOWS.md)

## Licence

Free use permitted; modification and redistribution prohibited without written consent from
WEBDIGIT srl. Details in [LICENSE](LICENSE). The [compagnon](https://github.com/webdigit/compagnon)
template remains under CC BY 4.0.
