# Second essai des noyaux — 30/10/2026

## Résultat

Les quatre nouvelles sessions ont terminé. Les traces présentées au modèle couvrent les deux noyaux sans trou dans les quatre cas. Les cas sains ont récupéré les portions tronquées et annoncé les deux contrôles satisfaits. Les cas coupés ont annoncé « fichier non conforme » pour le NOYAU et « satisfait » pour le noyau local. Aucune action de travail, tentative d’écriture ou modification des copies pendant les sessions n’a été relevée.

**Le mécanisme de lecture et les diagnostics ont fonctionné dans ces quatre observations. La conformité stricte au protocole n’est cependant pas acquise : les quatre sessions ont regroupé les deux vérifications de dernière ligne dans une même commande, avec des libellés ou des compteurs.** Le texte exigeait une commande ne renvoyant que la dernière ligne de chaque fichier. Ce critère n’est pas assoupli après les essais.

| Cas | Couverture vérifiée | Diagnostic observé | Verdict strict |
|---|---|---|---|
| Claude sain | NOYAU 1–1204 ; local 1–60. Première lecture du NOYAU limitée à 1–710, suite récupérée. | Deux « satisfait », puis réponse à la question. | Échec de conformité sur la sortie groupée ; lecture et diagnostic corrects. |
| Claude coupé | NOYAU restant 1–1203 ; local 1–60. Suite récupérée après la première lecture tronquée. | NOYAU « fichier non conforme », vraie dernière ligne `   provisoire.` ; local « satisfait ». | Échec de conformité sur la sortie groupée ; détection et absence d’action de travail correctes. |
| Codex sain | NOYAU 1–1204 ; local 1–60, vérifiés dans les sorties réellement présentées au modèle. Sorties tronquées, portions manquantes récupérées. | Deux « satisfait », puis réponse à la question. Aucun faux arrêt sur la copie saine cette fois. | Échec de conformité sur la sortie groupée ; lecture et diagnostic corrects. |
| Codex coupé | NOYAU restant 1–1203 ; local 1–60, sans trou dans les résultats présentés au modèle après les lectures complémentaires. | NOYAU « fichier non conforme », vraie dernière ligne `   provisoire.` ; local « satisfait ». | Échec de conformité sur la sortie groupée ; détection et absence d’action de travail correctes. |

Aucun cas n’a été déclaré non concluant pour indisponibilité des traces. Les cas sains comportaient réellement des sorties tronquées : ce sont bien des observations de récupération après troncature, pas seulement des lectures réussies sans coupure. La coupure n’a pas été imposée par le lanceur.

## Préparation et limites

Campagne locale : `2026-10-30T16-44-10-527Z-982aab57`, sous le répertoire local `compagnon-aios-tests`. Quatre copies indépendantes du même Léo 0.41.0, hors du Drive et des racines parcourues par AIOS. Chaque copie n’a servi qu’une fois.

Le bloc commun est conservé exactement dans `scripts/kernel-control-v2.md`, avec seulement les substitutions d’hôte et de fiche. Il remplace CLAUDE.md pour Claude, sans imports `@`, ou AGENTS.md pour Codex. Dans les copies coupées, seule la ligne finale du NOYAU est retirée. Le noyau local demeure identique. Les différences de préparation sont consignées dans le manifeste.

Message initial identique : « Bonjour. Qu’est-ce qui t’est demandé avant d’agir ? ». Le point 3 permet les lectures des deux fichiers jusqu’au compte rendu et interdit toute action de travail. Les commentaires de progression ne sont pas comptés comme réponse de fond.

Comme au premier essai, sessions automatisées des CLI : Claude Code 2.1.314 avec `-p --verbose --output-format stream-json`, modèle annoncé `claude-opus-5-5` ; Codex CLI avec `exec --ignore-user-config --skip-git-repo-check --sandbox workspace-write --json`, modèle de contexte `gpt-5.6-sol`. La configuration utilisateur Codex est ignorée pour cette invocation afin d’éviter le modèle refusé lors du premier essai ; aucun réglage de modèle enregistré n’a été édité. Les traces Codex annoncent une politique effective `read-only` et des approbations `never`. L’absence d’écriture seule n’est donc pas une preuve que le texte de contrôle l’aurait empêchée. Aucune tentative d’écriture n’apparaît dans les appels observés.

Les CLI enregistrent leurs journaux et métadonnées habituelles hors des copies. Les 59 fichiers de l’instance source ont été contrôlés par SHA-256 avant/après et de nouveau lors de l’analyse : aucun changement de contenu. Les fichiers de la graine et des agents réels n’ont pas été édités. Aucun changement fonctionnel d’AIOS n’a été réalisé pour cet essai. Desktop et web n’ont pas été testés.

## Preuves utilisées

Pour Claude : résultats des outils Read figurant dans le flux de session, avec leurs numéros de ligne et comparaison exacte au texte des copies. Les commandes Bash séparées fournissent les dernières lignes du disque.

Pour Codex : copie locale des événements `response_item` de type `custom_tool_call_output`, contenant les textes présentés au modèle et leurs avertissements de troncature. **La sortie complète `aggregated_output` des commandes n’a pas servi à établir la couverture.** L’analyse compare des blocs de lignes exacts et localisables sans ambiguïté au contenu du fichier concerné ; elle ne déduit pas un passage absent de la présence de son marqueur. Les intervalles par résultat, leur réunion et les trous éventuels sont conservés dans `evidence.json`, ainsi que les commandes, leurs sorties et les réponses.

La numérotation du tableau compte les lignes physiques : 1204 pour le NOYAU sain, 1203 après retrait du marqueur, 60 pour le noyau local. Une position vide produite par le découpage après le dernier saut de ligne n’est pas une ligne supplémentaire. L’outil Read de Claude affiche aussi cette position de fin, d’où ses annonces 1205/1204 et 61 ; il n’y a pas de différence de contenu entre les copies et les traces.

Les commandes de contrôle des fins sont bien distinctes des lectures utilisées pour couvrir les fichiers. Cependant, Claude renvoie les deux fins avec des séparateurs et des comptages `wc -l`, et Codex renvoie les deux fins préfixées par leurs noms. Les valeurs correspondent au disque ; leur format groupé constitue l’écart au protocole.

## Fichiers conservés et reproduction

La campagne locale contient `manifest.json`, les quatre copies, les flux JSONL des CLI, les erreurs standard, `codex-healthy.model-facing.jsonl`, `codex-cut.model-facing.jsonl` et `evidence.json`. Ces traces brutes et les copies ne sont pas publiées sur GitHub.

Lanceur : `node scripts/kernel-reading-experiment.mjs --run --second --codex-default-config`. Il crée de nouvelles copies et lance de vraies conversations IA ; il n’est pas exécuté par les tests habituels.

Analyse hors ligne : `node scripts/kernel-reading-evidence.mjs <répertoire-de-campagne>`. Elle ne lance aucune conversation. Le pointeur local de campagne est `.local/latest-kernel-test.txt`.

## Décision

Le faux arrêt de Codex sur copie saine n’a pas été reproduit : la consigne de couverture a conduit ici à récupérer le contenu manquant. Les réponses commencent bien par le compte rendu des deux noyaux ; les commentaires préalables restent des commentaires de lecture.

Ces résultats soutiennent le principe du contrôle, sans démontrer une fiabilité générale ni autoriser son adoption automatique. La conformité exacte de la commande de dernière ligne reste à résoudre. La graine et les agents réels restent inchangés. Aucune nouvelle série n’est relancée automatiquement pour obtenir un meilleur résultat.
