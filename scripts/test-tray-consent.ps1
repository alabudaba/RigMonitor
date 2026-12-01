# Run from a Windows desktop session with the local site running on 3100.
$ErrorActionPreference='Stop'
$exe=(Resolve-Path (Join-Path $PSScriptRoot '..\release\RigMonitor.exe')).Path
if(Get-NetTCPConnection -State Listen -LocalPort 47653 -ErrorAction SilentlyContinue){throw 'Loopback port is in use. Run this test on an isolated desktop.'}
$profileDir=Join-Path ([IO.Path]::GetTempPath()) ("fieldmeter-consent-"+[guid]::NewGuid())
$priorProfile=$env:FIELDMETER_PROFILE
$priorOrigin=$env:FIELDMETER_ORIGIN
$env:FIELDMETER_PROFILE=$profileDir
$env:FIELDMETER_ORIGIN='http://127.0.0.1:3100'
try {
    foreach($choice in @('No','Yes')){
        $app=Start-Process -FilePath $exe -ArgumentList '/guest' -PassThru -WindowStyle Hidden
        try {
            & (Join-Path $PSScriptRoot 'answer-test-consent.ps1') -ProcessId $app.Id -Choice $choice
            Start-Sleep -Seconds 2
            $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 47653 -ErrorAction SilentlyContinue)
            $localOnly=Test-Path -LiteralPath (Join-Path $profileDir 'local-only')
            if($localOnly -ne ($choice -eq 'Yes')){throw 'Consent decision was not respected'}
            if($choice -eq 'Yes' -and ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].OwningProcess -ne $app.Id)){throw 'Expected approved loopback listener'}
            Write-Output "Tray decision $choice passed"
        } finally {if(!$app.HasExited){$app.Kill();$app.WaitForExit()};$app.Dispose()}
    }
} finally {
    $env:FIELDMETER_PROFILE=$priorProfile
    $env:FIELDMETER_ORIGIN=$priorOrigin
    if(Test-Path -LiteralPath $profileDir){
        $actual=(Resolve-Path -LiteralPath $profileDir).Path
        if([IO.Path]::GetDirectoryName($actual) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and [IO.Path]::GetFileName($actual) -match '^fieldmeter-consent-[a-f0-9-]{36}$'){Remove-Item -LiteralPath $actual -Recurse -Force}
    }
}
