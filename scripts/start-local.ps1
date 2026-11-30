param([ValidateRange(1024,65535)][int]$Port=3100)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$env:FIELDMETER_MODE='development'
$env:PUBLIC_ORIGIN="http://127.0.0.1:$Port"
$env:PORT=[string]$Port
$env:DATABASE_PATH=Join-Path $root '.local\fieldmeter.db'
$env:ENABLE_DOWNLOADS='true'
& node (Join-Path $root 'web\server.js')
exit $LASTEXITCODE
