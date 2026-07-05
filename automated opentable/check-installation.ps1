[CmdletBinding()]
param(
    [string]$JobsUrl = "https://n8n.sheanswers.com/webhook/baritalia-get-queue",
    [string]$StatusUrl = "https://n8n.sheanswers.com/webhook/baritalia-update-booking",
    [string]$DaemonUrl = "http://127.0.0.1:8765"
)

$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = Join-Path $ProjectDir ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $Python)) {
    throw "Virtual environment not found. Run .\setup-windows.ps1 first."
}

Set-Location -LiteralPath $ProjectDir
& $Python run.py health-check `
    --daemon-url $DaemonUrl `
    --jobs-url $JobsUrl `
    --status-url $StatusUrl

