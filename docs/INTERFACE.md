# Espace de travail AIOS — prototype 0.2

## Direction visuelle

Une console de bureau plutôt qu’une page de présentation : navigation persistante, barre système, panneaux délimités, listes compactes, inspecteur latéral et barre d’état. Palette graphite avec accents sauge pour la consultation et ambre pour les lectures partielles. Aucun indicateur ne prétend qu’un agent est connecté ou actif.

L’interface et les fonctions restent identiques en navigateur et dans Electron. Les mises à jour de lecture sans changement des données ne reconstruisent plus les panneaux, pour préserver la navigation et le focus.

## Disponible

- Bureau : dossiers détectés, compteurs factuels, cartes de compagnons et points à suivre.
- Interventions : recherche, filtre de type, priorité visuelle aux décisions explicites et erreurs ouvertes, ouverture du texte source.
- Dossiers : fichiers lus, dates de modification et diagnostics des absences.
- Inspecteur : emplacement, état de lecture, compétences déclarées lorsqu’elles sont reconnues et accès aux fichiers. Sur les petites fenêtres, ces informations restent accessibles dans la vue du compagnon et les fichiers sources.
- Réglages : affichage des répertoires parcourus et limites de détection, sans modification de configuration.

## Emplacements prévus, sans exécution

| Module | Périmètre envisagé |
|---|---|
| Missions | Préparation, affectation, priorités, échéances, résultats |
| Coordination | Équipes, coordinateurs, délégations et responsabilités |
| Apprentissage | Relecture des règles, preuves de compétence, décisions de grades et de capacités |
| Catalogue | Installation depuis GitHub, comparaison de versions et migrations |
| Historique | Décisions, sauvegardes et détection des conflits |

Ces rubriques sont consultables comme aperçu du produit. Le libellé « À venir » apparaît dans la navigation et dans les écrans. Elles n’exécutent aucune action. Leur contenu est une proposition de périmètre, pas un engagement de livraison.

## Invariants

Tous les accès aux dossiers des agents restent en lecture seule. Aucun nouveau canal d’écriture ou commande système n’est ajouté. Les racines existantes sont conservées : aucun dossier Google Drive n’a été choisi ni recherché automatiquement. Les formats non reconnus et les doublons de points entre fichiers restent des limites du prototype.

## Vérification de cette version

Les six tests de lecture passent. Les parcours Bureau, aperçu Missions, filtre des erreurs, visionneuse source et Réglages ont été vérifiés dans Chrome. Le test Electron depuis les sources confirme six cartes, neuf modules et l’isolation du renderer ; une capture locale du rendu a été examinée. L’exécutable portable 0.2.1 est généré, mais son lancement sur ce poste a été refusé par la stratégie de contrôle d’applications Windows. Ce test de distribution reste donc non validé ; aucune protection n’a été modifiée. La version 0.2.0 du bureau était déjà en cours d’exécution lors de cette vérification.
