param(
  [switch]$BuildOnly,
  [switch]$InstallOnly
)

$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
  Write-Error $Message
  exit 1
}

function Find-Java {
  $userJavaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
  $machineJavaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine')

  foreach ($javaHome in @($env:JAVA_HOME, $userJavaHome, $machineJavaHome) | Where-Object { $_ }) {
    $javaExe = Join-Path $javaHome 'bin\java.exe'
    if (Test-Path $javaExe) { return $javaExe }
  }

  $javaCmd = Get-Command java -ErrorAction SilentlyContinue
  if ($javaCmd) { return $javaCmd.Source }

  $candidates = @(
    "$env:LOCALAPPDATA\Programs\Java\jdk-17*\bin\java.exe",
    'C:\Program Files\Android\Android Studio\jbr\bin\java.exe',
    'C:\Program Files\Java\jdk-17\bin\java.exe',
    'C:\Program Files\Eclipse Adoptium\jdk-17*\bin\java.exe'
  )

  foreach ($candidate in $candidates) {
    $match = Get-ChildItem $candidate -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($match) { return $match.FullName }
    if (Test-Path $candidate) { return $candidate }
  }

  return $null
}

function Find-AndroidSdk {
  $userAndroidHome = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
  $userAndroidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_SDK_ROOT', 'User')
  $machineAndroidHome = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine')
  $machineAndroidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_SDK_ROOT', 'Machine')

  $candidates = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    $userAndroidHome,
    $userAndroidSdkRoot,
    $machineAndroidHome,
    $machineAndroidSdkRoot,
    "$env:LOCALAPPDATA\Android\Sdk",
    'C:\Android\Sdk'
  ) | Where-Object { $_ }

  foreach ($candidate in $candidates) {
    if (Test-Path $candidate) { return $candidate }
  }

  return $null
}

function Find-Adb {
  $adbCmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($adbCmd) { return $adbCmd.Source }

  $sdk = Find-AndroidSdk
  if ($sdk) {
    $adb = Join-Path $sdk 'platform-tools\adb.exe'
    if (Test-Path $adb) { return $adb }
  }

  return $null
}

function Invoke-Gradle([string[]]$Arguments) {
  & .\gradlew.bat @Arguments 2>&1 | Tee-Object -Variable gradleOutput
  $exitCode = $LASTEXITCODE
  return [pscustomobject]@{
    ExitCode = $exitCode
    Output = ($gradleOutput | Out-String)
  }
}

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$androidDir = Join-Path $projectRoot 'android'
$apkPath = Join-Path $androidDir 'app\build\outputs\apk\debug\app-debug.apk'
$gradleWrapper = Join-Path $androidDir 'gradlew.bat'
$localProperties = Join-Path $androidDir 'local.properties'

if (-not (Test-Path $androidDir)) {
  Fail "Android project not found at '$androidDir'. Run 'npx expo prebuild --platform android' first."
}

if (-not (Test-Path $gradleWrapper)) {
  Fail "Gradle wrapper not found at '$gradleWrapper'."
}

$javaExe = Find-Java
if (-not $javaExe) {
  Fail "Java was not found. Install JDK 17 or Android Studio, then set JAVA_HOME."
}

$env:JAVA_HOME = Split-Path (Split-Path $javaExe -Parent) -Parent

$androidSdk = Find-AndroidSdk
if (-not $androidSdk) {
  Fail "Android SDK was not found. Install Android Studio SDK and set ANDROID_HOME or ANDROID_SDK_ROOT."
}

$env:ANDROID_HOME = $androidSdk
$env:ANDROID_SDK_ROOT = $androidSdk
if (-not $env:NODE_ENV) {
  $env:NODE_ENV = 'development'
}

if (-not (Test-Path $localProperties)) {
  "sdk.dir=$($androidSdk -replace '\\','\\')" | Set-Content -Path $localProperties -Encoding ASCII
}

$adbExe = Find-Adb
if (-not $adbExe) {
  Fail "adb was not found. Install Android platform-tools or add adb to PATH."
}

if (-not $InstallOnly) {
  Write-Host "Building debug APK..."
  Push-Location $androidDir
  try {
    # Clean up stale daemons from previous interrupted builds.
    Invoke-Gradle @('--stop') | Out-Null

    $build = Invoke-Gradle @('assembleDebug')
    if ($build.ExitCode -ne 0 -and $build.Output -match 'Timeout waiting to lock build logic queue') {
      Write-Host "Gradle lock detected. Retrying after stopping daemons..." -ForegroundColor Yellow
      Start-Sleep -Seconds 3
      Invoke-Gradle @('--stop') | Out-Null
      $build = Invoke-Gradle @('assembleDebug')
    }

    if ($build.ExitCode -ne 0) {
      Fail "Gradle build failed."
    }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $apkPath)) {
  Fail "APK not found at '$apkPath'."
}

if ($BuildOnly) {
  Write-Host "APK ready at: $apkPath"
  exit 0
}

$devices = & $adbExe devices | Select-String "`tdevice$" | ForEach-Object {
  ($_ -split "`t")[0].Trim()
}

if (-not $devices -or $devices.Count -eq 0) {
  Fail "No Android device detected by adb. Connect the Sunmi and enable USB debugging."
}

$targetDevice = $env:ANDROID_SERIAL
if (-not $targetDevice) {
  if ($devices.Count -gt 1) {
    Fail "Multiple devices detected. Set ANDROID_SERIAL to the target device id."
  }
  $targetDevice = $devices[0]
}

Write-Host "Installing APK on device: $targetDevice"
& $adbExe -s $targetDevice install -r $apkPath
if ($LASTEXITCODE -ne 0) {
  Fail "adb install failed."
}

Write-Host "Installed successfully."
