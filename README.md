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

Cadrage initial. Aucune application n’est encore implémentée. Le choix technique et le contrat d’écriture doivent être validés par un prototype avant toute modification des mémoires réelles.
