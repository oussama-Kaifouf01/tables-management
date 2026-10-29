$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot

Push-Location $repositoryRoot
try {
    git config core.hooksPath .githooks
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not configure Git to use the repository hooks.'
    }
    Write-Host 'Git pre-commit checks are enabled for this checkout.'
} finally {
    Pop-Location
}
