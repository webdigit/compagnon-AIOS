# Guide utilisateur — Compagnon AIOS

Le prototype actuel offre une consultation en lecture seule, en application de bureau Electron ou dans le navigateur. Son lancement est décrit dans le README. La version portable Windows se lance avec `Compagnon-AIOS.exe` et ne nécessite pas Node.js installé séparément. Sélectionner un agent à gauche, filtrer la file par type ou rechercher un terme ; « Consulter la source » affiche le fichier brut. Le bouton Actualiser et une relecture toutes les 15 secondes permettent de suivre les modifications locales.

Les sections suivantes décrivent le fonctionnement cible ; les décisions, missions, installations et mises à jour ne sont pas encore disponibles.

## Navigation du bureau 0.2

Le Bureau affiche les compagnons et leurs points à suivre. Cliquer sur une carte ou un nom dans la barre latérale ouvre sa vue de consultation et renseigne l’inspecteur. Interventions rassemble la liste filtrable ; cliquer sur une ligne ouvre le texte original. Dossiers donne accès aux fichiers sources. Réglages montre les chemins actuellement parcourus et les limites de lecture. Les modules marqués « À venir » présentent uniquement les fonctionnalités envisagées : ils ne modifient aucun fichier.

## Installation et premier démarrage

L’objectif est de distribuer une application locale avec une installation guidée, sans outils de développement à installer manuellement. Le format de distribution reste à valider.

Au premier démarrage, sélectionner le répertoire contenant les agents, par exemple le répertoire Claude ou Codex. AIOS recherche les instances compatibles, indique les fichiers manquants et permet de vérifier les dossiers détectés. Les exemples et les gabarits ne doivent pas être présentés comme des agents actifs.

## Superviser les agents

L’accueil rassemble les demandes en attente, avec le nom de l’agent, la compétence concernée, le type de demande et sa date. Les attentes envers un tiers sont distinguées des décisions à prendre par l’opérateur.

Ouvrir une demande donne accès au contexte, aux références et au texte source. Une donnée absente, illisible ou ancienne est signalée explicitement. AIOS montre ce que les fichiers déclarent, pas une présence en ligne supposée de l’agent.

## Enregistrer une décision

L’opérateur consulte les éléments utiles, choisit une réponse et vérifie les modifications proposées. AIOS enregistre la décision dans les fichiers de l’instance avec sa date, son auteur et ses références.

Les fichiers concernés et les règles de traçabilité seront précisés par le contrat d’écriture. Avant cette étape, le prototype reste en lecture seule.

Une modification intervenue entre la lecture et l’enregistrement impose de relire la version actuelle. Une sauvegarde récupérable précède les modifications. Si une décision demande plusieurs écritures, un échec partiel doit être visible et récupérable.

L’agent prendra connaissance de la décision à sa prochaine lecture des fichiers. AIOS ne commande pas directement les sessions Claude ou Codex.

## Missions, installation et mises à jour

La création de missions, l’installation de graines depuis GitHub et les migrations sont prévues après la supervision. Leurs formats et parcours restent à définir. Une mise à jour devra distinguer les fichiers de la graine, les personnalisations et la mémoire de l’instance.
