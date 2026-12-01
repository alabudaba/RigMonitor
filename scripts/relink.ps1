param([Parameter(Mandatory)][string]$LibraryPath, [Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$library=(Resolve-Path -LiteralPath $LibraryPath).Path
$project=Join-Path $root 'RecoveredSource/Fieldmeter.csproj'
dotnet restore $project --locked-mode -r win-x64
if($LASTEXITCODE){throw 'Restore failed'}
dotnet publish $project --no-restore -c Release -r win-x64 --self-contained true -p:ReplacementHardwareLibrary=$library -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -o $OutputDirectory
if($LASTEXITCODE){throw 'Relink failed'}
Get-FileHash -LiteralPath (Join-Path $OutputDirectory 'RigMonitor.exe')
