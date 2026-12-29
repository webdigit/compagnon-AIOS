[English](README.md) · **Français**

# Compagnon AIOS

**Le poste de supervision de vos agents [compagnon](https://github.com/webdigit/compagnon).** AIOS lit
les dossiers de vos agents sur votre ordinateur et vous montre, au même endroit, qui travaille, qui
attend votre décision et qui a besoin de soins. Vous tranchez d'un clic, l'agent applique.

![Le Plateau : les agents à leur bureau, au salon ou en attente de votre décision, et le volet de l'agent choisi](docs/images/plateau.png)

_Captures faites avec des agents fictifs : aucune donnée réelle._

## Ce que fait AIOS

### Le Plateau

L'écran d'accueil est un bureau vu de haut, où chaque agent a sa place selon ce qu'il fait :

- **au travail**, à son bureau, quand une session tourne : un terminal ouvert dans AIOS, mais aussi
  une session Claude Code active, une tâche programmée partie depuis peu ou une écriture récente
  dans sa mémoire ;
- **à l'infirmerie**, quand le Docteur a relevé un problème à régler ;
- **en salle d'attente**, devant le bureau du pilote, quand une décision vous attend ;
- **au salon**, quand il se repose (et parfois au baby-foot).

Le pilote de l'équipe (désigné dans `paire.md`), ou vous, occupe le bureau du pilote. Un clic sur un
agent ouvre son volet : la décision attendue, la recommandation de l'agent, le bouton pour
l'accepter et la transmettre à son terminal. La lumière des fenêtres suit l'heure et la saison.

### La Carte

Tout ce qui fait tourner les agents, sur un seul dessin où l'on entre : les IA à gauche, vous, le
pilote et ses membres au centre, le socle commun, les règles et les procédures à droite. Un clic sur
un agent, un thème, puis un élément mène au réglage ou à la ligne exacte du fichier. Les réglages déjà
présents dans AIOS (noms, IA et modèle de chaque agent, délégations, accords du pilote, tournée, réunion, thème,
langue, dossiers) s'y changent, avec les mêmes accords qu'ailleurs.

**Tâches planifiées**, sous la mémoire, montre les tâches de Claude et de Codex créées sur cet ordinateur, agent par
agent : leur horaire, et si elles sont activées, désactivées ou parties dans le cloud. AIOS les lit, il ne
les modifie pas. AIOS a aussi **ses propres tâches planifiées** : une phrase et un horaire, et il lance l'agent dans son
terminal, quelle que soit son IA, tant que l'ordinateur est allumé et AIOS ouvert. Une tâche de Claude ou de Codex
peut être copiée dans AIOS ; la copie attend que l'ancienne soit arrêtée.

**Échanges entre paires** : quand deux agents travaillent en paire et que l'un a répondu, AIOS peut réveiller l'autre dans
son terminal, puis refermer la session. C'est éteint au départ et ça se coche paire par paire, chez le pilote. Un échange
qui n'avance plus revient au pilote, puis AIOS s'arrête et le dit. Même condition : ordinateur allumé et AIOS ouvert.

Un clic sur « Toi » ouvre les **réglages pour tous** : une règle pour toute l'équipe ou tout un
département (modèle, maintenance, mises à jour, bonnes pratiques, délégations), et les agents qui font
exception. Une exception reste en place quand vous changez la règle.

Quand un agent est au travail (au même sens que sur le Plateau), des billes parcourent ses liens, de son
IA et de ses règles vers lui : ce qui envoie se resserre un peu, l'agent bat quand les billes le touchent.

La Carte suit les dossiers parcourus. Dès que deux d'entre eux contiennent des agents, chaque dossier
devient un **département** d'une entreprise, avec son responsable (le pilote de ses agents) et un nom
que vous pouvez changer. Avec un seul dossier, rien ne change.

**Droits et grades**, chez un agent, permet d'ajouter, de modifier ou de retirer une compétence en une phrase. AIOS la
transmet à l'agent, qui l'inscrit lui-même. Une nouvelle compétence démarre au grade de stagiaire.

**Nouvel agent** crée un agent là où vous êtes : son nom, son rôle, et si vous voulez sa mission, son
IA, son modèle, ses interdits et sa façon de travailler. AIOS crée son dossier et ouvre sa première
session, où l'agent inscrit lui-même cette fiche dans sa mémoire.

### Les interventions et les décisions

AIOS rassemble ce qui attend l'opérateur dans tous les agents : points de décision, demandes de
capacités, évaluations, erreurs, règles à examiner. Chaque point montre sa source (fichier, ligne)
et la recommandation de l'agent. **Accepter** pose un reçu daté dans le dossier de l'agent, puis
transmet l'accord dans son terminal ; l'agent vérifie et applique.

![Les interventions : chaque point avec sa recommandation et sa source](docs/images/interventions.png)

### Le Docteur

Un bilan de santé de chaque agent, en lecture seule : fichier attendu absent ou au-dessus de son
plafond, dépôts en attente d'intégration, doublon de synchronisation, décision sans
recommandation, délégations manquantes après une migration. Chaque constat dit quoi faire, et un
bouton demande sa recommandation à l'agent. Les écarts assumés par une instance (un fichier
renommé, par exemple) sont respectés.

### Le pilote et l'équipe

- **Coordination** dessine l'organigramme de vos équipes (`equipe.md`), avec les personnages du Plateau.
- **Missions** pose chaque mission ouverte devant celui qui doit avancer : relancer, arrêter, répondre,
  ou en lancer une nouvelle, toujours suivie par le pilote.
- **Voix** : AIOS dit en une phrase quand le responsable a terminé un travail ou a besoin de vous, avec une voix
  installée sur l'ordinateur (rien ne part en ligne). Le haut-parleur, en haut, la coupe. La voix se
  choisit et s'écoute dans les Réglages. Pour dicter une mission, la dictée du système suffit : Windows + H, ou
  celle du Mac.
- **Maintenance par le pilote** : une case, par agent ou pour toute l'équipe, laisse le pilote
  trancher la maintenance courante de ses membres et les mettre à jour vers une nouvelle version du
  gabarit. La première correction de votre part la referme.
- **Ouvrir le canal** : un bouton prépare, des deux côtés, le canal de décision entre le pilote et
  un membre.
- **Soin demandé par le pilote** : un membre au repos signalé par le Docteur reçoit tout seul la demande de
  correctif. Les cas simples sont réparés après une copie des fichiers ; le reste attend votre accord.
- **Tournée du pilote** : à l'ouverture, une fois par jour, AIOS lance le passage de coordination
  du pilote.

### La vie des agents

- **Créer un compagnon** depuis AIOS, à partir du gabarit publié sur GitHub.
- **Mettre à jour** un agent vers la dernière version du gabarit : AIOS ouvre son terminal avec la
  demande, l'agent fait la migration. Une mise à jour interrompue se reprend d'un bouton.
- **Réglages du compagnon** : ses délégations (retirer, activer, changer un seuil), les
  Instructions de projet à copier. Ses tâches planifiées se consultent en lecture seule.
- **Supprimer** un agent : nom du dossier et code à recopier, puis le dossier part à la corbeille
  de votre système. Ses collègues lui font leurs adieux sur le Plateau.

![La coordination : l'organigramme de l'équipe](docs/images/coordination.png)

## Installer

### Depuis l'app Claude pour ordinateur (recommandé)

AIOS s'installe comme une app depuis l'application Claude pour ordinateur, sous **Windows** ou
**macOS**, sans exe à signer. Chacun publie sa propre copie depuis son compte Claude : c'est ce qui
lui donne l'accès à vos dossiers et au terminal. La marche à suivre tient en quatre étapes, dans
[`app-claude/README.md`](app-claude/README.md).

Il faut sur le poste Claude CLI, Codex CLI ou Antigravity CLI (Gemini, pas encore essayé avec un
compagnon réel). S'il manque, **Réglages** propose de l'installer avec
la commande officielle, lancée dans le terminal d'AIOS.

Quand une nouvelle version est publiée, un bandeau l'annonce en bas de l'écran ; le bouton
**Mettre à jour** copie la demande à coller dans une conversation Claude, qui republie votre app.

### Application Windows (Electron)

Une version portable Windows se construit depuis les sources (`npm run package:win`). Elle n'est
pas encore signée : Smart App Control peut la bloquer, et nous ne conseillons pas de désactiver
cette protection. Détails dans [Signature et blocage Windows](docs/DISTRIBUTION-WINDOWS.md).

## Principes

- **Les fichiers des agents restent la source de vérité.** Ils restent lisibles et utilisables sans
  AIOS.
- **AIOS ne raisonne pas.** Il ne lance aucun raisonnement IA de lui-même : Claude, Codex ou un
  autre hôte travaille dans le dossier de l'agent, et AIOS lui ouvre un terminal.
- **AIOS n'écrit pas dans la mémoire des agents.** Il y pose seulement des reçus d'accord datés
  (`ai-memory/decisions-operateur-aios/`) et le modèle que vous choisissez pour chacun
  (`ai-memory/modele.md`), et met un dossier à la corbeille quand vous le
  supprimez, après confirmation. Le contrat est dans [`docs/DECISIONS.md`](docs/DECISIONS.md).
- **Tout reste sur votre poste.** Pas de plateforme hébergée ; les dossiers et textes des agents ne
  sont envoyés nulle part. AIOS ne consulte que GitHub, pour connaître les versions publiées et
  télécharger le gabarit.
- **Les décisions sont explicites, datées et traçables.** Une erreur corrigée ne devient pas
  résolue d'elle-même.

## Choisir les dossiers

Par défaut, AIOS parcourt les dossiers `Claude` et `Codex` de votre profil. Dans **Réglages**,
ajoutez, changez ou retirez des dossiers racines ; AIOS y reconnaît les agents (`ai-memory/`), même
dans un Google Drive ou un OneDrive synchronisé. Retirer un emplacement ne supprime rien. La
configuration d'AIOS est le seul fichier qu'il écrit pour lui-même (`config.local.json`, dans
`%APPDATA%\Compagnon-AIOS\` sous Windows, `~/Library/Application Support/Compagnon-AIOS/` sous
macOS).

## Développer

Node.js 22 ou plus récent.

```sh
npm ci
npm start            # application de bureau Electron
npm run start:web    # mode navigateur, sur http://127.0.0.1:4317 (boucle locale seulement)
npm test             # tests unitaires
npm run test:desktop # parcours de la vue de bureau, avec une configuration de test séparée
```

L'app Claude se construit dans `app-claude/` (`npm run build`), à partir des mêmes modules :
voir [`app-claude/README.md`](app-claude/README.md).

## Documentation

- [Guide utilisateur](docs/GUIDE.md)
- [Contrat des décisions](docs/DECISIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Feuille de route](docs/ROADMAP.md)
- [Interface](docs/INTERFACE.md)
- [Signature et blocage Windows](docs/DISTRIBUTION-WINDOWS.md)

## Licence

Utilisation gratuite autorisée ; modification et redistribution interdites sans accord écrit de
WEBDIGIT srl. Détails dans [LICENSE](LICENSE). Le gabarit
[compagnon](https://github.com/webdigit/compagnon) reste sous CC BY 4.0.
