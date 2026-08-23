param(
  [string[]]$PlaywrightArgs = @()
)

$ErrorActionPreference = 'Stop'

$port = if ($env:PLAYWRIGHT_PORT) { [int]$env:PLAYWRIGHT_PORT } else { 4173 }
$baseUrl = if ($env:PLAYWRIGHT_BASE_URL) { $env:PLAYWRIGHT_BASE_URL } else { "http://127.0.0.1:$port" }
$startedServer = $false
$serverProcess = $null
$testResultsDir = Join-Path $PSScriptRoot '..\test-results'
$viteOut = Join-Path $testResultsDir 'vite.out.log'
$viteErr = Join-Path $testResultsDir 'vite.err.log'

function Test-UrlReady {
  param([string]$Url)

  try {
    Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 | Out-Null
    return $true
  } catch {
    return $false
  }
}

New-Item -ItemType Directory -Force -Path $testResultsDir | Out-Null

try {
  if (-not (Test-UrlReady $baseUrl)) {
    $viteBin = Join-Path $PSScriptRoot '..\node_modules\vite\bin\vite.js'
    $serverProcess = Start-Process `
      -FilePath 'node' `
      -ArgumentList @($viteBin, '--host', '127.0.0.1', '--port', "$port", '--strictPort') `
      -WorkingDirectory (Join-Path $PSScriptRoot '..') `
      -RedirectStandardOutput $viteOut `
      -RedirectStandardError $viteErr `
      -WindowStyle Hidden `
      -PassThru
    $startedServer = $true

    $deadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $deadline) {
      if (Test-UrlReady $baseUrl) { break }
      Start-Sleep -Milliseconds 500
    }

    if (-not (Test-UrlReady $baseUrl)) {
      throw "Vite did not become ready at $baseUrl within 120 seconds. See $viteErr."
    }
  }

  $env:PLAYWRIGHT_BASE_URL = $baseUrl
  & npx.cmd playwright test @PlaywrightArgs
  $exitCode = $LASTEXITCODE
} finally {
  if ($startedServer -and $serverProcess -and -not $serverProcess.HasExited) {
    Stop-Process -Id $serverProcess.Id -Force
  }
}

exit $exitCode
