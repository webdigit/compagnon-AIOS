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

## État du projet

Un premier prototype de consultation est disponible. Il lit directement les agents existants et ne modifie aucun de leurs fichiers. Le contrat d’écriture reste à définir.

## Essayer le prototype

Prérequis provisoire : Node.js 22 ou plus récent. Aucune dépendance npm à installer.

Sur Windows, ouvrir `Demarrer.cmd`, puis accéder à http://127.0.0.1:4317 dans le navigateur. Garder la fenêtre de commande ouverte ; Ctrl+C arrête le programme. Autre possibilité : `npm start` depuis ce dossier.

Par défaut, le prototype parcourt les dossiers `Claude` et `Codex` du profil utilisateur. Pour les remplacer, créer un fichier `config.local.json` non versionné :

```json
{ "roots": ["C:/chemin/vers/mes-agents"] }
```

La page affiche une file filtrable, les fichiers sources et leurs dates de modification. Elle relit les dossiers toutes les 15 secondes. Les racines, données et textes des agents ne sont ni copiés dans le dépôt ni envoyés à un service distant. Le programme écoute uniquement sur la boucle locale.

Limites : extraction partielle des tableaux de points chauds et demandes, et des erreurs M### ; pas d’interprétation du texte libre, pas d’évaluation automatique des grades, pas d’indicateur de session IA active. Les règles sont consultables en texte source. Un dossier `ai-memory` est un candidat, pas une preuve qu’un agent est actif. Les diagnostics précisent les fichiers absents et les limites de parcours.

Vérification : `npm test`.
