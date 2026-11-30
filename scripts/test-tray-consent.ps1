# Run from a Windows desktop session with the local site running on 3100.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$exe=(Resolve-Path (Join-Path $PSScriptRoot '..\release\Fieldmeter.exe')).Path
if(Get-Process Fieldmeter -ErrorAction SilentlyContinue){throw 'Close the existing Fieldmeter instance before this consent test.'}
$profileDir=Join-Path ([IO.Path]::GetTempPath()) ("fieldmeter-consent-"+[guid]::NewGuid())
$priorProfile=$env:FIELDMETER_PROFILE
$priorOrigin=$env:FIELDMETER_ORIGIN
$env:FIELDMETER_PROFILE=$profileDir
$env:FIELDMETER_ORIGIN='http://127.0.0.1:3100'
function Find-Dialog($processId) {
    $root=[Windows.Automation.AutomationElement]::RootElement
    $condition=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,$processId)
    foreach($window in $root.FindAll([Windows.Automation.TreeScope]::Children,$condition)){
        if($window.Current.Name -eq 'Approve Guest Mode'){return $window}
    }
}
try {
    foreach($choice in @('No','Yes')){
        $app=Start-Process -FilePath $exe -ArgumentList '/guest' -PassThru -WindowStyle Hidden
        try {
            $until=[datetime]::UtcNow.AddSeconds(20)
            do {$dialog=Find-Dialog $app.Id;if(!$dialog){Start-Sleep -Milliseconds 200}}until($dialog -or [datetime]::UtcNow -gt $until)
            if(!$dialog){throw 'Consent prompt was not observed'}
            if(Get-NetTCPConnection -State Listen -LocalPort 47653 -ErrorAction SilentlyContinue){throw 'Guest listener existed before consent'}
            $id=if($choice -eq 'Yes'){'6'}else{'7'}
            $button=$dialog.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$id))
            if(!$button){throw 'Expected consent button unavailable'}
            $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
            Start-Sleep -Seconds 3
            $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 47653 -ErrorAction SilentlyContinue)
            if($choice -eq 'No' -and $listeners.Count){throw 'Listener active after denial'}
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
