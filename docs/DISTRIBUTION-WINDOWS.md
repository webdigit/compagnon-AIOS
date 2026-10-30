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

## Vérifier un paquet

```powershell
./scripts/check-windows-signatures.ps1 -Distribution ./dist/v0.3.0/Compagnon-AIOS-win32-x64
```

La commande doit échouer pour les paquets non signés actuels. Cet échec est volontaire : le paquet reste un prototype, pas une livraison Windows validée.

## Sources officielles

- [Signature pour Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control)
- [Configuration d’Artifact Signing et validation d’identité](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- [Modèles de confiance Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-trust-models)
