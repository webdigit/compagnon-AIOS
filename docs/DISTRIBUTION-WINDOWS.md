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

## Paquet MSIX (21/12/2026)

Commande : `npm run package:msix`. Le script `scripts/package-msix.mjs` empaquette l'application avec `@electron/packager` (mêmes options que `package:win`), copie le résultat dans `dist/v<version>-msix/layout`, y ajoute `AppxManifest.xml` et les logos, puis lance `MakeAppx pack` si le Windows SDK est installé pour produire `dist/v<version>-msix/Compagnon-AIOS-<version>.msix`, non signé (le Store le signe à la publication).

- Identité : `.local/msix-identity.json` (ignoré par git), modèle dans `scripts/msix-identity.example.json`, à remplir avec Package/Identity/Name, Publisher (`CN=…`) et le nom d'éditeur affiché, recopiés depuis l'Espace partenaires une fois le nom réservé. Sans ce fichier, le script utilise des valeurs de test (`WEBDIGIT.CompagnonAIOS.Dev`, `CN=WEBDIGIT-DEV`) et prévient que le paquet n'est pas soumissible.
- Produit Store 9N1JK603J65G réservé le 27/12/2026 dans le compte individuel WEBDIGIT, PFN `WEBDIGIT.CompagnonAIOS_jtgr7yn0dq4fa` (Identity Name `WEBDIGIT.CompagnonAIOS`, Publisher `CN=4A329490-DBD7-4DE1-873E-E385C9351B16`, éditeur affiché `WEBDIGIT`, valeurs recopiées dans `.local/msix-identity.json`). Soumission à faire avant le 27/03/2027 sous peine de perdre le nom.
- Logos : le script prend `build/msix/Square44x44Logo.png`, `Square150x150Logo.png`, `StoreLogo.png` et, s'il existe, `Wide310x150Logo.png` ; à défaut il génère des PNG provisoires. Le 27/12/2026 ils ont été tirés de l'atome « A » (`assets/compagnon-aios-256.png`) dans le worktree `compagnon-AIOS-msix`.
- Manifeste : version au format Store (voir plus bas), `Windows.FullTrustApplication`, `TargetDeviceFamily Windows.Desktop` MinVersion `10.0.18362.0` (Windows 10 1903, minimum documenté pour `desktop6:*WriteVirtualization` et `unvirtualizedResources`), virtualisation des écritures fichiers et registre désactivée, capacités restreintes `runFullTrust` et `unvirtualizedResources`.
- Justification à donner au Store pour `unvirtualizedResources` : AIOS ouvre dans son terminal intégré (ConPTY via node-pty) les CLI Claude Code et Codex de l'utilisateur, sur ses propres dossiers de compagnons. Ces CLI doivent lire et écrire leurs vrais fichiers de configuration et d'authentification utilisateur (`%USERPROFILE%\.claude`, `%USERPROFILE%\.codex`, `%APPDATA%`, HKCU) et les fichiers des compagnons, partagés avec les mêmes CLI lancés hors d'AIOS. Avec la virtualisation, ces écritures iraient dans le dossier privé du paquet : l'utilisateur perdrait sa connexion et sa configuration en dehors d'AIOS, et les désinstallations les effaceraient. Attention : Microsoft indique que ces éléments sont « actuellement destinés à certains jeux » ; un refus de la certification est possible et il faudra alors argumenter ou revoir l'approche (par exemple la syntaxe Windows 11 `virtualization:ExcludedDirectories`, limitée à `AppData` et HKCU).

Résultat du test du 21/12/2026 : SDK absent et mode développeur désactivé, seul le layout a pu être produit.

Résultat du test du 27/12/2026 (worktree détaché sur origin/main f0496cd, identité Store réelle, version 1.3.0.0, logos tirés de `assets/compagnon-aios-256.png`) :

- Version : la règle du Store impose 4 nombres de 0 à 65535, le premier différent de 0 et le quatrième à 0 ([App package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements)). Le script transforme `0.a.b` en `1.a.b.0` ; un champ `packageVersion` dans `.local/msix-identity.json` permet de l'imposer. Attention : la version soumise ne pourra ensuite que monter, donc un futur `1.0.0` de package.json devra être forcé au-dessus de 1.3.0.0.
- Mode développeur activé le 27/12/2026 (avec l'accord de l'opérateur). Windows SDK : l'installation via winget échoue, le processus élevé de `winsdksetup.exe` plante (`0xc0000409: Failed to launch elevated child process`). Pas de MakeAppx, donc pas de `.msix`.
- `Add-AppxPackage -Register` du layout : réussi (le manifeste est accepté par Windows), PFN `WEBDIGIT.CompagnonAIOS_jtgr7yn0dq4fa` conforme à la réservation.
- Lancement de `Compagnon-AIOS.exe` dans le paquet : bloqué par Smart App Control (actif, `VerifiedAndReputablePolicyState=1`), événements CodeIntegrity 3033/3077 « did not meet the Custom 1 signing level requirements », politique {0283ac0f-fff1-49ae-ada1-8a933130cad6}. Attendu tant que l'exe n'est pas signé : la version publiée, signée par le Store, devrait passer.
- node-pty dans le conteneur (via node.exe lancé avec `Invoke-CommandInDesktopPackage`, identité de paquet confirmée par `GetCurrentPackageFullName`) : `pty.node` et `conpty.dll` du layout se chargent, une session PowerShell ConPTY s'ouvre, la saisie passe et la sortie revient.
- Écritures non virtualisées : des fichiers témoins écrits dans `%APPDATA%` par un processus du paquet (cmd.exe) et par l'enfant ConPTY sont arrivés au vrai emplacement `AppData\Roaming`, rien dans `%LOCALAPPDATA%\Packages\WEBDIGIT.CompagnonAIOS_jtgr7yn0dq4fa`. Témoins supprimés, paquet de test désinstallé.
- MakeAppx sans installer le SDK : paquet NuGet officiel `Microsoft.Windows.SDK.BuildTools` 10.0.28000.3231 (propriétaires nuget.org Microsoft et WindowsSDK), téléchargé dans `C:\Users\Jean-Christophe\Claude\Projects\aios-buildtools\10.0.28000.3231` (hors dépôt). Vérifications : SHA-512 identique à celui du catalogue nuget.org ; signature auteur valide `CN=Microsoft Corporation` (SHA-1 80A3561749D46D67F4548F4B5416925C5195A03E) et contre-signature du dépôt valide `CN=NuGet.org Repository by Microsoft` (SHA-1 C72FE7739A9EECB8EC1E4F596DB3BB74039B1DE2) ; `makeappx.exe` et `makepri.exe` en Authenticode `Valid`, signés `CN=Microsoft Corporation` avec horodatage. Le script le prend via la variable d'environnement `AIOS_MAKEAPPX` (chemin complet de `makeappx.exe`, `makepri.exe` cherché à côté) :

  ```powershell
  $env:AIOS_MAKEAPPX = 'C:\Users\Jean-Christophe\Claude\Projects\aios-buildtools\10.0.28000.3231\pkg\bin\10.0.28000.0\x64\makeappx.exe'; npm run package:msix
  ```

- `.msix` produit : `dist/v0.3.0-msix/Compagnon-AIOS-1.3.0.0.msix`, 184 150 454 octets, SHA-256 da21a2b573f7c0dc3bc6de79a50d2001e18d745680583010eb39bccb520be71c, « Package creation succeeded » (validation du manifeste par MakeAppx). `resources.pri` généré par makepri, avec les variantes `Square44x44Logo.targetsize-16/24/32/48/256` (et `_altform-unplated`) posées dans `build/msix/`. Windows App Certification Kit absent du poste : non lancé.
- Non testé : l'interface d'AIOS elle-même et une vraie session Claude dans le conteneur (bloquées par Smart App Control sur ce poste).

## Vérifier un paquet

```powershell
./scripts/check-windows-signatures.ps1 -Distribution ./dist/v0.3.0-rebuild/Compagnon-AIOS-win32-x64
```

La commande doit échouer pour les paquets non signés actuels. Cet échec est volontaire : le paquet reste un prototype, pas une livraison Windows validée.

## Sources officielles

- [Signature pour Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control)
- [Configuration d’Artifact Signing et validation d’identité](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- [Modèles de confiance Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-trust-models)
