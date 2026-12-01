param([string]$WebsiteOrigin)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project=Join-Path $root 'RecoveredSource\Fieldmeter.csproj'
$out=Join-Path $root 'release'
$properties=@('-p:PublishSingleFile=true','-p:IncludeNativeLibrariesForSelfExtract=true','-p:EnableCompressionInSingleFile=true','-p:DebugType=none','-p:DebugSymbols=false')
if($WebsiteOrigin) {
    $uri=[uri]$WebsiteOrigin
    if($uri.Scheme -ne 'https' -or $uri.Authority -ne $uri.Host -or $uri.GetLeftPart('Authority') -cne $WebsiteOrigin){throw 'Provide an exact production HTTPS website origin.'}
    $properties+="-p:WebsiteOrigin=$WebsiteOrigin"
}
dotnet restore $project --locked-mode -r win-x64 -p:SelfContained=true -p:PublishSingleFile=true
if($LASTEXITCODE){throw 'Restore failed'}
dotnet publish $project --no-restore -c Release -r win-x64 --self-contained true @properties -o $out
if($LASTEXITCODE){throw 'Publish failed'}
$file=Get-Item (Join-Path $out 'RigMonitor.exe')
$hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if($hash -eq 'ba3c584ee785654fecbe01d35c857c5e69494fe5b33a287c71b9d2bd7d179040'){ throw 'Unexpected original executable' }
$manifest=[ordered]@{version=$file.VersionInfo.ProductVersion;filename=$file.Name;sha256=$hash;size=$file.Length}
[IO.File]::WriteAllText((Join-Path $out 'manifest.json'),($manifest|ConvertTo-Json))
$manifest|ConvertTo-Json
