# Espace de travail AIOS — prototype 0.2

## Direction visuelle

Une console de bureau plutôt qu’une page de présentation : navigation persistante, barre système, panneaux délimités, listes compactes, inspecteur latéral et barre d’état. Palette graphite avec accents sauge pour la consultation et ambre pour les lectures partielles. Aucun indicateur ne prétend qu’un agent est connecté ou actif.

L’interface et les fonctions restent identiques en navigateur et dans Electron. Les mises à jour de lecture sans changement des données ne reconstruisent plus les panneaux, pour préserver la navigation et le focus.

## Disponible

- Bureau : dossiers détectés, compteurs factuels, cartes de compagnons et points à suivre.
- Interventions : recherche, filtre de type, priorité visuelle aux décisions explicites et erreurs ouvertes, ouverture du texte source.
- Fichiers d’un compagnon : fichiers lus, dates de modification et diagnostics des absences, depuis sa fiche ou l’inspecteur (hors menu depuis le 28/12/2026).
- Inspecteur : emplacement, état de lecture, compétences déclarées lorsqu’elles sont reconnues et accès aux fichiers. Sur les petites fenêtres, ces informations restent accessibles dans la vue du compagnon et les fichiers sources.
- Réglages : répertoires parcourus et limites de détection ; depuis la version 0.3, ajout, remplacement et retrait avec enregistrement explicite dans la configuration d’AIOS, uniquement en bureau.

## Emplacements prévus, sans exécution

| Module | Périmètre envisagé |
|---|---|
| Missions | Préparation, affectation, priorités, échéances, résultats |
| Coordination | Équipes, coordinateurs, délégations et responsabilités |
| Apprentissage | Relecture des règles, preuves de compétence, décisions de grades et de capacités |
| Catalogue | Installation depuis GitHub, comparaison de versions et migrations |
| Historique | Décisions, sauvegardes et détection des conflits |

Leur contenu est une proposition de périmètre, pas un engagement de livraison. Depuis le 28/12/2026, Apprentissage, Catalogue et Historique ne figurent plus dans le menu : ils y reviendront s’ils sont développés.

Évolution : Coordination dispose maintenant d’un schéma en lecture seule des équipes déclarées dans `equipe.md`, avec navigation vers les membres reconnus. Seules l’édition et la gestion des délégations restent envisagées pour cette rubrique. Voir le guide utilisateur pour les règles d’association et leurs limites.

## Invariants

Tous les accès aux dossiers des agents restent en lecture seule. Depuis la version 0.3, un canal séparé permet uniquement d’enregistrer les répertoires dans le fichier de configuration propre à AIOS. Aucun dossier Google Drive n’est choisi ni recherché automatiquement : l’utilisateur le sélectionne. Les formats non reconnus et les doublons de points entre fichiers restent des limites du prototype.

## Vérification de cette version

Les six tests de lecture passent. Les parcours Bureau, aperçu Missions, filtre des erreurs, visionneuse source et Réglages ont été vérifiés dans Chrome. Le test Electron depuis les sources confirme six cartes, neuf modules et l’isolation du renderer ; une capture locale du rendu a été examinée. L’exécutable portable 0.2.1 est généré, mais son lancement sur ce poste a été refusé par la stratégie de contrôle d’applications Windows. Ce test de distribution reste donc non validé ; aucune protection n’a été modifiée. La version 0.2.0 du bureau était déjà en cours d’exécution lors de cette vérification.
