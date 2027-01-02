# Guide utilisateur — Compagnon AIOS

Sur le Bureau, les compteurs **Décisions explicites**, **Erreurs ouvertes** et **Suivis de
prévention** ouvrent directement la liste filtrée dans Interventions. La recherche précédente
est effacée pour montrer tous les éléments de la catégorie, dans le périmètre affiché. Les
décisions ayant déjà un accord enregistré sont exclues du compteur et du raccourci « en attente » ;
elles restent consultables avec les filtres ordinaires. Les décisions incluent les demandes
d’autorisation et d’évaluation. Les compteurs à zéro ouvrent une liste vide.

## Contrôle après mise à jour et dossier de soins

Le lancement d’une mise à jour par AIOS conserve sa version cible et une empreinte du noyau
local et des points d’entrée CLAUDE.md, AGENTS.md et GEMINI.md lisibles avant ouverture du CLI.
Dès que la version cible ou une version supérieure est relue, un contrôle des fichiers et
marqueurs s’ajoute automatiquement au **Dossier de soins**, dans Docteur, sous chaque compagnon.
Il compare les constats avant/après et signale les fichiers personnels disparus, illisibles,
inchangés ou modifiés. Une modification n’est pas une perte prouvée : son contenu reste à relire.
Ce contrôle limité ne garantit ni la conservation de toutes les personnalisations ni une migration complète.

Le dossier conserve jusqu’à 200 événements par compagnon : contrôles dont le résultat change,
demandes de correctif, suivi des mises à jour et validations déclarées. **Consigner une validation
donnée dans le CLI** permet de noter le correctif effectivement approuvé et ses limites. Ce bouton
ne transmet aucun accord au CLI et ne déclare aucune application. Les propositions et accords
échangés directement avec le CLI ne sont pas récupérés automatiquement. Les résultats suivants
restent des observations des fichiers, sans attribuer leur changement à une action particulière.

Ces données restent dans AIOS : `.local/doctor-state.json` en développement, et `doctor-state.json`
dans les données utilisateur de l’application installée. Aucun fichier des compagnons n’est
modifié par ce suivi. Un journal illisible est signalé et conservé sans réinitialisation automatique.
Le suivi couvre les mises à jour lancées à partir de cette version d’AIOS, sans reconstituer le passé.

Après un clic sur **Mettre à jour**, un indicateur tourne sur la fiche et dans les réglages du
compagnon jusqu’à la relecture d’une version égale ou supérieure à la cible affichée. Le bouton
disparaît pendant ce suivi, sur la fiche et dans les réglages. Ce suivi
reste conservé après navigation ou redémarrage. Il représente l’attente de la version, y compris
pendant la validation du plan ; il ne prouve pas que le CLI travaille. La version est relue toutes
les 15 secondes ou avec **Actualiser**. Une ouverture de CLI échouée ne démarre pas ce suivi.

## Demander un correctif au Docteur

Sur une anomalie confirmée, **Proposer un correctif avec l’IA** revérifie le constat et affiche
la demande avant transmission. **Demander le correctif au CLI** ouvre le CLI choisi dans le
dossier du compagnon. L’IA doit examiner le problème et présenter les changements, sans écrire,
puis attendre votre accord avant application. AIOS ne produit pas lui-même un correctif validé.
Si une session existe déjà, copiez la demande puis envoyez-la quand le CLI attend un message.
Après application et vérification par l’agent, actualisez le Docteur pour contrôler le résultat.
Une anomalie disparue ou modifiée depuis la prévisualisation doit être examinée à nouveau.

### Soigner maintenant

Sur le Plateau, cliquer sur un compagnon à l'infirmerie le couche sur le lit : le Docteur l'ausculte, rien n'est
encore lancé. Le bouton **Soigner maintenant** du volet démarre le vrai soin pour tous ses problèmes à régler, sans
délai et sans l'accord de maintenance du pilote : les cas simples ci-dessous sont réparés tout de suite après une copie,
le reste attend votre accord. Le Docteur n'opère que pendant un soin. Une fois l'agent guéri, son terminal se clôture.

### Le soin demandé par le pilote

Quand le Docteur signale un problème à régler chez un membre au repos, AIOS fait cette demande tout seul,
au nom du pilote. Il faut que la case « peut décider de sa maintenance » du membre soit cochée. Le problème
doit durer depuis dix minutes, et chaque problème n'est demandé qu'une fois : s'il reste, ou s'il revient dans
la semaine, AIOS ne relance pas. Trois sessions de soin restent ouvertes au plus. Le pilote lui-même et les conflits
de rôle dans une paire ne sont pas concernés.

- **Cas simples** (module `noyau/` absent, dernière ligne, champ à forme fixe) : l'agent répare sans attendre.
  AIOS copie d'abord les fichiers dans `soins-archives/`, à côté de sa configuration, et avec Claude la session
  n'a le droit d'écrire sans demander que ces fichiers-là.
- **Tout le reste** (fichier de mémoire absent, numéro en double, contenu qui paraît coupé) : l'agent propose,
  et le compagnon reste à l'infirmerie avec le bouton **Voir la proposition et répondre**.

Dans les deux cas, AIOS clôture le terminal du soin et libère le compagnon une à deux minutes après la guérison :
le Docteur ne signale plus rien et l'agent se tait. Tant que le problème est là, le terminal reste ouvert,
sauf si l'agent écrit qu'il a fini : il se ferme alors 30 secondes plus tard.
Juste avant d'ouvrir un soin, AIOS cherche encore sur le disque chaque fichier dit absent : s'il est là, rien ne part.
Si l'agent vérifie et conclut à une **fausse alerte**, le constat passe « à regarder », le terminal se clôture et le
compagnon est libéré. Si le constat change ensuite, le Docteur le signale de nouveau. Un correctif
demandé à la main depuis le bilan de santé garde son terminal jusqu'à ce que l'agent écrive qu'il a fini, ou que l'opérateur le ferme.

Deux cases, dans les réglages du pilote, sous sa tournée, coupent la demande ou les réparations sans accord.

### Les recommandations courantes acceptées au nom du pilote

Dans les réglages du pilote, sous sa tournée, la case **Accepter à ma place les recommandations courantes, et les
mener au bout** est décochée au départ. Cochée, elle vaut pour les membres dont il décide de la maintenance. Quand un membre au repos a une recommandation prête depuis dix minutes, AIOS ouvre sa session : il
applique ce qui est de l'entretien, ferme le point et ne pose aucune question. Le reste ne bouge pas et vous attend.

Si la délégation « Choix courants » de l'agent est active (gabarit 0.60.0), il règle aussi ses choix internes, réversibles
et recommandés : qui fait un travail déjà autorisé, attendre ou relancer, reporter un sujet interne. Le pilote trie alors
aussi ses propres points. Sinon, seul l'entretien de la mémoire est concerné.

- **Salle d'attente** : un point que l'agent va trier lui-même n'y envoie pas son compagnon, pendant 26 heures au plus. Il
  reste visible dans son volet. Ce que l'agent vous laisse y revient.
- **Réglé sans toi** : dans le volet du Plateau, les choix des sept derniers jours (`choix-courants.md`), ceux de toute
  l'équipe chez le pilote. **Annuler ce choix** demande à l'agent de revenir en arrière et de vous laisser ce sujet.
- **Jamais transmis** : les recommandations des erreurs et du registre des capacités, celles que vous avez déjà
  acceptées, et celles dont les mots parlent d'argent, d'un incident ou d'un grade.
- **Laissé par l'agent** : clients, argent, engagements, envois, outils extérieurs, grades, permissions, règles actives,
  suppressions, et tout ce qui est douteux. C'est l'agent qui trie, selon une liste fermée.
- **Droits de la session** (Claude seulement) : écrire dans ses fichiers de suivi, son journal, ses archives et son écran de lecture (`_ecran/etat.js`). Pas de
  terminal, pas de connecteur, pas de web, et refus sans question pour tout autre fichier.
- **Trace** : une copie des fichiers dans `soins-archives/`, un reçu `recos-pilote-….json` chez le membre, distinct de
  vos accords, et l'historique du Docteur, qui dit aussi quels points ne vous attendent plus.

Si le dossier de l'agent existe sous deux noms (Google Drive sous Windows : espace insécable et espace ordinaire), AIOS
déclare à Claude les deux, seulement s'ils mènent au même dossier. Cela vaut pour toutes les sessions Claude qu'il ouvre.

Une demande par membre et par jour au plus, et une seule fois par point : un point laissé n'est pas redemandé, même si le
rapport le reformule un peu. L'agent annonce la fin, même quand il a tout laissé ; AIOS clôture alors son terminal et le
compagnon quitte son poste. Sans cette annonce, la clôture vient après deux minutes de silence.

### Les dépôts à intégrer

Dans les réglages du pilote, la case **Vider la file à intégrer de chacun pendant son repos** est décochée au départ.
Cochée, AIOS ouvre une session à un agent au repos dont la file `_a-integrer/` attend depuis un quart d'heure : il range
les dépôts dans sa mémoire, les déplace dans `_archive/a-integrer/`, et le terminal se ferme.

- **Un seul ordinateur** : le dernier où la case a été cochée. L'autre s'arrête dès qu'il lit ce reçu (`file-aios-….json`).
- **Délégation respectée** : rien ne part si « Intégration de la file » est retirée ou sous son seuil.
- **Un agent à la fois**, dix dépôts par passage. Deux passages sans rien ranger : AIOS s'arrête et propose **Relancer**.
- **Droits de la session** (Claude seulement) : fichiers de suivi, journal et archives, plus deux commandes pour déplacer
  un dépôt. Ni connecteur, ni web, ni grade. Un envoi demandé par un dépôt est inscrit, jamais exécuté.

## Recommandation dans une erreur

La modale d’une erreur affiche sa recommandation explicite et permet de l’accepter et de la
transmettre au CLI avec le récapitulatif habituel. Le champ reconnu dans le bloc de l’erreur est
une ligne `Recommandation : texte`, éventuellement avec le libellé en gras. Une règle générée
n’est pas assimilée à une recommandation. Une recommandation absente, ambiguë, « aucune… » ou
« sans objet » ne propose pas d’acceptation. AIOS conserve le reçu d’accord ; il ne réécrit pas
l’erreur. Un nouveau CLI reçoit le message au démarrage. Dans une session existante, le message
est préparé à côté du terminal : **Envoyer dans le terminal** l’écrit dans cette session. L’exécution reste à vérifier.

Lorsqu’aucune recommandation utilisable n’est écrite, **Analyser dans le CLI** demande à l’IA
de proposer un traitement à partir du bloc de l’erreur. Cette demande n’écrit rien et ne vaut pas
accord. Une recommandation déjà écrite reste le traitement : le bouton d’analyse ne s’affiche pas.

## Clôturer un terminal

Le bouton **Clôturer la session** écrit directement dans le terminal la demande de sauvegarde
et de bilan. Le terminal reste ouvert pendant le travail de l’agent. Après avoir vérifié son
compte rendu et les éventuels échecs de sauvegarde, cliquez sur **Finaliser la clôture**, cochez
la confirmation et cliquez sur **Arrêter le terminal après clôture**. AIOS ne déduit pas
automatiquement que les sauvegardes sont terminées. **Revenir au terminal** permet de poursuivre
les échanges sans arrêter le processus. Cette procédure concerne le bouton du terminal, pas la
fermeture de l’application ou une panne.

Le prototype actuel offre une consultation en lecture seule, en application de bureau Electron ou dans le navigateur. Son lancement est décrit dans le README. La version portable Windows se lance avec `Compagnon-AIOS.exe` et ne nécessite pas Node.js installé séparément. Sélectionner un agent à gauche, filtrer la file par type ou rechercher un terme ; « Consulter la source » affiche le fichier brut. Le bouton Actualiser et une relecture toutes les 15 secondes permettent de suivre les modifications locales.

Certaines sections décrivent encore le fonctionnement cible. Le prototype permet de consulter les sources, ouvrir un CLI, préparer une mise à jour et enregistrer un accord explicite. L'installation de graines et l'exécution des actions restent à développer.

## Navigation du bureau 0.2

### Bilan de santé — premier docteur en lecture seule

La rubrique **Docteur**, placée sous **Réglages**, examine les compagnons parcourus. Depuis une fiche, **Voir le bilan
de santé** limite la vue à ce compagnon. **Actualiser** relance la lecture ; un filtre distingue
les anomalies confirmées des points à examiner. Chaque constat cite un fichier, un repère de
ligne, la raison et, quand il est disponible, un extrait. Les fichiers déjà consultables restent
ouverts dans la visionneuse ; pour les autres, **Voir le constat** présente seulement le relevé,
pas le fichier complet.

Le Docteur lit la version déclarée dans `VERSION.md` et applique le profil de cette version.
Les formats 0.41, 0.42 et 0.43 ont un profil : fichiers de base attendus, marqueurs
finaux, identifiants répétés et recommandations non renseignées. La 0.43 attend aussi `noyau/recollage.md`. Un fichier présent à la racine du compagnon n’est pas signalé comme absent. Une version sans profil reste à examiner, sans reprendre les règles d'une autre version. Les rapports, paires et équipes
restent facultatifs. Une attente ou une recommandation explicite « aucune… » ne compte pas comme
recommandation manquante ; une ancienne version n'est pas déclarée non conforme aux règles d'une
version nouvelle. Les liens non reconnus sont à examiner, car leur dossier peut être hors du
périmètre d'AIOS. Des rôles de pilote contradictoires sont signalés comme déclarations opposées.

Les constats partagés regroupent les compagnons distincts : ils suggèrent des sujets à étudier,
pas une cause commune déjà prouvée. Un bilan sans écart ne certifie pas le comportement du modèle,
le chargement des instructions ou la conformité générale. Le diagnostic ne lance aucune IA et
ne corrige aucun fichier. Une anomalie confirmée permet de demander une proposition au CLI,
sur action explicite de l’opérateur ; son application se valide dans cette session. Les remontées
vers le gabarit restent à développer et aucune donnée n’est publiée par le diagnostic.

Le Bureau affiche les compagnons et leurs points à suivre. Cliquer sur une carte ou un nom dans la barre latérale ouvre sa vue de consultation et renseigne l’inspecteur. Interventions rassemble la liste filtrable ; cliquer sur une ligne ouvre le texte original. Les fichiers sources d’un compagnon se consultent depuis sa fiche ou par **Voir les fichiers** dans l’inspecteur, et depuis la Carte.

## Choisir les répertoires — bureau 0.3

### Nom d’affichage d’un compagnon

Ouvrir la fiche du compagnon, puis cliquer sur la roue dentée **Réglages du compagnon**, à côté
de son nom. Saisir le nom souhaité, par exemple **Amandine**, puis **Enregistrer**. Le changement
est conservé dans les réglages locaux d’AIOS au prochain démarrage. **Utiliser le nom du dossier**
rétablit l’affichage d’origine.

Ces réglages affichent aussi la version installée. Lorsqu’une version stable plus récente est
confirmée, **Mettre à jour avec le CLI** ouvre le terminal intégré pour ce compagnon, avec le même
parcours que le bouton du Bureau : analyse puis accord avant modification. Si le compagnon est
à jour, aucun bouton de mise à jour n’est proposé. Une vérification indisponible ou une version
inconnue sont signalées. Le changement de nom s’enregistre séparément.

Le dossier reste indiqué sous le titre et sur sa carte lorsqu’il diffère du nom personnalisé.
Les listes, le fil d’Ariane et les onglets du terminal utilisent le nom choisi. Une session en
cours garde son dossier et son processus ; seul son libellé change. Les fichiers de l’agent,
son identité interne et ses références de coordination ne sont pas modifiés. Le mode navigateur
affiche les noms personnalisés enregistrés, mais leur modification se fait dans l’application
de bureau. Les noms sont associés aux chemins locaux : déplacer un dossier demandera de définir
à nouveau son nom dans AIOS.

### Apparence : clair ou sombre

Dans **Réglages → Apparence**, choisir **Clair** ou **Sombre**. Le changement est immédiat et enregistré automatiquement, sans utiliser le bouton d’enregistrement des répertoires. Le prochain démarrage restaure ce choix ; le mode sombre reste le défaut si aucune préférence n’existe. Le terminal et la visionneuse suivent le thème de l’interface, sans interrompre les sessions. Les couleurs explicitement émises par un CLI peuvent dépendre de sa propre configuration.

En bureau, la préférence est conservée dans le même fichier de configuration AIOS que les répertoires, sans les modifier. En navigateur, elle est conservée uniquement dans le stockage local de ce navigateur. Aucun fichier d’agent n’est modifié.

### Périmètre de lecture

Dans Réglages, cliquer sur **Ajouter un dossier** pour choisir un ou plusieurs emplacements dans le sélecteur Windows, y compris un dossier Google Drive accessible sur ce PC. **Changer** remplace un emplacement. **Retirer** l’enlève du parcours sans supprimer aucun fichier. Ces choix restent provisoires jusqu’à **Enregistrer et relire** ; **Annuler les changements** revient à la configuration enregistrée.

Après enregistrement, la liste des compagnons est relue et les chemins sont conservés pour le prochain lancement. Il est possible de retirer tous les emplacements. Un dossier inaccessible ou absent déclenche un message et laisse la configuration précédente intacte. Les réglages sont propres à AIOS ; les agents restent intégralement en lecture seule. Le mode navigateur affiche les chemins sans sélecteur ni écriture de configuration.

## Créer un compagnon

Sur le Bureau de l’application de bureau, **Nouveau compagnon** ouvre le choix de l’emplacement. Chaque dossier déjà suivi est affiché avec son chemin et le nombre de compagnons qui y sont déjà trouvés. S’il n’y en a qu’un, il est proposé. S’il y en a plusieurs, aucun n’est choisi d’avance et **Créer** reste inactif tant que l’emplacement et le nom du dossier ne sont pas indiqués. Le compagnon est créé directement dans cet emplacement, au même niveau que les compagnons déjà lus.

**Ajouter un emplacement** ouvre le même sélecteur que dans Réglages et enregistre le dossier avant la création. Sans cela, le compagnon resterait invisible au parcours.

AIOS copie la version publiée confirmée du gabarit : `template/` devient `ai-memory/`, et `CLAUDE.md`, `AGENTS.md` et `GEMINI.md` sont posés à la racine. `equipe.md` et `paire.md` ne sont pas installés. L’identité, la mission et les règles locales ne sont pas remplies. Si la version publiée n’est pas confirmée, la création est refusée. Le mode navigateur ne propose pas cette action.

Le nom affiché est facultatif et reste un réglage d’AIOS. **Commencer avec le CLI** ouvre ensuite la première session. Le message indique la version copiée et demande de définir l’identité. Rien n’est écrit dans le compagnon avant un accord donné dans cette session.

### Depuis la Carte, avec sa fiche

Dans la Carte, **Nouvel agent** figure sous les agents de l’équipe ou du département ouvert, et au pied de la vue de l’entreprise, où le département se choisit. La fiche demande un nom et un rôle. La mission, l’IA, le modèle, les interdits et la façon de travailler sont facultatifs. Le dossier prend le nom de l’agent, sans les signes que Windows refuse.

**Créer l’agent** copie le gabarit comme ci-dessus, enregistre l’IA et le modèle choisis, puis ouvre la première session avec la fiche. AIOS n’inscrit pas la fiche lui-même : le clic vaut accord pour que l’agent l’écrive dans sa mémoire, elle seule. Il commence au grade de stagiaire. Tout le reste demande un accord dans la session. Si la session ne s’ouvre pas, l’agent existe déjà et sa fiche de la Carte garde le bouton **Ouvrir sa première session**, tant qu’AIOS n’est pas fermé.

## Changer les compétences d’un compagnon

Dans la Carte, ouvrir un agent, puis **Droits et grades**. **Nouvelle compétence** en ajoute une ; un clic sur une compétence permet de la **modifier** ou de la **retirer**. Une phrase suffit. AIOS ouvre le terminal de l’agent à l’arrière-plan et lui transmet la demande. S’il est déjà ouvert, la demande y est écrite, et vous l’envoyez avec Entrée.

AIOS n’écrit rien dans la mémoire de l’agent : le clic vaut accord pour qu’il inscrive lui-même le changement. Avec Claude, cette session peut écrire sans redemander dans `capabilities.md`, `operational-state.md` et `journal/`. Tout autre fichier suit ses droits habituels. Les autres IA gardent leurs propres demandes.

- **Une compétence ajoutée** démarre au grade de stagiaire : l’agent prépare et propose, vous décidez.
- **Une compétence modifiée** garde son grade. Si elle s’élargit, ce qui était ouvert reste limité à ce qu’elle couvrait avant.
- **Une compétence retirée** n’est plus exercée. L’historique reste. Redonnée plus tard, elle repart stagiaire. La seule compétence d’un agent ne se retire pas.

## Tâches planifiées d’un compagnon

Ouvrir un compagnon affiche, sous les boutons du CLI, les tâches planifiées lisibles sur ce PC. Pour chacune : le nom, Claude ou Codex, l’horaire, l’état, le dernier passage lorsqu’il est connu, et le dossier réellement visé.

Une tâche Codex est rattachée au compagnon dans lequel sa conversation est ouverte. Une tâche Claude est rattachée si son dossier est celui du compagnon, ou si ce dossier porte exactement le même nom et qu’un seul compagnon porte ce nom. Le chemin affiché reste celui qui est visé, même lorsqu’il ne s’agit pas du dossier suivi par AIOS.

Une tâche dont la copie locale est arrêtée après un envoi vers le cloud reste visible. La suite qui tourne encore là-bas n’est pas lisible depuis ce PC. AIOS ne modifie et ne lance aucune tâche de Claude ou de Codex. Il a les siennes, décrites plus bas.

### Dans la Carte

**Tâches planifiées** figure sous **Mémoire**, dans la colonne de droite de l’équipe, d’un département et de chaque agent. Depuis l’équipe ou un département, toutes les tâches s’affichent d’un coup, reliées à leur agent, avec leur horaire (plusieurs fois par jour, par semaine, par mois) et leur état : activée, désactivée, en pause, dans le cloud ou passée. Les agents sans tâche lisible sont nommés dessous. Un clic sur une tâche ouvre sa fiche.

La tournée du pilote, la réunion d’équipe et les tâches d’AIOS y figurent aussi : AIOS les lance lui-même, elles se règlent donc sur place. Les autres se changent dans l’app de l’IA. Un horaire qu’AIOS ne sait pas dire exactement est montré tel quel.

### Les tâches d’AIOS

Dans la Carte, ouvrir un agent, puis **Tâches planifiées**, puis **Nouvelle tâche**. Une phrase dit ce qu’il doit faire, un horaire dit quand : chaque jour, certains jours de la semaine ou un jour du mois, à une ou plusieurs heures. Un jour du mois qui n’existe pas (le 31 en avril) devient le dernier jour. La fiche de la tâche permet ensuite de la mettre en pause, de la lancer tout de suite, de la changer ou de la supprimer, et montre le prochain et le dernier passage.

- **Qui travaille** : l’agent, dans son terminal, avec son IA, son modèle et ses droits habituels. Une tâche n’ouvre aucun droit de plus. S’il a besoin d’un accord, il attend dans son terminal.
- **Quand** : cet ordinateur doit être allumé et AIOS ouvert. Au retour, un passage manqué est rattrapé une seule fois, même si plusieurs l’ont été. Si l’agent a déjà un terminal ouvert, la tâche attend.
- **Où** : la tâche est rangée dans la configuration d’AIOS de l’ordinateur où elle a été créée. Un autre ordinateur ne la montre pas et ne la lance pas.
- **À la fin** : l’agent annonce qu’il a terminé, et AIOS referme la session 30 secondes plus tard. Sans annonce, la session reste ouverte ; muette depuis 30 minutes, elle laisse la place au passage suivant.
- **En cas d’échec au lancement** : trois essais espacés de dix minutes, puis la fiche le dit. Le passage suivant repart normalement.

**Reprendre une tâche de Claude ou de Codex** : sur sa fiche, **Reprendre dans AIOS** copie la consigne et l’horaire. AIOS ne peut pas arrêter l’ancienne : c’est à faire dans l’app de l’IA. La nouvelle attend tant que l’ancienne est activée, puis part au passage suivant. Quand AIOS ne peut pas lire l’état de l’ancienne (partie dans le cloud, ou supprimée), un bouton permet de dire qu’elle est arrêtée.

## Échanges entre paires

Les agents qui travaillent en paire se répondent par fichiers, dans leur dossier `handoff/`. AIOS peut faire avancer ces échanges à la place des tâches de relance créées dans l’app de l’IA. C’est éteint au départ et ça se coche paire par paire : ouvrir le pilote, puis la roue dentée, puis **Échanges entre paires**.

- **Qui est réveillé** : l’agent chez qui la main se trouve, dès que le fichier de l’autre est complet et qu’il est au repos. Tout ce qui l’attend part dans la même session. Rien à traiter, personne n’est réveillé. S’il a déjà un terminal ouvert, AIOS attend.
- **Un terminal resté ouvert** : fini, il se ferme seul (voir [Un terminal fini se ferme seul](#un-terminal-fini-se-ferme-seul)). Au moindre doute, il reste ouvert : si un échange attend cet agent, un message le signale en haut de l’écran, avec un bouton **Libérer**. Dans les terminaux ouverts à la main, AIOS ne demande une ligne de fin qu’à Claude ; avec une autre IA, c’est toujours le bouton.
- **Ses droits** : les siens, inchangés. Avec Claude, AIOS lui ouvre d’avance la lecture de ce que son collègue lui adresse, et l’écriture de sa mémoire de travail et de sa réponse. Tout le reste demande un accord, dans son terminal.
- **À la fin** : la session se referme 30 secondes après.
- **Un échange qui n’avance plus** (deux réveils sans réponse, à une heure d’écart au moins) **ou qui tourne en rond** (huit réveils en 24 heures) va au pilote. S’il reste bloqué, AIOS s’arrête et l’affiche, avec un bouton **Relancer**.
- **Ce qui attend l’opérateur** ne réveille personne : une mission marquée « décision opérateur nécessaire », une demande de décision (D) que le pilote porte à sa séance. Les mises à jour du gabarit (U) gardent leur propre chemin.
- **Un seul ordinateur** s’en charge : celui où la case est cochée, allumé et AIOS ouvert. Le réglage reste dans sa configuration.

AIOS ne touche pas aux tâches de Claude ou de Codex. Quand l’une d’elles semble déjà relever la paire, il la nomme : la couper évite de payer deux passages.

## Ouvrir Claude CLI depuis un compagnon

Dans l’application de bureau Windows, sélectionner un compagnon puis cliquer sur **Ouvrir avec Claude CLI** en haut de sa vue. AIOS ouvre désormais un terminal intégré dans le répertoire du compagnon et lance Claude CLI. Saisir directement ses réponses dans ce panneau, y compris les accords demandés par Claude. Aucun mode de contournement des permissions Claude ou de la sécurité PowerShell n’est activé.

**Masquer** laisse la session tourner. **Terminal** dans la barre supérieure permet de la retrouver. **Agrandir** occupe tout l’espace central ; **Réduire** revient à la vue partagée. Les onglets permettent de passer entre les compagnons. **Arrêter la session** interrompt le processus et peut interrompre un travail en cours. Une session arrêtée ou terminée ferme son onglet ; si c'était l'onglet actif, une autre session s'affiche. Quand la dernière session se termine, le panneau et le bouton **Terminal** se masquent, y compris en vue agrandie. Une session déjà ouverte est réutilisée. Pour demander une mise à jour lorsqu’une session ordinaire est en cours sur le même agent, l’arrêter explicitement auparavant.

### Un terminal fini se ferme seul

Quand un agent a tout fini et n’attend rien, il termine par une ligne du type `AIOS-FINI-572608-2-OK`. AIOS ferme alors son terminal 30 secondes plus tard, quel que soit le travail, et le panneau l’annonce. Écrire à l’agent pendant ces 30 secondes garde le terminal ouvert, jusqu’à sa prochaine ligne de fin. Un clic ou un défilement les fait seulement repartir de zéro. Le terminal reste aussi ouvert si un texte y est commencé sans être envoyé, ou si l’agent se remet au travail après sa ligne.

Fermer AIOS demande confirmation si des sessions sont encore en cours, puis les arrête si la fermeture est confirmée. Il n’y a pas de persistance des sessions après fermeture d’AIOS ni de reconnexion après rechargement de la page. Limite du prototype : huit sessions, une par compagnon en cours, derniers caractères du transcript conservés en mémoire dans la limite d’environ un million par session. Aucun transcript n’est enregistré par AIOS dans les dossiers des agents. Claude conserve ses propres traces selon sa configuration.

Claude Code doit être installé et disponible dans PATH, ou dans `.local/bin` du profil utilisateur. Si AIOS ne le trouve pas, un message indique de vérifier l’installation puis de relancer AIOS. Un dossier qui n’est plus reconnu dans le périmètre courant est refusé.

L’ouverture ne modifie aucun fichier de l’agent par AIOS. La session Claude est cependant une session de travail réelle, avec ses propres autorisations et demandes d’accord. La vue des fichiers reste en lecture seule ; l’état du terminal décrit son processus et ne garantit pas le résultat de la tâche. Le terminal intégré n’est pas disponible en mode navigateur.

## Version et demande de mise à jour depuis le Bureau

### Préparer une réponse à une décision dans le terminal

Depuis une décision, cliquer **Préparer une réponse au terminal**, ou choisir une décision dans
**Préparer une réponse…** dans la barre du terminal. Si le fichier contient une recommandation
utilisable, le texte propose déjà de l'accepter. Quand le fichier fournit des options explicites
structurées, un sélecteur permet de choisir l'une d'elles ; AIOS n'invente pas les possibilités
manquantes. La lecture de la colonne optionnelle `Options` est décrite dans [DECISIONS.md](DECISIONS.md).

Modifier le texte si nécessaire, puis **Envoyer dans le terminal**. Vérifier d'abord que le CLI
attend votre réponse. Cet envoi n'enregistre aucun accord. Les questions visibles seulement dans
le CLI ne sont pas encore détectées. Les messages d'accord déjà enregistrés restent distincts,
non modifiables, et se copient encore à la main.

Chaque fiche affiche la **version courante déclarée** dans `ai-memory/VERSION.md`. Cliquer sur ce libellé ouvre la source. Une version absente ou non reconnue est indiquée comme non renseignée ; AIOS ne la déduit pas de l’historique ni de la version de l’écran.

**Mettre à jour** ouvre Claude CLI dans le terminal intégré, dans le dossier de l’agent, avec une demande initiale : examiner la version installée et les écarts, vérifier les étiquettes stables du dépôt officiel Compagnon, lire les migrations à l’étiquette cible et préparer un plan. La demande exige de s’arrêter pour obtenir l’accord explicite de l’opérateur avant toute écriture, y compris la mémoire de session et les sauvegardes. Après accord, Claude pourra appliquer les migrations approuvées.

AIOS vérifie les étiquettes du dépôt officiel GitHub et compare numériquement la plus haute version stable à celle de l’instance. Le bouton apparaît seulement si cette version est supérieure. À version égale, la fiche affiche « À jour ». Une version supérieure à la publication est signalée sans proposer de migration. Une version absente ou une vérification GitHub indisponible ne déclenche aucun bouton de mise à jour.

La vérification publique ne transmet aucun fichier ni nom d’agent à GitHub. Elle est mise en cache pendant cinq minutes (trente secondes après un échec) ; dans l’application de bureau, Actualiser demande une nouvelle vérification. Un délai réseau et les erreurs GitHub sont traités comme une absence de vérification, jamais comme une confirmation de mise à jour. Au clic, la version installée est relue pour éviter de lancer une demande devenue obsolète.

AIOS n’interprète pas le résultat de la session Claude. Le statut après clic confirme uniquement l’ouverture du terminal et la transmission de la demande. La version affichée est relue après modification du fichier par Claude. Aucun test de ce bouton ne lance une migration réelle sur les agents.

Le prompt fixe est défini dans `update.mjs` ; il est transmis comme argument à une session interactive normale, conformément à la [référence Claude CLI](https://code.claude.com/docs/en/cli-reference). Aucune option de contournement des permissions n’est ajoutée.

## Descriptions des compétences

Dans la vue de consultation d’un compagnon, le tableau des compétences contient une colonne **Description**. Elle affiche un extrait court des textes déjà présents, sans génération IA ni réécriture des fichiers : description explicite du registre si disponible, périmètre dans une section de compétence de `principles.md`, description de la section Identité d’`operational-state.md`, ou libellé explicatif du registre `capabilities.md`. Le lien **Extrait · fichier** ouvre la source correspondante.

La correspondance repose sur le code de compétence ou un slug explicitement déclaré. Une mission générale n’est pas automatiquement utilisée comme description de chaque compétence. Les extraits longs sont coupés avec des points de suspension ; le texte complet reste dans la source. En cas d’absence, de format non reconnu ou de descriptions ambiguës au même niveau de priorité, la vue indique **Résumé non renseigné**. Aucun nouveau résumé n’est inscrit dans la mémoire de l’agent.

## Coordination : l’organigramme

La rubrique **Coordination** dessine un organigramme avec les personnages du Plateau : toi en haut, puis chaque coordinateur qui dispose d’un `ai-memory/equipe.md` lisible, puis les membres déclarés dans sa section « Les membres ». Avec plusieurs départements, chacun a sa branche. Sous un personnage, un trait par compétence, plus clair quand le grade monte, et ce qu’il fait en ce moment (mêmes états que sur le Plateau). Un clic ouvre son volet : compétences et grades, dossiers à traiter, puis « Voir ses missions » et « Ouvrir la fiche ».

Les correspondances utilisent un chemin du projet ou, à défaut, un nom de projet exact et unique. Les variantes d’espaces Unicode des chemins Drive sont normalisées pour la comparaison. Les chemins déclarés ne servent jamais à lire un dossier extérieur au périmètre choisi : un membre non reconnu reste représenté, en gris, avec un avertissement.

Les homonymes, auto-relations et membres eux-mêmes coordinateurs sont listés sous le dessin, dans « Déclarations à vérifier », avec les liens vers chaque `equipe.md`. Les agents sans équipe déclarée sont dessinés à part ; cela ne signifie pas qu’ils ne sont pas coordonnés. Aucun lien n’est déduit des grades ni des noms seuls. Aucun fichier d’agent n’est modifié.

## Missions : qui doit avancer

La rubrique **Missions** lit les paires déclarées dans `ai-memory/paire.md` et les dossiers `handoff` des deux côtés. Chaque mission ouverte est un dossier posé devant celui qui doit avancer : le pilote, un compagnon, ou toi quand la dernière revue dit « décision opérateur nécessaire ». Le dépôt le plus récent donne le sens de l’attente. Une petite horloge signale une mission sans mouvement depuis plus de sept jours.

Une mission close ne s’affiche plus, même si ses fichiers ne sont pas encore rangés : une revue « Verdict : accepté », un complément dont le titre dit la mission abandonnée ou un fichier de clôture suffit. Les fichiers rangés dans `_clos` ne comptent pas.

Un clic sur un dossier ouvre ses actions dans le volet, sans défiler :

- **Relancer** celui qui doit avancer.
- **Arrêter la mission**, en deux clics : celui qui la conduit note ta décision et range les fichiers. Rien n’est effacé.
- **Répondre** à une question posée à l’opérateur, avec la question sous les yeux. Ta réponse part mot pour mot.
- **Lire le dernier fichier**.
- **Demander au pilote de faire le tri**, quand des missions n’avancent plus. Il propose, tu décides.

**Nouvelle mission** : choisis un compagnon et écris ce que tu attends. La demande part toujours au responsable de son département, qui ouvre la mission, la suit et la clôt. Le responsable est le pilote qui y mène le plus de compagnons, d’après `equipe.md` et `paire.md`. Un compagnon sans responsable ne reçoit rien : ajoute-le d’abord à une équipe. Si le responsable et le compagnon ne sont pas encore en paire, AIOS ouvre aussi le terminal du compagnon, car chacun écrit seulement dans son propre `paire.md`.

Si la demande est grande, le responsable montre d’abord un plan de deux à huit étapes, que tu approuves une fois. Chaque étape devient une mission à part. Sa demande porte alors ces lignes, qu’AIOS lit pour afficher l’avancement :

```
Plan : Refonte du site
Étape : 2 sur 3
## Le plan
1. Alice : les textes validés
2. Damien : la maquette
3. Damien : la mise en ligne
```

À la fin du plan, le responsable réunit les résultats de toutes les étapes en un seul livrable, rangé dans `livrables/` de son dossier. Sa dernière revue porte alors deux lignes qu’AIOS lit :

```
Plan : Refonte du site
Livrable : livrables/refonte-du-site.md
```

La vue Missions montre ce plan pendant 30 jours sous « Plans terminés », avec « Lire le livrable » pour un fichier `.md` ou `.txt` du dossier du responsable. Si toutes les étapes sont acceptées sans livrable, « Demander le livrable » le réclame.

**La relecture du Responsable qualité.** Un plan est relu par un regard neuf à deux moments seulement : avant un choix important de ta part (un concept, un prix, une promesse), puis sur le livrable final. Une mission simple n’y passe pas, et le responsable vérifie seul les autres étapes.

1. Le responsable prépare le document, dépose une demande dans `livrables/relecture/` et s’arrête.
2. AIOS ouvre le Responsable qualité. Il vérifie que le document répond à ta demande de départ, que les chiffres et les sources tiennent d’une étape à l’autre, et qu’aucune promesse n’est intenable. Il ne vérifie rien sur internet.
3. AIOS réveille le responsable avec cet avis. Il corrige une seule fois, puis te présente le choix ou le livrable, avec l’avis en deux lignes.

AIOS doit être ouvert pour enchaîner ces temps, même si les échanges entre paires sont éteints. Si l’avis ne vient pas après deux essais, le responsable continue et te le dit. Si tu écris toi-même dans le terminal du responsable, l’avis y est posé sans être envoyé : tu appuies sur Entrée. Une demande née sans terminal ouvert sur cet ordinateur attend 30 minutes, car un autre ordinateur s’en charge peut-être.

Pendant la relecture, le responsable est assis à la table du Responsable qualité sur le Plateau, même si son terminal est ouvert. Il regagne son bureau dès que l'avis est rendu.

Un plan ouvert avant cette règle la reçoit à la relance ou au réveil suivant du responsable. Pour ne pas attendre, ouvre une de ses missions et clique sur « Transmettre la relecture finale ».

**La pastille du menu Missions** compte ce que tu n’as pas encore ouvert : une mission simple terminée, le livrable d’un plan, une question qui t’attend. Les étapes intermédiaires d’un plan n’y comptent pas. Elle baisse dès que tu ouvres l’élément. Ce qui était terminé avant le premier démarrage de cette version ne compte pas.

AIOS n’écrit dans aucun dossier d’agent : chaque action ouvre le terminal de celui qui doit agir, avec la demande. Si ce terminal est déjà ouvert, la demande y est écrite sans être envoyée, et tu l’envoies avec Entrée.

## Choisir le CLI

Dans **Espace personnel / Réglages**, choisir Claude CLI, Codex CLI ou Gemini (Antigravity) parmi les outils disponibles. Le choix est conservé avec les autres paramètres et s’applique aux prochaines ouvertures et demandes de mise à jour. **Actualiser** relance la détection ; AIOS vérifie la présence de l’exécutable et sa réponse à `--version`, sans démarrer de conversation IA. Avoir l’application Desktop seule ne suffit pas. La disponibilité du compte et ses droits sont vérifiés par le CLI pendant sa session.

Si le CLI choisi disparaît, AIOS demande d’en choisir un autre sans basculer silencieusement. Une session déjà en cours garde son outil ; il faut l’arrêter avant d’en ouvrir une autre pour le même agent avec un autre CLI. Les anciens passages de ce guide qui mentionnent Claude s’appliquent aussi au CLI choisi pour l’ouverture et la préparation d’une mise à jour. Aucune option de contournement des permissions n’est ajoutée.

**Une IA par compagnon.** Dans les réglages d’un compagnon (⚙), **IA de ce compagnon** remplace l’outil par défaut pour lui seul : ouverture, accords, réponses, mise à jour, tournée, réunion. Le choix est rangé dans la configuration d’AIOS, sur cet ordinateur ; rien n’est écrit chez l’agent. Si cette IA n’est plus disponible, AIOS le dit et n’en ouvre pas une autre à sa place. La mémoire et les règles suivent le compagnon d’une IA à l’autre ; ses connecteurs se règlent dans chaque IA.

**Un modèle par compagnon.** Par défaut, tout est en **Automatique** : l’IA choisit son modèle. Pour en choisir un, ouvrir **Son modèle** dans les réglages du compagnon (⚙) ou sur sa fiche de la Carte ; pour toute l’équipe, **Carte / Toi / Modèle de l’équipe**, avec les exceptions visibles. Le choix est écrit chez l’agent, dans `ai-memory/modele.md` : il vaut sur tous les ordinateurs où AIOS ouvre cet agent. Il y a une ligne par IA, parce qu’un modèle ne vaut que pour la sienne.

Codex et Gemini donnent la liste de leurs modèles ; Claude n’en donne pas, AIOS propose donc ses familles (Opus, Sonnet, Haiku, Fable, toujours en dernière version) et **Autre modèle…** pour taper un nom exact. Si le modèle n’est pas, ou plus, disponible, la demande n’est pas perdue : Claude continue avec son modèle par défaut, et pour Codex ou Gemini AIOS relance la même demande une seule fois, sauf si quelqu’un a déjà écrit dans le terminal. Le réglage revient à **Automatique**, et le terminal et la Carte le disent.

Ce choix vaut pour les sessions ouvertes par AIOS. Une tâche programmée ou une conversation ouverte directement dans l’app de l’IA garde le modèle réglé là-bas. Le refus d’un modèle a été vérifié avec Claude ; avec Codex et Gemini, il ne l’a pas encore été sur un compte réel.

**Gemini.** AIOS lance Antigravity CLI (`agy`), qui a remplacé Gemini CLI le 18/06/2026 pour les comptes gratuits et Google One. La connexion au compte Google se fait dans le terminal, à la première ouverture ; AIOS ne lit ni ne garde aucun identifiant. Le Responsable qualité ne tourne pas sous Gemini, parce qu’AIOS ne sait pas encore y limiter ses droits à la lecture des dossiers de l’équipe : il prend Claude CLI ou Codex CLI, s’il y en a un. Gemini n’a pas encore été essayé avec un compagnon réel.

Le protocole d’essai des noyaux est décrit dans [TEST-LECTURE-NOYAUX.md](TEST-LECTURE-NOYAUX.md). Il ne remplace pas les fichiers d’instructions actuels des agents.

## Installation et premier démarrage

L’objectif est de distribuer une application locale avec une installation guidée, sans outils de développement à installer manuellement. Le format de distribution reste à valider.

Au premier démarrage, sélectionner le répertoire contenant les agents, par exemple le répertoire Claude ou Codex. AIOS recherche les instances compatibles, indique les fichiers manquants et permet de vérifier les dossiers détectés. Les exemples et les gabarits ne doivent pas être présentés comme des agents actifs.

## Superviser les agents

L’accueil rassemble les demandes en attente, avec le nom de l’agent, la compétence concernée, le type de demande et sa date. Les attentes envers un tiers sont distinguées des décisions à prendre par l’opérateur.

Ouvrir une demande donne accès au contexte, aux références et au texte source. Une donnée absente, illisible ou ancienne est signalée explicitement. AIOS montre ce que les fichiers déclarent, pas une présence en ligne supposée de l’agent.

## Enregistrer une décision

Dans **Interventions** ou la fiche d'un compagnon, AIOS affiche les recommandations explicites des points chauds, des rapports et du registre des demandes/évaluations. Le bouton **Accepter et transmettre au terminal** ouvre un récapitulatif de la proposition, de sa source et du message destiné au CLI. La confirmation permet soit **Accepter seulement**, soit **Accepter et transmettre au terminal** ; aucun accord n'est enregistré avant ce choix.

L'écriture crée un reçu JSON dans `ai-memory/decisions-operateur-aios/`, avec date, compte Windows, texte accepté, référence et empreinte de la source. Les fichiers existants, le rapport, les grades et les capacités ne sont pas réécrits. Le statut affiché est **accord enregistré, à prendre en compte**, pas « exécuté » ou « décision close ». Le reçu est consultable et conservé ; confirmer deux fois le même point ne crée pas deux accords.

Une recommandation absente, déclarée non préparée ou associée à un identifiant ambigu ne propose pas d'acceptation. Si la source change entre affichage et confirmation, l'accord est refusé et il faut actualiser. Les rapports renouvelés ont une nouvelle identité de décision pour éviter de réutiliser un ancien accord. Le mode navigateur reste en lecture seule.

La graine doit contenir `noyau/accords-operateur.md` et son déclencheur pour la lecture de ces reçus au rituel. AIOS avertit dans le récapitulatif si ces éléments ne sont pas présents : l'accord peut être conservé, mais sa prise en compte demandera une mise à jour de l'agent ou une lecture explicite du reçu dans sa session. Le prototype ne migre aucun agent de lui-même. Le changement de graine correspondant est préparé, pas encore publié dans une version stable.

L'agent vérifie le reçu et son adéquation à la décision actuelle avant de journaliser l'accord et de mettre à jour la source. Une action externe exige toujours le périmètre et les autorisations adéquats. Le bouton ne déclenche pas automatiquement l'action recommandée.

Dans le récapitulatif, **Accepter seulement** conserve l'accord sans terminal. **Accepter et
transmettre au terminal** ouvre le CLI choisi avec le message présenté. Ce message cite le point
et la recommandation acceptée, puis demande de vérifier et prendre en compte l'accord. Si une session existe déjà, AIOS prépare le message à côté de ce
terminal sans l'envoyer tout seul. Vérifier que le CLI attend une consigne, puis cliquer sur
**Envoyer dans le terminal**. Le message part dans la session et le panneau de cet accord se ferme.
Ne pas l'envoyer dans une invite shell.
Une ouverture échouée laisse l'accord enregistré ; **Transmettre l'accord au terminal** permet de
réessayer depuis la décision. Un CLI ouvert n'est pas une prise en compte confirmée par le modèle.

Cette première écriture se limite à la création des reçus. Le contrat est décrit dans [DECISIONS.md](DECISIONS.md).

Le reçu est préparé dans un fichier temporaire puis publié par renommage après une nouvelle vérification de la source. Aucun fichier existant n'est remplacé : il n'y a pas de sauvegarde de source à restaurer. Les futures modifications de plusieurs fichiers nécessiteront leur propre récupération.

L’agent prendra connaissance de la décision à sa prochaine lecture des fichiers. AIOS peut écrire le message d’accord dans le terminal ouvert ; il ne pilote pas la suite du travail de l’agent.

## Missions, installation et mises à jour

La création de missions, l’installation de graines depuis GitHub et les migrations sont prévues après la supervision. Leurs formats et parcours restent à définir. Une mise à jour devra distinguer les fichiers de la graine, les personnalisations et la mémoire de l’instance.
