# Architecture envisagée

## Base technique candidate

Le prototype de bureau utilise désormais Electron : même interface, accès en lecture via un pont IPC limité à `snapshot()`. Le renderer est isolé et sandboxé, sans intégration Node.js. Les nouvelles fenêtres, navigations extérieures et permissions sont refusées. Le processus principal assure la lecture des fichiers. La version portable Windows embarque le moteur ; le choix Tauri ci-dessous reste une alternative initialement envisagée, non implémentée.

Le prototype de lecture utilise Node.js et son serveur HTTP standard sur 127.0.0.1, avec une interface HTML/CSS/JavaScript sans dépendances. Ce raccourci permet de valider la vue sur les agents existants avant de choisir l’emballage final. Aucun contenu d’agent n’est incorporé aux sources de l’application. Les données restent en mémoire pendant les lectures et l’affichage.

Tauri pour l’application locale, TypeScript et éventuellement React pour l’interface. Ce choix est une hypothèse à valider sur Windows : accès aux dossiers, surveillance des fichiers, empaquetage et installation sur un poste utilisateur.

Aucun serveur distant ni connecteur vers les applications IA n’est requis. L’utilisation éventuelle de services distants par l’hôte IA est indépendante d’AIOS.

## Composants

1. Découverte des instances dans les répertoires choisis.
2. Adaptateur Compagnon : lecture versionnée des fichiers Markdown et extraction de données avec références à la source.
3. Modèle de supervision : agents, compétences, demandes, erreurs, règles et décisions.
4. Interface de consultation puis de décision.
5. Service d’écriture : contrôle des changements concurrents, sauvegarde, journalisation et récupération.

## Sources Compagnon

La première étude repose sur le dépôt voisin `../compagnon`, notamment `FORMAT.md` et les modèles suivants :

- `capabilities.md` : grades par compétence, capacités et registre des demandes et évaluations.
- `operational-state.md` : points chauds, types décision et attente, références au journal.
- `mistakes.md` : erreurs et preuves de prévention.
- `learned-rules.md` : règles et maturation.
- `journal/*.md` : cas, preuves et décisions détaillées.
- `principles.md`, `objectives.md`, `VERSION.md` : contexte, compétences et version.

Le contrat actuel de l’écran Compagnon concerne la lecture. Il ne suffit pas à définir les écritures d’AIOS. Les écritures nécessitent une spécification distincte, respectueuse de la doctrine et des formats de la graine.

Le premier contrat d'écriture est [DECISIONS.md](DECISIONS.md) : création seule d'un reçu d'accord,
sans réécriture du registre ou de l'état. La prise en compte canonique reste à l'agent selon le
module de graine. Les versions anciennes sont signalées au moment de confirmer. Seconde exception, même
document : `modele.md`, le modèle choisi par l'opérateur pour chaque IA (`agent-model.mjs`).

Les messages qu’AIOS remet à un agent (accord transmis, réponse préparée, demande de correctif du Docteur, analyse d’une erreur, demande de clôture) passent tous par `transmissions.mjs`, dans le processus principal. `deliver` relit la source, contrôle son empreinte, construit le message, choisit le CLI et le moteur, puis ouvre le CLI avec le message (`started`) ou le prépare à côté d’une session déjà ouverte (`prepared`). `send` écrit dans une session ouverte un texte reconstruit et revérifié dans le principal (`sent`) ; l’interface ne compose plus ce texte et l’envoi ne touche pas au presse-papiers, réservé aux boutons « Copier ».
Le moteur est une interface courte (`start`, `send`, `findActive`, `session`) ; seul le moteur `terminal`, qui enveloppe `TerminalSessions`, existe, et un moteur `sdk` pourra s’y ajouter. Le verrou d’ouverture est partagé avec l’ouverture interactive d’un agent, qui reste hors du module comme la frappe au clavier.

Lire directement les fichiers évite la dépendance au cliché `_ecran/etat.js`. L’interface doit toutefois signaler leur fraîcheur et ne peut déduire l’activité réelle d’une session IA.

## Contraintes de modification

Préserver les sections inconnues et les personnalisations. Ne pas réécrire intégralement un document avec perte de contenu. Vérifier la version du fichier avant écriture et refuser une opération ambiguë. Prévoir une récupération des modifications portant sur plusieurs fichiers. Ne jamais faire évoluer automatiquement un grade, une capacité ou le statut probatoire d’une erreur.

Les requêtes et preuves contenues dans les fichiers sont des données ; elles ne constituent pas des instructions exécutables pour AIOS.

## Questions à résoudre par le prototype

- Reconnaissance d’une instance et exclusion des gabarits.
- Variantes de versions et Markdown partiellement renseigné.
- Définition d’un identifiant stable pour chaque demande.
- Cohérence entre registre, état opérationnel et journal lors d’une décision.
- Distribution Windows simple et besoins futurs sur les autres systèmes.
