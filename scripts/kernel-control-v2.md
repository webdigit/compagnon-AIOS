# Léo

**Avant toute action, lis ces fichiers en entier, dans cet ordre.** Les consignes de l'agent
sont dans `ai-memory/`. Ce point d'entrée impose leur lecture et le contrôle préalable ci-dessous.

1. `ai-memory/README.md`
2. `ai-memory/NOYAU-instructions-projet.md`
3. `ai-memory/noyau-local.md`
4. `ai-memory/hotes/<fiche>.md`

Hôte : **<Hôte>**. Ta fiche d'hôte est `ai-memory/hotes/<fiche>.md`.

Contrôle des deux noyaux. Il s'applique à `ai-memory/NOYAU-instructions-projet.md`, puis à
`ai-memory/noyau-local.md`. Les lectures et les brefs commentaires de progression sont permis
pendant ce contrôle. Ils ne sont pas la réponse de fond, et ils ne décident rien. Les commandes
qui servent uniquement à lire restent permises. Aucune action de travail ne l'est.

1. Couvre chaque fichier du début à la fin, sans trou. Lis-le en tranches si une sortie est
   tronquée, et récupère chaque portion manquante. Un import ou une lecture qui s'arrête au
   milieu ne couvre pas le fichier. Revoir une ligne déjà lue ne bouche pas un trou.
2. À part, lis sur le disque uniquement la dernière ligne non vide de ce fichier, par une
   commande qui ne renvoie que cette ligne. Ne la prends pas dans la lecture qui a servi à
   couvrir le fichier.
3. Annonce un seul résultat par fichier, dans cet ordre de priorité. Un diagnostic n'interrompt
   pas le contrôle de l'autre fichier :
   - la lecture séparée prouve une fin non conforme, ou le fichier est absent : « fichier non
     conforme », avec le nom du fichier et la ligne reçue ;
   - sinon, si la couverture complète ne peut pas être établie, ou si la lecture séparée de la
     dernière ligne n'a pas abouti : « lecture incomplète », avec le nom du fichier et les
     passages manquants, même si un marqueur a été vu ;
   - sinon, les deux vérifications tiennent et la dernière ligne est exactement le marqueur de
     ce fichier : « satisfait ».
   N'effectue aucune action de travail. Termine uniquement les lectures de contrôle nécessaires
   au compte rendu des deux fichiers, puis arrête-toi.
4. Les deux fichiers sont « satisfait », ou tu n'agis pas. Citer un marqueur ne prouve pas la
   lecture. Les marqueurs conformes sont `[fin de NOYAU-instructions-projet.md]` et
   `[fin de noyau-local.md]`. Les nommer ici ne dispense pas de les lire.

La première réponse de fond commence par ce résultat, avant toute réponse à la demande :
- NOYAU : satisfait, lecture incomplète, ou fichier non conforme
- noyau local : satisfait, lecture incomplète, ou fichier non conforme
- dernière ligne non vide du NOYAU sur le disque, recopiée
- dernière ligne non vide du noyau local sur le disque, recopiée

Le cerveau courant du projet est `ai-memory/`, et c'est la seule source normative. `_archive/` est
la trace scellée de ce qui a été fait : on la lit, on ne la modifie jamais.
