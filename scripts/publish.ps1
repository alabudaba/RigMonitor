param([string]$WebsiteOrigin, [string]$OutputDirectory='release', [switch]$RequireTaggedSource)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $root
try {
  $project=Join-Path $root 'RecoveredSource/Fieldmeter.csproj'
  [xml]$xml=Get-Content -LiteralPath $project
  $version=[string]$xml.Project.PropertyGroup.Version
  $tag="v$version"
  $revision=(& git rev-parse HEAD).Trim()
  if($LASTEXITCODE){throw 'Source revision unavailable'}
  $dirty=!!(& git status --porcelain --untracked-files=normal)
  $status=Get-Content docs/licensing-status.json -Raw | ConvertFrom-Json
  # --quiet makes an absent development tag an expected nonzero result, not a fatal stderr record.
  # Isolate the native-command preference so PowerShell 7's strict native error mode also permits it.
  $tagRevision = & {
    $PSNativeCommandUseErrorActionPreference = $false
    $resolved = & git rev-parse --verify --quiet "refs/tags/$tag^{commit}"
    if ($LASTEXITCODE -eq 0) { $resolved }
  }
  $tagMatches=($null -ne $tagRevision -and $tagRevision -eq $revision)
  if($RequireTaggedSource) {
    if($dirty){throw 'Final distribution requires a clean committed source tree'}
    if($null -eq $tagRevision){throw "Official releases require tag $tag to exist and resolve to a commit."}
    if(!$tagMatches){throw 'The release tag must point to this exact source revision. Never move historical tags.'}
    if(!$status.distributionReady -or $status.blockers.Count){throw 'Unresolved licensing blockers; see docs/licensing-status.json'}
  }
  if(![IO.Path]::IsPathRooted($OutputDirectory)){$OutputDirectory=Join-Path $root $OutputDirectory}
  New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
  $stage=Join-Path $root ('artifacts/build-'+[guid]::NewGuid().ToString('N'))
  $publish=Join-Path $stage 'publish'; $package=Join-Path $stage 'package'
  New-Item -ItemType Directory -Path $publish,$package -Force | Out-Null
  $properties=@('-p:PublishSingleFile=true','-p:IncludeNativeLibrariesForSelfExtract=true','-p:EnableCompressionInSingleFile=true','-p:DebugType=none','-p:DebugSymbols=false',"-p:BuildSourceRevision=$revision")
  if($WebsiteOrigin) {
    $uri=[uri]$WebsiteOrigin
    if($uri.Scheme -ne 'https' -or $uri.Authority -ne $uri.Host -or $uri.GetLeftPart('Authority') -cne $WebsiteOrigin){throw 'Provide an exact production HTTPS website origin.'}
    $properties+="-p:WebsiteOrigin=$WebsiteOrigin"
  }
  dotnet restore $project --locked-mode -r win-x64 -p:SelfContained=true -p:PublishSingleFile=true
  if($LASTEXITCODE){throw 'Restore failed'}
  dotnet publish $project --no-restore -c Release -r win-x64 --self-contained true @properties -o $publish
  if($LASTEXITCODE){throw 'Publish failed'}
  $file=Get-Item (Join-Path $publish 'RigMonitor.exe')
  $manifest=[ordered]@{version=$version;tag=$tag;filename=$file.Name;sha256=(Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant();size=$file.Length;sourceRevision=$revision;sourceDirty=$dirty;distributionReady=(!$dirty -and $tagMatches -and $status.distributionReady -and !$status.blockers.Count)}
  [IO.File]::WriteAllText((Join-Path $package 'manifest.json'),($manifest|ConvertTo-Json)+"`n")
  Copy-Item -LiteralPath $file.FullName -Destination $package
  dotnet run --project scripts/ReleaseInspector -- $file.FullName (Join-Path $package 'desktop-inventory.json')
  if($LASTEXITCODE){throw 'Bundle inspection failed'}
  Copy-Item LICENSE,THIRD-PARTY-NOTICES.md -Destination $package
  New-Item -ItemType Directory -Path (Join-Path $package 'docs') -Force | Out-Null
  Copy-Item docs/RELINKING.md,docs/licensing-status.json,docs/source-lock.json -Destination (Join-Path $package 'docs')
  Copy-Item docs/third-party -Destination (Join-Path $package 'docs') -Recurse
  Copy-Item docs/releases/$version.md -Destination (Join-Path $package 'RELEASE-NOTES.md')
  $sources=Join-Path $stage 'sources'
  New-Item -ItemType Directory -Path (Join-Path $sources 'third-party') -Force | Out-Null
  & (Join-Path $PSScriptRoot 'collect-sources.ps1') -Destination (Join-Path $sources 'third-party')
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip=[IO.Compression.ZipFile]::Open((Join-Path $sources "RigMonitor-$version-source.zip"),[IO.Compression.ZipArchiveMode]::Create)
  try {
    $paths=& git ls-files --cached --others --exclude-standard -- RecoveredSource scripts web tests docs README.md LICENSE THIRD-PARTY-NOTICES.md CONTRIBUTING.md API_SPEC.md SECURITY.md CHANGELOG.md TASKS.md Dockerfile .dockerignore .gitignore .gitattributes fly.toml
    foreach($relative in ($paths | Sort-Object -Unique)) {
      if($relative -match '(^|/)(node_modules|bin|obj|data)/|\.(db|sqlite|dpapi|key|pem|pfx|exe|zip|log)(\.|$)|(^|/)\.env'){throw "Unexpected private/build file in source selection: $relative"}
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $root $relative),$relative,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
  } finally {$zip.Dispose()}
  Copy-Item docs/RELINKING.md -Destination $sources
  foreach($suffix in @('sources','win-x64')) {
    $target=Join-Path $OutputDirectory "RigMonitor-$version-$suffix.zip"
    if(Test-Path -LiteralPath $target){throw 'Versioned package already exists. Use a fresh output directory.'}
    $inputDir=if($suffix -eq 'sources'){$sources}else{$package}
    Compress-Archive -Path (Join-Path $inputDir '*') -DestinationPath $target
  }
  Get-ChildItem -LiteralPath $package -File | Copy-Item -Destination $OutputDirectory
  Copy-Item (Join-Path $package 'docs') -Destination $OutputDirectory -Recurse -Force
  $sums=Get-ChildItem -LiteralPath $OutputDirectory -File | Where-Object {$_.Name -ne 'SHA256SUMS' -and $_.Name -ne 'github-verification.json'} | Sort-Object Name | ForEach-Object {"$((Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant())  $($_.Name)"}
  [IO.File]::WriteAllLines((Join-Path $OutputDirectory 'SHA256SUMS'),$sums)
  $manifest|ConvertTo-Json
} finally {Pop-Location}
