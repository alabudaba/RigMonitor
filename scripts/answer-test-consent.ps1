param([Parameter(Mandatory)][int]$ProcessId,[ValidateSet('Yes','No')]$Choice='Yes',[ValidateSet('Approve Guest Mode','Allow account linking','Resume remote monitoring')]$Title='Approve Guest Mode')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ConsentButton {
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr dialog, int id);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
}
"@
$root=[Windows.Automation.AutomationElement]::RootElement
$byPid=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty,$ProcessId)
$deadline=[DateTime]::UtcNow.AddSeconds(35)
do {
    foreach($dialog in $root.FindAll([Windows.Automation.TreeScope]::Children,$byPid)){
        if($dialog.Current.Name -ne $Title){continue}
        $id=if($Choice -eq 'Yes'){'6'}else{'7'}
        $window=[IntPtr]::new($dialog.Current.NativeWindowHandle)
        $button=[ConsentButton]::GetDlgItem($window,[int]$id)
        if($button -ne [IntPtr]::Zero -and [ConsentButton]::PostMessage($window,273,[IntPtr]::new([int]$id),$button)){return}
    }
    Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)
throw 'Expected consent dialog on the isolated test process'

