param(
  [string]$InstallRoot = "$env:LOCALAPPDATA\Android",
  [string]$JdkRoot = "$env:LOCALAPPDATA\Programs\Java",
  [switch]$SkipNdk
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Step([string]$Message) {
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Fail([string]$Message) {
  Write-Error $Message
  exit 1
}

function Ensure-Directory([string]$Path) {
  if (-not (Test-Path $Path)) {
    New-Item -ItemType Directory -Path $Path -Force | Out-Null
  }
}

function Get-ProjectRoot {
  return (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
}

function Get-ProjectAndroidDir {
  return Join-Path (Get-ProjectRoot) 'android'
}

function Get-RnVersionCatalogPath {
  return Join-Path (Get-ProjectRoot) 'node_modules\react-native\gradle\libs.versions.toml'
}

function Get-VersionValue([string]$Content, [string]$Key) {
  $match = [regex]::Match($Content, "(?m)^$([regex]::Escape($Key))\s*=\s*`"([^`"]+)`"")
  if (-not $match.Success) {
    Fail "Unable to read '$Key' from React Native version catalog."
  }
  return $match.Groups[1].Value
}

function Get-ToolchainVersions {
  $catalogPath = Get-RnVersionCatalogPath
  if (-not (Test-Path $catalogPath)) {
    Fail "React Native version catalog not found at '$catalogPath'. Run npm install first."
  }

  $content = Get-Content -Raw $catalogPath
  return @{
    compileSdk = Get-VersionValue $content 'compileSdk'
    buildTools = Get-VersionValue $content 'buildTools'
    ndkVersion = Get-VersionValue $content 'ndkVersion'
  }
}

function Get-LatestTemurin17ZipUrl {
  $uri = 'https://api.adoptium.net/v3/assets/latest/17/hotspot?architecture=x64&image_type=jdk&jvm_impl=hotspot&os=windows&vendor=eclipse'
  $assets = Invoke-RestMethod -Uri $uri
  $zip = $assets |
    Where-Object { $_.binary.package.name -like '*.zip' } |
    Select-Object -First 1

  if (-not $zip) {
    Fail 'Unable to resolve the latest Temurin JDK 17 zip download URL.'
  }

  return @{
    Url = $zip.binary.package.link
    Name = $zip.binary.package.name
  }
}

function Get-AndroidCommandLineToolsUrl {
  $downloadsPageUrl = 'https://developer.android.com/studio#command-tools'
  $page = Invoke-WebRequest -Uri $downloadsPageUrl
  $match = [regex]::Match($page.Content, 'https://dl\.google\.com/android/repository/commandlinetools-win-[0-9]+_latest\.zip')
  if ($match.Success) {
    return $match.Value
  }

  $fallbackMatch = [regex]::Match($page.Content, 'commandlinetools-win-[0-9]+_latest\.zip')
  if ($fallbackMatch.Success) {
    return "https://dl.google.com/android/repository/$($fallbackMatch.Value)"
  }

  Fail 'Unable to resolve the Android command-line tools download URL for Windows from the official Android Studio downloads page.'
}

function Download-File([string]$Url, [string]$Destination) {
  Write-Step "Downloading $Url"
  Invoke-WebRequest -Uri $Url -OutFile $Destination
}

function Expand-Zip([string]$ZipPath, [string]$Destination) {
  if (Test-Path $Destination) {
    Remove-Item -LiteralPath $Destination -Recurse -Force
  }
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $Destination -Force
}

function Install-Temurin17([string]$JdkInstallRoot) {
  Ensure-Directory $JdkInstallRoot

  $existing = Get-ChildItem -Path $JdkInstallRoot -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    Select-Object -First 1
  if ($existing) {
    return $existing.FullName
  }

  $tempDir = Join-Path $env:TEMP "temurin17-$([guid]::NewGuid().ToString('N'))"
  Ensure-Directory $tempDir
  $download = Get-LatestTemurin17ZipUrl
  $zipPath = Join-Path $tempDir $download.Name
  Download-File -Url $download.Url -Destination $zipPath

  $extractDir = Join-Path $tempDir 'extract'
  Expand-Zip -ZipPath $zipPath -Destination $extractDir
  $jdkDir = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
  if (-not $jdkDir) {
    Fail 'Temurin JDK archive did not contain an extracted directory.'
  }

  $finalDir = Join-Path $JdkInstallRoot $jdkDir.Name
  if (Test-Path $finalDir) {
    Remove-Item -LiteralPath $finalDir -Recurse -Force
  }
  Move-Item -LiteralPath $jdkDir.FullName -Destination $finalDir
  Remove-Item -LiteralPath $tempDir -Recurse -Force

  return $finalDir
}

function Install-AndroidCommandLineTools([string]$SdkRoot) {
  $sdkCmdlineLatest = Join-Path $SdkRoot 'cmdline-tools\latest'
  $sdkManager = Join-Path $sdkCmdlineLatest 'bin\sdkmanager.bat'

  if (Test-Path $sdkManager) {
    return $sdkManager
  }

  Ensure-Directory (Join-Path $SdkRoot 'cmdline-tools')
  $tempDir = Join-Path $env:TEMP "android-cmdline-$([guid]::NewGuid().ToString('N'))"
  Ensure-Directory $tempDir
  $zipPath = Join-Path $tempDir 'commandlinetools.zip'
  Download-File -Url (Get-AndroidCommandLineToolsUrl) -Destination $zipPath

  $extractDir = Join-Path $tempDir 'extract'
  Expand-Zip -ZipPath $zipPath -Destination $extractDir

  $cmdlineRoot = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
  if (-not $cmdlineRoot) {
    Fail 'Android command-line tools archive did not contain an extracted directory.'
  }

  $latestDir = Join-Path $SdkRoot 'cmdline-tools\latest'
  if (Test-Path $latestDir) {
    Remove-Item -LiteralPath $latestDir -Recurse -Force
  }
  Move-Item -LiteralPath $cmdlineRoot.FullName -Destination $latestDir
  Remove-Item -LiteralPath $tempDir -Recurse -Force

  return (Join-Path $latestDir 'bin\sdkmanager.bat')
}

function Add-PathEntry([string[]]$Entries) {
  $currentUserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $parts = @()
  if ($currentUserPath) {
    $parts += $currentUserPath.Split(';', [System.StringSplitOptions]::RemoveEmptyEntries)
  }

  foreach ($entry in $Entries) {
    if (-not ($parts -contains $entry)) {
      $parts += $entry
    }
  }

  $newPath = ($parts | Select-Object -Unique) -join ';'
  [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
  $env:Path = $newPath
}

function Set-UserEnvVar([string]$Name, [string]$Value) {
  [Environment]::SetEnvironmentVariable($Name, $Value, 'User')
  Set-Item -Path "Env:$Name" -Value $Value
}

function Accept-AndroidLicenses([string]$SdkManager, [string]$SdkRoot) {
  Write-Step 'Accepting Android SDK licenses'
  $quotedSdkManager = '"' + $SdkManager + '"'
  $quotedSdkRoot = '"' + $SdkRoot + '"'
  cmd.exe /c "echo y|$quotedSdkManager --sdk_root=$quotedSdkRoot --licenses" | Out-Null
}

function Install-SdkPackages([string]$SdkManager, [string]$SdkRoot, [hashtable]$Versions, [bool]$WithNdk) {
  $packages = @(
    'platform-tools',
    'cmdline-tools;latest',
    "platforms;android-$($Versions.compileSdk)",
    "build-tools;$($Versions.buildTools)"
  )

  if ($WithNdk) {
    $packages += "ndk;$($Versions.ndkVersion)"
  }

  Write-Step "Installing Android SDK packages: $($packages -join ', ')"
  & $SdkManager --sdk_root=$SdkRoot $packages
  if ($LASTEXITCODE -ne 0) {
    Fail 'Android SDK package installation failed.'
  }
}

function Write-LocalProperties([string]$AndroidDir, [string]$SdkRoot) {
  if (-not (Test-Path $AndroidDir)) {
    return
  }

  $localProperties = Join-Path $AndroidDir 'local.properties'
  $escapedSdk = $SdkRoot -replace '\\', '\\'
  "sdk.dir=$escapedSdk" | Set-Content -Path $localProperties -Encoding ASCII
}

function Ensure-AdbAvailable([string]$SdkRoot) {
  $platformTools = Join-Path $SdkRoot 'platform-tools'
  $adb = Join-Path $platformTools 'adb.exe'
  if (-not (Test-Path $adb)) {
    Fail "adb was not found at '$adb' after platform-tools installation."
  }
}

$projectRoot = Get-ProjectRoot
$androidDir = Get-ProjectAndroidDir
$sdkRoot = Join-Path $InstallRoot 'Sdk'
Ensure-Directory $sdkRoot

$versions = Get-ToolchainVersions

Write-Step 'Installing Temurin JDK 17'
$jdkHome = Install-Temurin17 -JdkInstallRoot $JdkRoot

Write-Step 'Installing Android command-line tools'
$sdkManager = Install-AndroidCommandLineTools -SdkRoot $sdkRoot

Write-Step 'Configuring environment variables'
Set-UserEnvVar -Name 'JAVA_HOME' -Value $jdkHome
Set-UserEnvVar -Name 'ANDROID_HOME' -Value $sdkRoot
Set-UserEnvVar -Name 'ANDROID_SDK_ROOT' -Value $sdkRoot
Add-PathEntry -Entries @(
  (Join-Path $jdkHome 'bin'),
  (Join-Path $sdkRoot 'platform-tools'),
  (Join-Path $sdkRoot 'cmdline-tools\latest\bin')
)

$env:JAVA_HOME = $jdkHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:Path = ((Join-Path $jdkHome 'bin') + ';' + (Join-Path $sdkRoot 'platform-tools') + ';' + (Join-Path $sdkRoot 'cmdline-tools\latest\bin') + ';' + $env:Path)

Accept-AndroidLicenses -SdkManager $sdkManager -SdkRoot $sdkRoot
Install-SdkPackages -SdkManager $sdkManager -SdkRoot $sdkRoot -Versions $versions -WithNdk:(-not $SkipNdk)
Ensure-AdbAvailable -SdkRoot $sdkRoot
Write-LocalProperties -AndroidDir $androidDir -SdkRoot $sdkRoot

Write-Host ''
Write-Host 'Environment setup complete.' -ForegroundColor Green
Write-Host "JAVA_HOME=$jdkHome"
Write-Host "ANDROID_HOME=$sdkRoot"
Write-Host ''
Write-Host 'Next steps:'
Write-Host '1. Open a new PowerShell window.'
Write-Host '2. Connect the Sunmi with USB debugging enabled.'
Write-Host '3. Run: npm run android:apk'
