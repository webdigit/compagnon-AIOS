param([Parameter(Mandatory = $true)][string]$Distribution)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Distribution).Path
if (-not (Test-Path -LiteralPath (Join-Path $root 'Compagnon-AIOS.exe') -PathType Leaf)) {
    throw 'Indiquer le dossier de distribution contenant Compagnon-AIOS.exe.'
}
$binaries = @(Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object { $_.Extension -in @('.exe', '.dll', '.node') })
$report = @($binaries | ForEach-Object {
    $signature = Get-AuthenticodeSignature -LiteralPath $_.FullName
    [pscustomobject]@{
        Fichier = $_.FullName.Substring($root.Length + 1)
        Signature = [string]$signature.Status
        Editeur = if ($signature.SignerCertificate) { $signature.SignerCertificate.Subject } else { '' }
    }
})
$report | Format-Table -AutoSize
if (@($report | Where-Object { $_.Signature -ne 'Valid' }).Count) {
    Write-Error 'Distribution non validée : des binaires ne disposent pas de signature valide. Ne pas publier comme version prête pour Smart App Control.'
    exit 1
}
Write-Output 'Signatures valides. Le test réel de lancement avec Smart App Control reste requis ; cette vérification ne garantit pas la réputation SmartScreen.'
