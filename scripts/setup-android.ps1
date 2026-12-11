param([switch]$AcceptSdkLicenses, [switch]$Emulator)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskTools = Join-Path $taskRoot '.toolchains'
$taskDownloads = Join-Path $taskTools 'downloads'
New-Item -ItemType Directory -Force -Path $taskDownloads | Out-Null
function Get-VerifiedArchive([string]$Uri, [string]$Destination, [string]$Checksum, [string]$Algorithm) {
    if (!(Test-Path -LiteralPath $Destination) -or (Get-FileHash -LiteralPath $Destination -Algorithm $Algorithm).Hash -ne $Checksum) {
        Write-Host "Downloading $([IO.Path]::GetFileName($Destination))"
        Invoke-WebRequest -Uri $Uri -OutFile $Destination
    }
    if ((Get-FileHash -LiteralPath $Destination -Algorithm $Algorithm).Hash -ne $Checksum) { throw 'Download checksum mismatch.' }
}
$taskJdkRoot = Join-Path $taskTools 'jdk21'
if (!(Test-Path -LiteralPath $taskJdkRoot)) {
    $taskAsset = (Invoke-RestMethod 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse')[0].binary.package
    $taskZip = Join-Path $taskDownloads 'jdk21.zip'
    Get-VerifiedArchive $taskAsset.link $taskZip $taskAsset.checksum 'SHA256'
    $taskExtract = Join-Path $taskDownloads 'jdk21'
    Expand-Archive -LiteralPath $taskZip -DestinationPath $taskExtract -Force
    $taskJdkSource = Get-ChildItem -LiteralPath $taskExtract -Directory | Select-Object -First 1
    Copy-Item -LiteralPath $taskJdkSource.FullName -Destination $taskJdkRoot -Recurse
}
$env:JAVA_HOME = $taskJdkRoot
$env:PATH = "$taskJdkRoot\bin;$env:PATH"
$taskGradleRoot = Join-Path $taskTools 'gradle-8.13'
if (!(Test-Path -LiteralPath $taskGradleRoot)) {
    $taskChecksumResponse = (Invoke-WebRequest 'https://services.gradle.org/distributions/gradle-8.13-bin.zip.sha256').Content
    $taskChecksum = if ($taskChecksumResponse -is [byte[]]) { [Text.Encoding]::UTF8.GetString($taskChecksumResponse).Trim() } else { ([string]$taskChecksumResponse).Trim() }
    $taskZip = Join-Path $taskDownloads 'gradle-8.13-bin.zip'
    Get-VerifiedArchive 'https://services.gradle.org/distributions/gradle-8.13-bin.zip' $taskZip $taskChecksum 'SHA256'
    Expand-Archive -LiteralPath $taskZip -DestinationPath $taskTools -Force
}
$taskSdk = Join-Path $taskTools 'android-sdk'
$env:ANDROID_USER_HOME = Join-Path $taskTools 'android-user'
$taskManager = Join-Path $taskSdk 'cmdline-tools/19.0/bin/sdkmanager.bat'
if (!(Test-Path -LiteralPath $taskManager)) {
    $taskRepo = [xml](Invoke-WebRequest 'https://dl.google.com/android/repository/repository2-1.xml').Content
    $taskPackage = $taskRepo.SelectSingleNode("//*[local-name()='remotePackage' and @path='cmdline-tools;19.0']")
    $taskArchive = $taskPackage.archives.archive | Where-Object { $_.'host-os' -eq 'windows' } | Select-Object -First 1
    $taskZip = Join-Path $taskDownloads 'android-command-tools-19.zip'
    Get-VerifiedArchive ("https://dl.google.com/android/repository/" + $taskArchive.complete.url) $taskZip $taskArchive.complete.checksum 'SHA1'
    $taskExtract = Join-Path $taskDownloads 'android-command-tools-19'
    Expand-Archive -LiteralPath $taskZip -DestinationPath $taskExtract -Force
    New-Item -ItemType Directory -Force -Path (Join-Path $taskSdk 'cmdline-tools') | Out-Null
    Copy-Item -LiteralPath (Join-Path $taskExtract 'cmdline-tools') -Destination (Join-Path $taskSdk 'cmdline-tools/19.0') -Recurse
}
function Install-SdkPackages([string[]]$Packages) {
    if ($AcceptSdkLicenses) {
        1..100 | ForEach-Object { 'y' } | & $taskManager "--sdk_root=$taskSdk" @Packages
    } else {
        & $taskManager "--sdk_root=$taskSdk" @Packages
    }
    if ($LASTEXITCODE -ne 0) { throw 'SDK installation failed. Review Android SDK terms and rerun with -AcceptSdkLicenses if you accept them.' }
}
Install-SdkPackages @('platform-tools', 'platforms;android-36', 'build-tools;35.0.0')
if ($LASTEXITCODE -ne 0) { throw 'SDK installation failed. Review Android SDK terms and rerun with -AcceptSdkLicenses if you accept them.' }
if ($Emulator) {
    Install-SdkPackages @('emulator', 'system-images;android-35;default;x86_64')
    if ($LASTEXITCODE -ne 0) { throw 'Emulator component installation failed.' }
}
$taskAndroid = Join-Path $taskRoot 'apps/android'
New-Item -ItemType Directory -Force -Path $taskAndroid | Out-Null
("sdk.dir=" + $taskSdk.Replace('\','/')) | Set-Content -LiteralPath (Join-Path $taskAndroid 'local.properties') -Encoding ascii
Write-Host 'Portable Android toolchain prepared.'
