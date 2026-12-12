$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskPython = Join-Path $taskRoot 'ai/.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $taskPython)) {
    python -m venv (Join-Path $taskRoot 'ai/.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 is required to create the ML environment.' }
}
$taskRequirements = if (Test-Path -LiteralPath (Join-Path $taskRoot 'ai/requirements.lock')) { 'ai/requirements.lock' } else { 'ai/requirements.txt' }
& $taskPython -m pip install -r (Join-Path $taskRoot $taskRequirements)
if ($LASTEXITCODE -ne 0) { throw 'ML dependency installation failed.' }
& $taskPython -m pip install --no-deps -e (Join-Path $taskRoot 'ai')
if ($LASTEXITCODE -ne 0) { throw 'Training package installation failed.' }
