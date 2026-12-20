[English](README.md) · **Français**

# Compagnon AIOS

Application locale de supervision d’agents dont les instructions, la mémoire et les décisions sont conservées dans des dossiers.

## Objectif

Réunir dans une interface les interventions qui attendent l’opérateur : demandes de capacités, évaluations, erreurs, règles à examiner et points de décision. L’opérateur doit pouvoir consulter les preuves et enregistrer sa décision sans ouvrir séparément chaque agent.

## Principes

- Les fichiers des agents restent la source de vérité. Ils restent lisibles et utilisables sans AIOS.
- AIOS fonctionne sur le PC de l’utilisateur, sans plateforme hébergée.
- Claude, Codex ou un autre hôte travaille dans le dossier de l’agent. AIOS ne nécessite pas de connexion à ces applications.
- AIOS ne lance pas lui-même de raisonnement IA. Une mission enregistrée sera traitée lorsque l’hôte travaillera dans le dossier concerné.
- Les grades et capacités sont suivis par compétence, conformément à Compagnon.
- Les décisions sont explicites, datées, attribuées et traçables. Une erreur corrigée ne devient pas automatiquement résolue.
- Les modifications concurrentes et les fichiers non reconnus doivent être signalés ; aucune donnée ne doit être écrasée silencieusement.

## Organisation des projets

Compagnon fournit la graine et sa méthode. Compagnon AIOS fournit l’outil de gestion. Le dépôt de la graine reste indépendant ; aucune modification de ses fichiers n’est requise pour lire ce cadrage.

AIOS doit pouvoir sélectionner un ou plusieurs répertoires racines et reconnaître les instances qui y sont présentes. Il n’est pas nécessaire que son propre dossier soit le parent des agents.

## Documentation

- [Guide utilisateur](docs/GUIDE.md)
- [Architecture envisagée](docs/ARCHITECTURE.md)
- [Feuille de route](docs/ROADMAP.md)
- [Interface et fonctionnalités envisagées](docs/INTERFACE.md)
- [Signature et blocage Windows](docs/DISTRIBUTION-WINDOWS.md)

**Distribution Windows non validée :** les exécutables générés actuellement ne sont pas signés et Smart App Control les bloque sur le poste de test. Ne pas désactiver cette protection. La signature par une identité d’éditeur reconnue reste nécessaire avant une livraison utilisateur ; les prérequis et le contrôle de signatures sont décrits dans le guide ci-dessus.

## État du projet

Un premier prototype de consultation est disponible. Il lit directement les agents existants et ne modifie aucun de leurs fichiers. Le contrat d’écriture reste à définir.

## Essayer le prototype

Depuis les sources, fermer puis relancer l’application avec `npm.cmd start` après une mise à jour. **Ouvrir avec Claude CLI** et **Mettre à jour** utilisent maintenant un terminal intégré, avec saisie interactive, onglets, agrandissement, masquage et arrêt explicite. Claude Code doit être installé. AIOS ne modifie pas directement les fichiers ; la session Claude conserve ses propres autorisations. Les bibliothèques du terminal sont installées par `npm.cmd ci` et ses ressources locales sont préparées automatiquement au lancement.

### Application de bureau Windows

La version 0.3.0 avec le choix des répertoires est générée dans `dist/v0.3.0-rebuild/Compagnon-AIOS-win32-x64/`. Ouvrir `Compagnon-AIOS.exe`. Les prototypes précédents restent dans leurs dossiers. Fermer la version précédente avant de lancer la nouvelle : AIOS n’autorise qu’une instance à la fois. Conserver tout le dossier de distribution : l’exécutable seul ne suffit pas. Node.js est embarqué ; aucune installation séparée n’est nécessaire sur le poste utilisateur. Ce prototype n’a pas encore d’installateur ni de signature de distribution.

Pour développer depuis les sources : Node.js 22 ou plus récent, `npm ci`, puis `npm start`. Si les scripts d’installation npm sont désactivés, lancer `node node_modules/electron/install.js` pour télécharger le moteur officiel. `npm run package:win` produit la version portable Windows x64.

### Mode navigateur conservé

Ouvrir `Demarrer.cmd` ou lancer `npm run start:web`, puis accéder à http://127.0.0.1:4317. Ce mode requiert Node.js installé et une fenêtre de commande ouverte. Ctrl+C arrête le programme.

Par défaut, le prototype parcourt les dossiers `Claude` et `Codex` du profil utilisateur. Dans l’application de bureau, aller dans **Réglages** pour ajouter, changer ou retirer des dossiers avec le sélecteur Windows, puis **Enregistrer et relire**. Le changement s’applique immédiatement et persiste au prochain démarrage. Retirer un emplacement ne supprime pas son contenu. Annuler conserve le périmètre précédent. Une liste vide est autorisée ; un chemin absent ou inaccessible empêche l’enregistrement avec un message explicite.

Seule la configuration d’AIOS est écrite, jamais les agents. Elle se trouve dans `config.local.json` non versionné à la racine du projet en développement ou dans le dossier de données utilisateur Electron (`%APPDATA%/compagnon-aios/` sur Windows) pour l’application distribuée. Exemple :

```json
{ "roots": ["C:/chemin/vers/mes-agents"] }
```

La vue affiche une file filtrable, les fichiers sources et leurs dates de modification. Elle relit les dossiers toutes les 15 secondes. Les racines, données et textes des agents ne sont ni copiés dans le dépôt ni envoyés à un service distant. Le mode navigateur écoute uniquement sur la boucle locale ; la version de bureau n’ouvre aucun serveur HTTP. Electron peut créer son cache et ses préférences dans son propre dossier de données ; les dossiers des agents ne sont jamais modifiés.

Limites : extraction partielle des tableaux de points chauds et demandes, et des erreurs M### ; pas d’interprétation du texte libre, pas d’évaluation automatique des grades, pas d’indicateur de session IA active. Les règles sont consultables en texte source. Un dossier `ai-memory` est un candidat, pas une preuve qu’un agent est actif. Les diagnostics précisent les fichiers absents et les limites de parcours.

Le mode navigateur conserve une configuration manuelle à la racine du projet et nécessite un redémarrage du serveur après modification ; la sélection graphique est réservée à l’application de bureau.

Vérification : `npm test` et `npm run test:desktop`. Le second vérifie la vue, l’isolation et le parcours de réglages avec un sélecteur simulé et une configuration de test séparée. Aucun réglage utilisateur réel n’est modifié par ce test.

## Licence

Utilisation gratuite autorisée ; modification et redistribution interdites sans accord écrit de WEBDIGIT srl. Détails dans [LICENSE](LICENSE). Le gabarit [compagnon](https://github.com/webdigit/compagnon) reste sous CC BY 4.0.
