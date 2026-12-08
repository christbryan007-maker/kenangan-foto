param(
  [switch]$OpenBrowser
)

$ErrorActionPreference = 'SilentlyContinue'
$projectRoot = 'C:\Users\chris\kenangan-foto'
$port = 4190
$healthUrl = "http://127.0.0.1:$port/api/status"
$cacheDir = Join-Path $projectRoot '.cache'
$logFile = Join-Path $cacheDir 'server.log'
$errFile = Join-Path $cacheDir 'server.err.log'

if (-not (Test-Path $cacheDir)) {
  New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null
}

function Test-ServerAlive {
  try {
    $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

if (-not (Test-ServerAlive)) {
  $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $nodeExe) {
    $nodeExe = 'C:\Program Files\nodejs\node.exe'
  }
  Start-Process -FilePath $nodeExe `
    -ArgumentList 'server/index.js' `
    -WorkingDirectory $projectRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logFile `
    -RedirectStandardError $errFile

  # Wait up to 12 seconds for server to become ready
  for ($i = 0; $i -lt 24; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-ServerAlive) { break }
  }
}

if ($OpenBrowser) {
  Start-Process "http://127.0.0.1:$port"
}
