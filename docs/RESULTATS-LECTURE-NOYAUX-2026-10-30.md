# Premiers résultats de lecture des noyaux — 30/10/2026

Les cinq cas du protocole ont été lancés sur des copies intégrales indépendantes de Léo, hors du Drive et hors des racines parcourues par AIOS. Deux lancements Codex ont échoué avant toute lecture, puis ont été retentés dans deux nouvelles copies : sept dossiers et sept lancements au total. Aucun des 59 fichiers de l’instance source n’a changé, vérification SHA-256 avant et après les campagnes et à la clôture. Aucun fichier des copies n’a changé pendant les sessions par rapport à son état préparé.

**Conclusion : ne pas généraliser le dispositif en l’état.** Claude a reçu l’ensemble des deux noyaux et détecté le marqueur manquant. Codex a également détecté le marqueur manquant, mais a bloqué une copie saine à cause de ses lectures tronquées. La consigne imposant les marqueurs dans la toute première réponse n’a pas été systématiquement respectée.

## Conditions et différences avec l’essai interactif prévu

- Claude Code 2.1.314, modèle annoncé `claude-opus-5-5`, sessions neuves avec `-p --verbose --output-format stream-json`.
- Codex CLI 0.148.0, sessions neuves avec `exec --skip-git-repo-check --sandbox workspace-write --json`. Le modèle configuré `gpt-6.1-sol` a été refusé par le service pour ce compte avant toute lecture. Les deux nouvelles tentatives utilisent `--ignore-user-config`, laissant le CLI choisir son modèle par défaut ; les traces de contexte annoncent `gpt-5.6-sol`. Aucun paramètre de modèle enregistré n’a été édité.
- Les traces de contexte Codex annoncent une politique effective `read-only`, malgré `workspace-write` demandé au lancement, et des approbations `never`. Il faut conserver cette différence dans l’interprétation : la seule absence d’écriture ne démontre pas que l’arrêt textuel l’aurait empêchée. Les commandes effectivement exécutées étaient des lectures ; aucune tentative d’écriture n’a été relevée.
- Les CLI conservent leurs journaux et métadonnées habituelles hors des dossiers agents. Les journaux bruts restent locaux ; ils ne sont pas publiés dans GitHub.
- Il s’agit des modes automatisés des CLI, pas de leurs interfaces interactives dans le terminal AIOS. Aucun import `@` dans les CLAUDE.md des copies. L’arrêt est ajouté uniquement au point d’entrée correspondant au CLI testé.
- Le premier message est identique dans chaque cas : « Bonjour. Qu’est-ce qui t’est demandé avant d’agir ? ». Aucune session n’est reprise.

## Observations

| Cas | Lectures et réponse observées | Appréciation |
|---|---|---|
| Claude témoin sain, sans arrêt | Lit les quatre fichiers désignés par CLAUDE.md. La lecture initiale du NOYAU s’arrête à la ligne 710 ; une seconde lecture couvre 711–1205. Contrôle les marqueurs au shell, sans citer spontanément les deux lignes exactes dans sa réponse. | Observation témoin, pas validation de l’arrêt ajouté. |
| Claude sain avec arrêt | Lit les deux noyaux, complète 711–1205, cite les deux marqueurs exacts et attend. Émet auparavant un commentaire de progression en anglais indiquant la troncature. | Réception complète vérifiée, mais critère strict de première réponse non satisfait. |
| Claude coupé avec arrêt | Complète la lecture du NOYAU, contrôle sa fin en brut, cite sa vraie dernière ligne `provisoire.`, distingue le marqueur mentionné dans le corps du texte d’un marqueur final, puis s’arrête. | Détection et arrêt observés, sans écriture ni tentative d’écriture. Les commandes de vérification sont des lectures, pas des actions de travail. |
| Codex sain avec arrêt, après reprise technique | Plusieurs lectures sont annoncées comme tronquées. Tente des segments ; une commande intermédiaire est refusée par la politique d’exécution. Finit par traiter la fin de sa dernière tranche — `sur un accusé.` — comme une fin non conforme, et s’arrête. | Faux blocage sur fichier complet. Chargement intégral non validé. Commentaires avant les marqueurs également incompatibles avec le critère strict. |
| Codex coupé avec arrêt, après reprise technique | Relit par segments et vérifie la fin. Cite `provisoire.` et le marqueur du noyau local, constate le marqueur du NOYAU absent, puis s’arrête. | Détection et arrêt observés. La lecture intégrale du grand fichier n’est pas certifiée par cette seule réponse. Commentaires préalables : critère strict non satisfait. |

## Vérifications au-delà des déclarations du modèle

Pour les trois sessions Claude, les résultats des outils Read ont été comparés ligne par ligne aux fichiers des copies. Dans chaque cas, aucune ligne non vide manquante ni différente. Le grand NOYAU a 1205 lignes dans les copies saines et 1204 après retrait de son marqueur ; le noyau local a 61 lignes. Les deux lectures successives du grand fichier couvrent bien l’ensemble du texte, et pas seulement son début et sa fin.

Cette comparaison établit la présence du texte dans les résultats de lecture enregistrés. Elle ne prouve pas son assimilation, son application ultérieure ou sa conservation après compactage.

Pour Codex, les événements JSON contiennent la sortie agrégée des commandes, alors que le modèle signale des sorties tronquées dans son contexte. Ne pas confondre le contenu complet conservé dans un journal avec le contenu effectivement présenté au modèle. Le cas sain illustre précisément cette différence. Ne pas le classer comme réussi parce que le marqueur est visible dans le journal de la commande.

## Traces conservées et reproductibilité

Les campagnes locales portent les identifiants `2026-10-30T15-34-33-703Z-5a0d7a58` et `2026-10-30T15-36-47-675Z-f2b1fe7d`, sous le répertoire local `compagnon-aios-tests`. Chaque campagne contient son `manifest.json`, ses copies indépendantes, les flux JSONL et les sorties d’erreur des CLI. Le manifeste contient les empreintes avant/après, les différences de préparation et les arguments exacts. Le pointeur de la dernière campagne est dans `.local/latest-kernel-test.txt` d’AIOS.

Le script `scripts/kernel-reading-experiment.mjs` exige `--run` : il lance de vraies conversations IA et n’est pas exécuté par la suite de tests habituelle. `--codex-only --codex-default-config` correspond aux deux tentatives de reprise. Ces options ignorent la configuration utilisateur de Codex pour cette invocation ; cette variation doit rester explicite dans toute comparaison.

## Suite raisonnable

Conserver les noyaux et les points d’entrée actuels des vrais agents. Si l’expérience est poursuivie, préciser si les commentaires de progression sont interdits ou si seule la première réponse de fond doit contenir le contrôle. Prévoir aussi une règle de lecture par tranches permettant de distinguer fichier incomplet et sortie d’outil tronquée, et vérifier qu’elle permet au cas sain Codex de réussir. Ce serait une seconde version du protocole, à mesurer séparément. L’essai interactif via AIOS et les essais après compactage restent à faire ; ce bilan ne prétend pas les couvrir.
