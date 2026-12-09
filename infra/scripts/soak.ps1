param(
  [double]$Hours = 24,
  [int]$IntervalMinutes = 30,
  [string]$RepoRoot = 'C:\Users\16275\Desktop\MyChat'
)

$ErrorActionPreference = 'Continue'
$outDir = Join-Path $env:TEMP 'mychat-soak'
New-Item -ItemType Directory -Force $outDir | Out-Null
$csv = Join-Path $outDir 'soak.csv'
if (-not (Test-Path $csv)) {
  'timestamp,gateway_rss_mb,dsh_rss_mb,gateway_cpu_s,dsh_cpu_s,db_mb,db_messages,outbox_pending,aurabot_log_kb,send_ok' |
    Set-Content -Path $csv -Encoding utf8
}

$end = (Get-Date).AddHours($Hours)
$dbPath = Join-Path $env:TEMP 'mychat-e2e\mychat.db'
$logPath = Join-Path $env:USERPROFILE ('.dsh\plugins-data\aurabot\logs\aurabot-' + (Get-Date -Format 'yyyy-MM-dd') + '.log')
$env:MYCHAT_TIMEOUT_MS = '180000'
Set-Location $RepoRoot

Write-Output "soak start $(Get-Date -Format s) hours=$Hours interval=${IntervalMinutes}m csv=$csv"

while ((Get-Date) -lt $end) {
  $gw = $null
  $dsh = $null
  try { $gw = Get-Process -Id ([int](Get-Content (Join-Path $env:TEMP 'mychat-gateway.pid'))) -ErrorAction Stop } catch {}
  try { $dsh = Get-Process -Id ([int](Get-Content (Join-Path $env:TEMP 'mychat-dsh.pid'))) -ErrorAction Stop } catch {}

  $gwRss = if ($gw) { [math]::Round($gw.WorkingSet64 / 1MB, 1) } else { '' }
  $dshRss = if ($dsh) { [math]::Round($dsh.WorkingSet64 / 1MB, 1) } else { '' }
  $gwCpu = if ($gw) { [math]::Round($gw.CPU, 1) } else { '' }
  $dshCpu = if ($dsh) { [math]::Round($dsh.CPU, 1) } else { '' }

  $db = $null
  try { $db = (& node (Join-Path $RepoRoot 'infra\scripts\soak-db.mjs') $dbPath | ConvertFrom-Json) } catch {}
  $dbMb = if ($db) { [math]::Round($db.size / 1MB, 2) } else { '' }
  $dbMessages = if ($db) { $db.messages } else { '' }
  $pending = if ($db) { $db.pending } else { '' }

  $logKb = ''
  try { $logKb = [math]::Round((Get-Item $logPath).Length / 1KB, 1) } catch {}

  $sendOk = 0
  try {
    & node (Join-Path $RepoRoot 'infra\scripts\p0-08-chat.mjs') *> (Join-Path $outDir 'last-probe.log')
    if ($LASTEXITCODE -eq 0) { $sendOk = 1 }
  } catch {}

  $line = "$(Get-Date -Format s),$gwRss,$dshRss,$gwCpu,$dshCpu,$dbMb,$dbMessages,$pending,$logKb,$sendOk"
  Add-Content -Path $csv -Value $line -Encoding utf8
  Write-Output $line

  Start-Sleep -Seconds ($IntervalMinutes * 60)
}

Write-Output "soak end $(Get-Date -Format s)"
