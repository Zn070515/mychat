param(
    [Parameter(Mandatory = $true)][string]$Ipa,
    [Parameter(Mandatory = $true)][string]$P12,
    [string]$Out
)

$ErrorActionPreference = "Stop"

$ipaPath = (Resolve-Path $Ipa).Path
$p12Path = (Resolve-Path $P12).Path
if (-not $Out) {
    $dir = [IO.Path]::GetDirectoryName($ipaPath)
    $Out = [IO.Path]::Combine($dir, "MyChat-unsigned-identity.ipa")
}

$work = Join-Path $env:TEMP ("mychat-ipa-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $work | Out-Null

try {
    Expand-Archive -Path $ipaPath -DestinationPath $work -Force

    $app = Join-Path $work "Payload/MyChat.app"
    if (-not (Test-Path $app)) {
        throw "IPA has no Payload/MyChat.app: $ipaPath"
    }

    Copy-Item $p12Path (Join-Path $app "client.p12")

    if (Test-Path $Out) {
        Remove-Item $Out -Force
    }
    Compress-Archive -Path (Join-Path $work "Payload") -DestinationPath $Out -Force

    $size = (Get-Item $Out).Length
    Write-Output "wrote $Out ($size bytes)"
}
finally {
    Remove-Item -Recurse -Force $work
}
