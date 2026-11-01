# Signature de la distribution Windows via Microsoft Artifact Signing (Public Trust).
# Prérequis : compte Artifact Signing + validation d'identité terminée + profil de certificat,
# rôle « Artifact Signing Certificate Profile Signer », Artifact Signing Client Tools installés
# (winget install -e --id Microsoft.Azure.ArtifactSigningClientTools) et session « az login ».
# Aucune clé privée : la signature est faite côté Azure. Le fichier de métadonnées reste hors dépôt.
param(
    [Parameter(Mandatory = $true)][string]$Distribution,
    [string]$Metadata = (Join-Path $PSScriptRoot '..\.local\artifact-signing.json'),
    [string]$SignTool,
    [string]$Dlib,
    [uri]$TimestampUrl = 'http://timestamp.acs.microsoft.com'
)
$ErrorActionPreference = 'Stop'

function Find-Latest([string[]]$Roots, [string]$Name, [string]$ArchFolder = 'x64') {
    $found = foreach ($r in $Roots) {
        if ($r -and (Test-Path -LiteralPath $r)) {
            Get-ChildItem -LiteralPath $r -Recurse -File -Filter $Name -ErrorAction SilentlyContinue |
                Where-Object { $_.DirectoryName -match "\\$ArchFolder(\\|$)" }
        }
    }
    $found | Sort-Object @{ Expression = {
            $v = $null
            if ($_.VersionInfo.FileVersion -match '^\d+(\.\d+){1,3}') { $v = [version]$Matches[0] }
            if ($v) { $v } else { [version]'0.0' }
        } }, FullName -Descending | Select-Object -First 1
}

$root = (Resolve-Path -LiteralPath $Distribution).Path
if (-not (Test-Path -LiteralPath (Join-Path $root 'Compagnon-AIOS.exe') -PathType Leaf)) { throw 'Dossier de distribution AIOS attendu.' }

if (-not (Test-Path -LiteralPath $Metadata -PathType Leaf)) {
    throw "Métadonnées Artifact Signing absentes : $Metadata. Copier scripts/artifact-signing.example.json vers .local/artifact-signing.json et le compléter."
}
$meta = Get-Content -LiteralPath $Metadata -Raw | ConvertFrom-Json
foreach ($k in 'Endpoint', 'CodeSigningAccountName', 'CertificateProfileName') {
    if (-not $meta.$k -or $meta.$k -match '^<') { throw "Valeur manquante dans les métadonnées : $k" }
}
if ($meta.Endpoint -notmatch '^https://[a-z0-9]+\.codesigning\.azure\.net/?$') { throw "Endpoint inattendu : $($meta.Endpoint)" }

$programFilesX86 = ${env:ProgramFiles(x86)}
if (-not $SignTool) {
    $st = Find-Latest @("$programFilesX86\Windows Kits\10\bin", "$env:ProgramFiles\Windows Kits\10\bin", "$env:LOCALAPPDATA\Microsoft\MicrosoftArtifactSigningClientTools", "$env:ProgramFiles\Microsoft\ArtifactSigningClientTools") 'signtool.exe'
    if (-not $st) { throw 'SignTool introuvable. Installer les Artifact Signing Client Tools ou passer -SignTool.' }
    $SignTool = $st.FullName
}
if (-not $Dlib) {
    $dl = Find-Latest @("$env:LOCALAPPDATA\Microsoft\MicrosoftArtifactSigningClientTools", "$env:ProgramFiles\Microsoft\ArtifactSigningClientTools", "$programFilesX86\Microsoft\ArtifactSigningClientTools") 'Azure.CodeSigning.Dlib.dll'
    if (-not $dl) {
        # Certaines installations ne placent pas la dll dans un sous-dossier x64
        $dl = Get-ChildItem -LiteralPath "$env:LOCALAPPDATA\Microsoft" -Recurse -File -Filter 'Azure.CodeSigning.Dlib.dll' -ErrorAction SilentlyContinue | Select-Object -First 1
    }
    if (-not $dl) { throw 'Azure.CodeSigning.Dlib.dll introuvable. Installer les Artifact Signing Client Tools ou passer -Dlib.' }
    $Dlib = $dl.FullName
}
Write-Output "SignTool : $SignTool"
Write-Output "Dlib     : $Dlib"

$toSign = New-Object System.Collections.Generic.List[string]
foreach ($file in Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object { $_.Extension -in @('.exe', '.dll', '.node') }) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file.FullName
    if ($signature.Status -eq 'Valid') { continue }
    if ($signature.Status -ne 'NotSigned') { throw "Signature existante invalide, arrêt sans la remplacer : $($file.FullName)" }
    $toSign.Add($file.FullName)
}
Write-Output "$($toSign.Count) binaire(s) à signer."

# Par lots pour limiter les allers-retours vers Azure sans dépasser la longueur de ligne de commande.
$batch = 20
for ($i = 0; $i -lt $toSign.Count; $i += $batch) {
    $files = $toSign[$i..([Math]::Min($i + $batch, $toSign.Count) - 1)]
    & $SignTool sign /v /fd SHA256 /tr $TimestampUrl.AbsoluteUri /td SHA256 /dlib $Dlib /dmdf (Resolve-Path -LiteralPath $Metadata).Path @files
    if ($LASTEXITCODE -ne 0) { throw "Échec de signature (lot commençant par $($files[0])). Vérifier az login, le rôle Signer et la région de l'Endpoint." }
}

& (Join-Path $PSScriptRoot 'check-windows-signatures.ps1') -Distribution $root
exit $LASTEXITCODE
