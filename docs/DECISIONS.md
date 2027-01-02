# Contrat du premier parcours d'acceptation

AIOS lit les recommandations comme des données. Il ne choisit pas à la place de l'opérateur et
n'exécute pas leur contenu. Sources prises en charge : décisions explicitement typées dans les
points chauds, décisions des rapports et lignes `en attente` du registre des demandes/évaluations.
Les erreurs, les attentes et les points de type inconnu n'ont pas d'acceptation implicite.

Le format compagnon 0.42 ajoute uniquement `Recommandation` après `Depuis` dans les points chauds ;
elle reste facultative pour les instances non migrées. Le rapport garde sa colonne existante.
`sans objet` et toute valeur commençant par `aucune`, sans distinction de casse, sont affichés avec
leur motif mais ne permettent aucun accord. L'ancien libellé `non préparée : …` reste refusé.
La lecture se fait par nom de colonne, sans déduire une recommandation de sa position.

`Portée de l'accord` ne fait pas partie de ce gabarit : AIOS conserve seulement sa lecture comme
extension facultative des fichiers qui la portent déjà. Aucun champ de ce nom n'est attendu ou
signalé manquant. L'accord vise la recommandation affichée, sans élargir les autorisations.

## L'autre fichier qu'AIOS écrit chez un agent : `modele.md`

Hors reçus d'accord, AIOS n'écrit qu'un fichier dans la mémoire d'un agent : `ai-memory/modele.md`
(gabarit 0.57.0, FORMAT section 5ter). Il ne contient que le réglage de l'opérateur, une ligne par IA
(`Claude : automatique`), et rien de ce que l'agent apprend ou décide. L'écrire au clic évite
d'ouvrir une session IA pour changer un mot.

- Écrit seulement quand l'opérateur choisit dans AIOS, ou quand l'IA refuse le modèle choisi : la
  ligne revient alors à `automatique`, avec sa trace. Rien n'est créé tant que tout est automatique.
- AIOS ne touche qu'aux lignes de l'IA concernée ; le reste du fichier est rendu tel quel. Même garde
  que pour les reçus : pas de lien, chemin résolu sous l'agent, écriture par fichier temporaire.
- La valeur lue est une donnée. Un nom qui n'a pas la forme d'un nom de modèle (espace, option,
  caractère de shell) vaut `automatique` et n'arrive jamais au lancement (`agent-model.mjs`).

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

AIOS tient aussi un journal local des accords donnés sur cet ordinateur (`accords-aios.json`, à côté
de sa configuration ; `agreement-journal.mjs`). Un reçu absent de ce journal n'est pas traité comme un
accord : la recommandation reste à accepter, et aucune session ne part seule sur un accord donné au
pilote tant que l'opérateur ne l'a pas confirmé. C'est le cas une fois après la mise à jour d'AIOS, et
sur chaque nouvel ordinateur. Le journal ne change pas ce que l'agent lit dans son propre dossier.

L'identité lie la source, sa section, son identifiant et sa ligne exacte ; pour un rapport, elle
inclut aussi l'empreinte du rapport, dont les numéros peuvent être réutilisés d'un run à l'autre.
Les identifiants absents ou répétés rendent l'acceptation indisponible. Au registre, l'identifiant
est la paire date/capacité ; une répétition dans la même section est ambiguë. Le reçu ne migre pas
automatiquement sur une recommandation modifiée.

Un second format existe à côté, `recos-pilote-<horodatage>-<id>.json` (schéma
`compagnon-aios.pilot-recommendations.v1`, `pilot-recos.mjs`) : l'accord donné d'avance pour l'entretien et les choix courants, appliqué au
nom du pilote. AIOS ne le lit jamais comme un accord de l'opérateur : la décision garde ses boutons tant qu'elle est
dans les fichiers de l'agent. Le réglage qui l'autorise vit dans la configuration d'AIOS, sur cet ordinateur.

Un troisième, `file-aios-<horodatage>-<id>.json` (`queue-integration.mjs`), vit chez le pilote et dit quel ordinateur vide
la file `_a-integrer/` de l'équipe. Le plus récent l'emporte. Il n'ouvre aucun droit chez l'agent.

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

Les reçus déjà enregistrés ne peuvent pas être refusés, révoqués ou réécrits depuis AIOS. Les choix
du brouillon ci-dessous concernent seulement les décisions sans accord enregistré.
Si un accord doit être corrigé, le signaler explicitement à l'agent avec la référence du reçu ;
ne pas l'effacer et ne pas lui attribuer une exécution supposée. Une future action de correction
dans AIOS devra créer sa propre trace.

## Transmission au terminal intégré

Le récapitulatif montre le message avant confirmation. **Accepter seulement** conserve le parcours
d'enregistrement sans lancer de CLI. **Accepter et transmettre au terminal** enregistre d'abord
l'accord, puis prépare sa transmission. Une décision déjà acceptée propose **Transmettre l'accord
au terminal**, sans créer un second reçu. La source est revérifiée avant chaque transmission.

Sans session active pour cet agent, AIOS ouvre le CLI sélectionné dans son dossier et lui passe le
message comme argument initial, par le même mécanisme de données que les mises à jour. Le message
commence par le point et la recommandation acceptée, référence le reçu, puis demande de vérifier
l'actualité de la décision. S'il est déjà journalisé, l'agent répond à la recommandation au lieu de
la reprendre. Il distingue prise en compte et exécution. Aucun mode de contournement des permissions
n'est ajouté. Un échec d'ouverture ne supprime pas l'accord et permet une tentative ultérieure.

Avec une session active, AIOS n'a aucune preuve qu'elle attend une consigne du CLI : le processus
peut travailler ou afficher une invite shell. Ouvrir le panneau n'écrit donc rien dans la session.
Le message s'affiche à côté du terminal. **Envoyer dans le terminal** revérifie la source, puis
écrit le message dans cette session et retire ce message du panneau, comme **Masquer ce message**.
L'opérateur vérifie d'abord que le CLI attend une consigne.
Plusieurs messages préparés pour la même session restent sélectionnables. Masquer le message
n'efface pas le reçu.

La session réutilisée entre la vérification et l'ouverture reçoit le même traitement prudent.
Une tentative répétée sur le même reçu retrouve son CLI encore actif, sans relancer ni réinjecter
le message. Cette déduplication est en mémoire pour la durée du processus AIOS ; la vérification
d'intégration par identifiant du reçu reste nécessaire côté agent, y compris après redémarrage.

Le statut « CLI ouvert avec le message au démarrage » décrit le lancement, pas une réception
confirmée par le modèle : l'authentification ou les permissions peuvent encore bloquer le CLI.
« Message préparé » signifie qu'aucun envoi automatique n'a eu lieu. AIOS ne déduit jamais de ces
statuts une prise en compte ou une action exécutée.

## Brouillon de réponse et choix explicites

**Préparer une réponse au terminal**, sur une décision, ou le sélecteur **Préparer une réponse…**
dans la barre du terminal ouvre un brouillon modifiable. Il ne crée aucun reçu d'accord et ne
modifie pas les fichiers. Sans session, un CLI est ouvert sans message initial ; avec une session,
celle-ci est affichée. Le bouton **Envoyer dans le terminal** écrit ensuite le brouillon dans
cette session.

La recommandation utilisable prépare une phrase d'acceptation avec sa source et son numéro, déjà
écrite dans le champ. Une recommandation « aucune… » ne prépare pas d'acceptation. Une colonne facultative `Options` peut
fournir une liste explicite, par exemple `A : Email ; B : Appel ; C : Visite`, ou des entrées
numérotées séparées par des retours à la ligne ou `<br>`. Cette colonne est une extension de
lecture, pas un champ attendu du gabarit 0.42. Les codes doivent être uniques ; une liste absente,
ambiguë ou non structurée ne produit aucun choix inventé. Les options ne sont pas déduites de la
recommandation ni de la sortie ANSI du terminal.

Sélectionner une option prépare « je choisis l'option … », avec le texte lu dans le fichier.
L'utilisateur peut modifier le brouillon ; ses modifications restent associées à cette décision
et à cette session pendant la navigation. **Envoyer dans le terminal** vérifie à nouveau la source
puis écrit le texte dans la session, sans enregistrer un accord. L'utilisateur vérifie d'abord que
le CLI attend un message. Plusieurs brouillons et messages d'accord restent distincts
dans le panneau ; un message portant un reçu accepté garde son texte en lecture seule.

Un accord déjà enregistré interdit ce parcours de réponse alternative : il faut traiter toute
correction explicitement avec l'agent. Une source changée bloque aussi l'envoi. Les brouillons
ne sont pas conservés après fermeture de la session ou de l'application. Les questions présentes
uniquement dans la conversation CLI ne sont pas automatiquement détectées.
