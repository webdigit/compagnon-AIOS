# Compagnon AIOS en app Claude installable

Ce dossier fait tourner AIOS comme une **app installée depuis l'app Claude pour ordinateur** (Windows ou macOS), sans exe à signer ni Microsoft Store. L'interface et la logique sont celles d'AIOS : les modules de la racine du dépôt sont regroupés tels quels ; seuls Node et Electron sont remplacés par l'API `desktop` des artifacts Claude (fichiers, commandes, terminal).

La version Electron reste la version principale. Les deux habillages partagent les mêmes réglages (`%APPDATA%\Compagnon-AIOS\config.local.json` sous Windows).

## Installer AIOS depuis son propre compte Claude

Claude n'accorde l'accès complet (fichiers et terminal) qu'à une app publiée **dans votre propre organisation Claude**. Une copie publiée par quelqu'un d'autre s'installe, mais ne peut ni lire vos compagnons ni ouvrir de terminal. Chaque personne publie donc sa copie, une fois :

1. Ouvrez l'app Claude pour ordinateur, dans une session qui peut lire des fichiers (Cowork ou Code) et publier des artifacts.
2. Donnez-lui accès à une copie de ce dépôt, puis demandez :

   > Crée un artifact « Compagnon AIOS » à partir de tous les fichiers du dossier `app-claude/artifact/` (en gardant leurs chemins, `vendor/` compris), puis déclare-lui la capacité `desktop`.

3. Ouvrez l'artifact créé, menu de l'artifact, **Install as app**.
4. Lancez « Compagnon AIOS » depuis vos applications et cliquez sur **Autoriser et démarrer**.

Prérequis sur le poste : Claude CLI, Codex CLI ou Antigravity CLI (Gemini). S'il manque, **Réglages** propose de l'installer : AIOS affiche la commande officielle (`curl -fsSL https://claude.ai/install.sh | bash` sous macOS, `irm https://claude.ai/install.ps1 | iex` sous Windows, et leurs équivalents pour Codex et Antigravity), la lance dans son terminal quand vous cliquez, puis relance la détection. Sous Windows, `curl.exe` et `tar.exe` (présents depuis Windows 10) servent à vérifier les versions et à télécharger le gabarit Compagnon.

## Mettre à jour

L'app vérifie au démarrage si une version plus récente d'AIOS est publiée sur GitHub (étiquettes `vX.Y.Z` du dépôt) et l'affiche en bas de l'écran. Le bouton **Mettre à jour** copie la demande exacte à coller dans une conversation Claude (Cowork ou Code), qui republie l'app. L'app ne télécharge ni n'exécute de code par elle-même. Ce contrôle demande que le dépôt soit public. Sans le bandeau, demandez à Claude, avec une copie à jour du dépôt :

> Mets à jour mon artifact « Compagnon AIOS » avec les fichiers de `app-claude/artifact/`, en gardant le même artifact.

Republier le **même** artifact garde l'app installée. Claude redemande l'accès complet au premier démarrage de chaque nouvelle version.

## Développer

```sh
cd app-claude
npm install
npm run build   # construit artifact/ à partir de public/ et des modules de la racine
npm test        # couche d'adaptation (empreintes, chemins, erreurs)
npm run smoke   # bout en bout dans Chromium, avec une fausse API desktop branchée sur Node (Playwright requis)
```

Après toute modification de `public/` ou des modules de la racine, relancez `npm run build` et commitez `artifact/` avec le reste : c'est ce dossier que les utilisateurs publient.

| Fichier | Rôle |
|---|---|
| `src/main.js` | Démarrage : installation, autorisation, environnement, puis `window.aios` et chargement de `public/` |
| `src/backend.mjs` | Équivalent de `desktop/main.cjs` : les opérations IPC, appelées directement |
| `src/shims/` | `node:fs/promises`, `node:path`, `node:os`, `node:crypto`, `node:child_process`, `node-pty` au-dessus de l'API desktop |
| `src/network.js` | Accès GitHub par `curl` (le réseau de la page est bloqué par les artifacts) |
| `src/folder-picker.js` | Choix d'un dossier (pas de sélecteur natif dans l'API) |
| `src/posix.js` | Lancement des CLI sous macOS et Linux, par le shell de connexion |
| `src/codex-threads.js` | Lecture de la base Codex par Node ou sqlite3 locaux (pas de `node:sqlite` dans la page) |

## Différences avec la version Electron

- Fermer la fenêtre arrête les sessions de terminal sans demander de confirmation.
- Le choix d'un dossier se fait dans une fenêtre propre à AIOS, où l'on peut aussi coller un chemin.
- Les tâches Codex planifiées ne sont lues que si Node ou sqlite3 est installé sur le poste.
- macOS et Linux fonctionnent ici, alors que l'exe Electron ne vise que Windows. Une app lancée depuis le Dock n'a qu'un PATH minimal : AIOS reconstitue celui de l'utilisateur (shell de connexion, `~/.zshrc`) et ajoute les dossiers des installeurs (`~/.local/bin` de l'installeur officiel de Claude, `/opt/homebrew/bin`, `/usr/local/bin`, npm, nvm, bun, volta). **Actualiser** relit ce PATH. Les réglages sont dans `~/Library/Application Support/Compagnon-AIOS/` sous macOS.
