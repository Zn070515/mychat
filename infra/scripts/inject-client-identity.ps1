param(
    [Parameter(Mandatory = $true)][string]$Ipa,
    [Parameter(Mandatory = $true)][string]$P12,
    [Parameter(Mandatory = $true)][string]$GatewayCert,
    [string]$Out
)

$ErrorActionPreference = "Stop"

$ipaPath = (Resolve-Path $Ipa).Path
$p12Path = (Resolve-Path $P12).Path
$certPath = (Resolve-Path $GatewayCert).Path
if (-not $Out) {
    $dir = [IO.Path]::GetDirectoryName($ipaPath)
    $Out = [IO.Path]::Combine($dir, "MyChat-unsigned-identity.ipa")
}

# The Python helper repacks with Unix modes preserved; Compress-Archive would
# drop the app binary's execute bit.
& python -X utf8 (Join-Path $PSScriptRoot "inject_client_identity.py") $ipaPath $p12Path $certPath $Out
if ($LASTEXITCODE -ne 0) {
    throw "injection failed with exit code $LASTEXITCODE"
}
