param([string]$Destination = 'artifacts/third-party-sources')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (![IO.Path]::IsPathRooted($Destination)) { $Destination = Join-Path $root $Destination }
New-Item -ItemType Directory -Path $Destination -Force | Out-Null
$records = foreach ($source in (Get-Content (Join-Path $root 'docs/source-lock.json') -Raw | ConvertFrom-Json)) {
    $name = "$($source.name)-$($source.version)-source.zip"
    $url = "https://codeload.github.com/$($source.repository)/zip/$($source.revision)"
    $file = Join-Path $Destination $name
    Invoke-WebRequest $url -OutFile $file
    if($source.sha256 -and (Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant() -ne $source.sha256){throw "Source archive checksum mismatch: $name"}
    [ordered]@{name=$name;url=$url;revision=$source.revision;sha256=(Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant();size=(Get-Item -LiteralPath $file).Length}
}
[IO.File]::WriteAllText((Join-Path $Destination 'sources.json'), (ConvertTo-Json -InputObject @($records) -Depth 4) + "`n")
Write-Output "Collected $(@($records).Count) pinned corresponding-source archives."
