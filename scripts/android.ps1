param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Tasks = @(':engine:test', ':app:assembleDebug'))
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskJdk = Join-Path $taskRoot '.toolchains/jdk21'
if (Test-Path -LiteralPath $taskJdk) { $env:JAVA_HOME = $taskJdk; $env:PATH = "$taskJdk\bin;$env:PATH" }
$env:GRADLE_USER_HOME = Join-Path $taskRoot '.toolchains/gradle-cache'
$env:ANDROID_USER_HOME = Join-Path $taskRoot '.toolchains/android-user'
$taskWrapper = Join-Path $taskRoot 'apps/android/gradlew.bat'
if (!(Test-Path -LiteralPath $taskWrapper)) { throw 'Run setup-android.ps1 and generate the project Gradle wrapper first.' }
& $taskWrapper -p (Join-Path $taskRoot 'apps/android') --no-daemon @Tasks
exit $LASTEXITCODE
