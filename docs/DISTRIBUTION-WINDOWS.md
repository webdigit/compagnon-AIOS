# Distribution Windows : signature et Smart App Control

## Diagnostic du 30 octobre 2026

L’exécutable portable 0.3.0 et le moteur Electron téléchargé sont non signés (`Get-AuthenticodeSignature : NotSigned`). Le journal `Microsoft-Windows-CodeIntegrity/Operational` contient les événements 3033 et 3077 visant Compagnon-AIOS.exe. Windows refuse son chargement selon la politique d’intégrité de code. La génération du paquet n’est donc pas une validation de distribution.

Aucun certificat de signature de code n’a été trouvé dans les magasins personnels utilisateur et machine de ce poste. Aucun outil SignTool ou Azure CLI n’a été trouvé dans les emplacements vérifiés. Aucun compte de signature existant n’est confirmé par l’opérateur.

Le blocage n’est pas résolu à ce stade. Aucun contrôle Windows n’a été désactivé, aucune exception créée et aucun certificat de confiance ajouté.

## Prérequis extérieur : une identité d’éditeur

La voie proposée pour Webdigit est Microsoft **Artifact Signing**, profil **Public Trust**. La disponibilité annoncée inclut les organisations de l’Union européenne, sous réserve de validation et des conditions du service. Il faut un compte et un abonnement Azure, puis faire valider l’identité légale de l’éditeur. Ce service externe de signature ne change pas le fonctionnement local d’AIOS.

La création de l’abonnement, la facturation, l’acceptation des conditions et la transmission de justificatifs d’identité doivent être réalisées par l’opérateur. Aucune de ces démarches n’a été effectuée automatiquement. Un certificat de signature de code RSA fourni par une autorité reconnue constitue une autre voie.

Un certificat autosigné ne remplit pas les exigences de confiance publiques de Smart App Control. Un installateur, un changement de nom ou une nouvelle compilation ne remplace pas la signature. SmartScreen et Smart App Control sont deux contrôles distincts : une signature ne garantit pas l’absence immédiate d’avertissement SmartScreen.

## Chaîne de livraison

1. Finaliser et empaqueter les sources.
2. Signer les binaires distribués avec l’identité validée et un horodatage. Préserver les signatures valides déjà présentes.
3. Vérifier toutes les signatures avec `scripts/check-windows-signatures.ps1`.
4. Tester la distribution sur un poste où Smart App Control est actif.
5. Signer également le futur installateur, puis publier uniquement les artefacts vérifiés dans une Release GitHub.

Le script `scripts/sign-windows.ps1` prépare la voie d’un certificat de signature installé dans le magasin utilisateur avec clé privée accessible, avec SignTool et l’URL d’horodatage fournis explicitement. Il ne crée pas de certificat et n’installe pas de racine de confiance. Il n’a pas pu être testé avec une vraie signature en l’absence de certificat.

Pour Artifact Signing, le branchement final utilisera le profil et les identifiants publics du compte validé, selon le guide Microsoft ; il ne faut pas inventer ces valeurs ni mettre de clé privée dans le dépôt. Ne pas exécuter le script de certificat local en supposant qu’il configure Artifact Signing.

## Branchement Artifact Signing (préparé le 1er novembre 2026)

Décision de l'opérateur : la distribution doit tourner sur d'autres postes que le sien, donc signature Public Trust via Artifact Signing au nom de WEBDIGIT srl.

Côté poste de build, une fois le compte validé :

1. `winget install -e --id Microsoft.Azure.ArtifactSigningClientTools` (SignTool compatible, dlib, runtime .NET 8).
2. Installer Azure CLI puis `az login` avec le compte qui porte le rôle **Artifact Signing Certificate Profile Signer**.
3. Copier `scripts/artifact-signing.example.json` vers `.local/artifact-signing.json` (ignoré par git) et renseigner l'Endpoint de la région du compte (ex. West Europe : `https://weu.codesigning.azure.net`), le nom du compte et le nom du profil.
4. `npm run package:win`, puis `npm run sign:win -- ./dist/v<version>/Compagnon-AIOS-win32-x64`.

Le script `scripts/sign-windows-artifact.ps1` signe chaque `.exe`, `.dll` et `.node` non signé avec horodatage `http://timestamp.acs.microsoft.com`, conserve les signatures valides existantes, refuse de remplacer une signature invalide et termine par `check-windows-signatures.ps1`. Les certificats Artifact Signing ne vivent que trois jours : l'horodatage est obligatoire. Non testé tant que le compte n'est pas validé.

## Voie retenue : Microsoft Store (1er novembre 2026)

Artifact Signing (environ 10 $/mois) est mis en attente : l'opérateur préfère une voie gratuite tant que l'application n'a pas de revenu. Les applications MSIX publiées sur le Store sont signées par Microsoft, ce qui satisfait Smart App Control sans certificat acheté.

Compte développeur Store (entreprise, gratuit) créé le 1er novembre 2026 :

- Compte Entra : contact@webdigit.be, tenant contactwebdigit.onmicrosoft.com (e37605c4-6c7b-4cb0-affa-92bbe0eba2e4).
- Nom d'éditeur public : WEBDIGIT SRL (« WEBDIGIT » seul était déjà pris).
- D-U-N-S utilisé : 371117572 (Webdigit, Place de Moulbaix 10, 7812 Ath). Autres numéros D&B existants : 401081148 (même adresse) et 401083222 (ancienne adresse rue des Foudriers 2, à faire supprimer).
- BCE : 0647781341. Site : https://www.webdigit.be.
- État au 1er novembre 2026 : e-mail et emploi vérifiés. La vérification automatique de l'entreprise par D-U-N-S a échoué ; extrait partiel BCE du 01/11/2026 envoyé (type « Government issued … registration or certificate », 1 recours utilisé sur 3), en cours d'évaluation (environ 5 jours ouvrables).
- BCE : unité d'établissement 2.278.110.029 (rue des Foudriers 2, 7822 Ath) encore active, à clôturer dans My Enterprise si l'adresse n'est plus utilisée.

Suite : une fois le compte validé, réserver le nom de l'application dans l'Espace partenaires, récupérer l'identité du paquet (Package/Identity/Name, Publisher CN, Publisher display name), produire un MSIX non signé avec ces valeurs (Windows SDK, MakeAppx) et le soumettre. Vérifier en particulier le terminal intégré (node-pty) dans le conteneur MSIX. Azure : abonnement « WEBDIGIT » éventuellement créé (paiement à l'utilisation, aucune ressource), aucun compte Artifact Signing créé.

## Vérifier un paquet

```powershell
./scripts/check-windows-signatures.ps1 -Distribution ./dist/v0.3.0-rebuild/Compagnon-AIOS-win32-x64
```

La commande doit échouer pour les paquets non signés actuels. Cet échec est volontaire : le paquet reste un prototype, pas une livraison Windows validée.

## Sources officielles

- [Signature pour Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control)
- [Configuration d’Artifact Signing et validation d’identité](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- [Modèles de confiance Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-trust-models)
