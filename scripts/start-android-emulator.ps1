param([switch]$Headless)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$env:JAVA_HOME = Join-Path $taskRoot '.toolchains/jdk21'
$env:ANDROID_HOME = Join-Path $taskRoot '.toolchains/android-sdk'
$env:ANDROID_USER_HOME = Join-Path $taskRoot '.toolchains/android-user'
$env:ANDROID_AVD_HOME = Join-Path $taskRoot '.toolchains/avd'
$taskImage = Join-Path $env:ANDROID_HOME 'system-images/android-35/default/x86_64/system.img'
if (!(Test-Path -LiteralPath $taskImage)) { throw 'Run scripts/setup-android.ps1 -Emulator first, after reviewing the Android SDK terms.' }
New-Item -ItemType Directory -Force $env:ANDROID_AVD_HOME | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $env:ANDROID_AVD_HOME 'scamshield-api35.ini'))) {
    'no' | & (Join-Path $env:ANDROID_HOME 'cmdline-tools/19.0/bin/avdmanager.bat') create avd --name scamshield-api35 --package 'system-images;android-35;default;x86_64' --device pixel_2
    if ($LASTEXITCODE -ne 0) { throw 'The test emulator could not be created.' }
}
$taskArguments = @('-avd', 'scamshield-api35', '-no-audio', '-no-snapshot', '-gpu', 'swiftshader', '-memory', '1536', '-cores', '2')
if ($Headless) { $taskArguments += '-no-window' }
& (Join-Path $env:ANDROID_HOME 'emulator/emulator.exe') @taskArguments
exit $LASTEXITCODE
