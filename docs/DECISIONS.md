# Contrat du premier parcours d'acceptation

AIOS lit les recommandations comme des données. Il ne choisit pas à la place de l'opérateur et
n'exécute pas leur contenu. Sources prises en charge : décisions explicitement typées dans les
points chauds, décisions des rapports et lignes `en attente` du registre des demandes/évaluations.
Les erreurs, les attentes et les points de type inconnu n'ont pas d'acceptation implicite.

La source conserve les anciennes colonnes et peut ajouter `Recommandation` et `Portée de l'accord`.
Une recommandation doit être préparée par l'agent ; `non préparée : …` ne permet aucun accord.
Un ancien rapport portant seulement une recommandation reste lisible : l'accord vise ce texte,
sans élargir les autorisations de l'agent. La portée absente est déclarée dans le récapitulatif.

## Enregistrement

Deux IPC distincts : prévisualisation puis confirmation, accessibles uniquement au renderer local
autorisé. Le backend relit lui-même les fichiers de l'agent connu ; le renderer ne peut pas
soumettre un nouveau texte de recommandation ou un chemin arbitraire. Le compte enregistré est
celui du système local, pas une identité fournie par le document.

Le fichier source doit toujours avoir la même empreinte SHA-256 au clic et avant publication du
reçu. Le dossier et les fichiers ne doivent pas être des liens. La mémoire et le répertoire des
reçus doivent se résoudre sous l'agent. Les appels concurrents sur le même agent sont refusés.

Un reçu est créé dans `ai-memory/decisions-operateur-aios/<clé>-<uuid>.json`. Publication après
écriture temporaire exclusive et synchronisation sur disque, par renommage vers un nom unique.
Les anciens fichiers ne sont pas remplacés. Une confirmation répétée retrouve le reçu de la même
décision. Aucun fichier temporaire n'est interprété comme accord.

Schéma `compagnon-aios.operator-decision.v1` : `status: accepted`, `id`, `decisionKey`, `acceptedAt`,
`operator`, `recordedBy: AIOS`, `source` (`file`, `section`, `sectionId`, `line`, `sha256`), `question`,
`recommendation`, `agreementScope`, `operatorResponse: Accepter la recommandation`,
`execution: not-started`. La référence locale ne constitue pas une signature cryptographique ;
la sécurité repose sur les droits du poste et l'accès à son dossier.

L'identité lie la source, sa section, son identifiant et sa ligne exacte ; pour un rapport, elle
inclut aussi l'empreinte du rapport, dont les numéros peuvent être réutilisés d'un run à l'autre.
Les identifiants absents ou répétés rendent l'acceptation indisponible. Au registre, l'identifiant
est la paire date/capacité ; une répétition dans la même section est ambiguë. Le reçu ne migre pas
automatiquement sur une recommandation modifiée.

## Prise en compte

Le dossier des reçus est facultatif ; son absence n'est pas une erreur. Un reçu illisible provoque
un diagnostic et désactive les acceptations jusqu'à clarification. Un accord retrouvé s'affiche
comme enregistré, à prendre en compte. Il ne clôt pas la décision dans la source et n'atteste
d'aucune exécution. Quand l'agent intègre la décision selon le module de graine, sa source est
actualisée et l'élément sort de la liste ; le reçu reste pour la traçabilité.

Le module et son déclencheur sont vérifiés lors de la prévisualisation. Leur absence est annoncée,
sans prétendre que l'agent prendra automatiquement connaissance du reçu. Cette compatibilité sur
disque ne prouve pas le chargement d'instructions collées dans une session Desktop/web existante.
L'utilisateur doit ouvrir une session chargée avec les instructions correspondantes, ou demander
explicitement la lecture du reçu. Aucune migration d'agent réel n'est lancée par ces tests.

Cette version n'offre ni refus, ni changement d'option, ni révocation d'un accord déjà enregistré.
Si un accord doit être corrigé, le signaler explicitement à l'agent avec la référence du reçu ;
ne pas l'effacer et ne pas lui attribuer une exécution supposée. Une future action de correction
dans AIOS devra créer sa propre trace.
