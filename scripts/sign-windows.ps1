param(
    [Parameter(Mandatory = $true)][string]$Distribution,
    [Parameter(Mandatory = $true)][string]$SignTool,
    [Parameter(Mandatory = $true)][string]$CertificateThumbprint,
    [Parameter(Mandatory = $true)][uri]$TimestampUrl
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Distribution).Path
$tool = (Resolve-Path -LiteralPath $SignTool).Path
if (-not (Test-Path -LiteralPath (Join-Path $root 'Compagnon-AIOS.exe') -PathType Leaf)) { throw 'Dossier de distribution AIOS attendu.' }
if ($TimestampUrl.Scheme -notin @('http', 'https')) { throw 'URL du serveur de timestamp HTTP(S) attendue.' }
$thumbprint = $CertificateThumbprint.Replace(' ', '')
if ($thumbprint -notmatch '^[0-9A-Fa-f]{40}$') { throw 'Empreinte de certificat invalide.' }
$certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumbprint"
if (-not $certificate.HasPrivateKey -or $certificate.NotAfter -lt (Get-Date)) { throw 'Certificat expiré ou clé privée indisponible.' }
if ('1.3.6.1.5.5.7.3.3' -notin @($certificate.EnhancedKeyUsageList | ForEach-Object { $_.ObjectId.Value })) { throw 'Certificat de signature de code requis.' }
foreach ($file in Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object { $_.Extension -in @('.exe', '.dll', '.node') }) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file.FullName
    if ($signature.Status -eq 'Valid') { continue }
    if ($signature.Status -ne 'NotSigned') { throw "Signature existante invalide, arrêt sans la remplacer : $($file.Name)" }
    & $tool sign /sha1 $thumbprint /s My /fd SHA256 /tr $TimestampUrl.AbsoluteUri /td SHA256 $file.FullName
    if ($LASTEXITCODE -ne 0) { throw "Échec de signature : $($file.Name)" }
}
& (Join-Path $PSScriptRoot 'check-windows-signatures.ps1') -Distribution $root
exit $LASTEXITCODE
