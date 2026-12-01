using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

internal static class Installation
{
    internal static string Shortcut => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs), "RigMonitor.lnk");
    internal static string LegacyShortcut => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Fieldmeter.lnk");

    internal static string StartupCommand(string exe) => "\"" + exe + "\" /background";

    internal static void SetStartup(RegistryKey key, string exe, bool enable)
    {
        var existing = key.GetValue("Fieldmeter");
        var command = StartupCommand(exe);
        if (existing != null && !string.Equals(existing as string, command, StringComparison.OrdinalIgnoreCase))
        {
            if (enable) throw new IOException("The RigMonitor startup entry points to a different program.");
            return;
        }
        if (enable) key.SetValue("Fieldmeter", command);
        else key.DeleteValue("Fieldmeter", false);
    }

    internal static void Install(string source, string target, string shortcut)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        if (File.Exists(target))
        {
            var installed = FileVersionInfo.GetVersionInfo(target);
            var current = FileVersionInfo.GetVersionInfo(source);
            bool legacyProduct = installed.ProductName == "Fieldmeter" && current.ProductName == "RigMonitor";
            if ((!legacyProduct && installed.ProductName != current.ProductName) ||
                !Version.TryParse(installed.FileVersion, out var previous) ||
                !Version.TryParse(current.FileVersion, out var next) || previous > next)
                throw new IOException("A newer or unrecognized installed file exists. Review it before replacing it.");
        }
        WithShortcut(shortcut, entry =>
        {
            if (File.Exists(shortcut) && !string.Equals((string)entry.TargetPath, target, StringComparison.OrdinalIgnoreCase))
                throw new IOException("The Start menu shortcut points to a different program.");
            string staging = target + "." + Guid.NewGuid().ToString("N") + ".new";
            try
            {
                File.Copy(source, staging);
                File.Move(staging, target, true);
            }
            finally { File.Delete(staging); }
            entry.TargetPath = target;
            entry.Save();
        });
    }

    private static void WithShortcut(string path, Action<dynamic> use)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        try
        {
            dynamic entry = shell.CreateShortcut(path);
            try { use(entry); }
            finally { Marshal.FinalReleaseComObject(entry); }
        }
        finally { Marshal.FinalReleaseComObject(shell); }
    }

    internal static void RemoveShortcut(string path, string target)
    {
        if (!File.Exists(path)) return;
        WithShortcut(path, entry =>
        {
            if (string.Equals((string)entry.TargetPath, target, StringComparison.OrdinalIgnoreCase))
                File.Delete(path);
        });
    }

    internal static void ClearProfile(string directory)
    {
        if (!Directory.Exists(directory)) return;
        foreach (string name in new[] { "device.dpapi", "local-only", "website.txt", "open-dashboard",
            "paused", "events.log", "events.log.1" })
            File.Delete(Path.Combine(directory, name));
    }

    internal static string Retire(string exe)
    {
        // A later install can reuse the original path without racing the cleanup process.
        string retired = Path.Combine(Path.GetDirectoryName(exe), "Fieldmeter-" + Guid.NewGuid().ToString("N") + ".removed");
        File.Move(exe, retired);
        try
        {
            var cleanup = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,
                @"WindowsPowerShell\v1.0\powershell.exe")) { UseShellExecute = false, CreateNoWindow = true };
            cleanup.Environment["FIELDMETER_RETIRED"] = retired;
            cleanup.Environment["FIELDMETER_EXIT_PID"] = Environment.ProcessId.ToString();
            cleanup.ArgumentList.Add("-NoProfile");
            cleanup.ArgumentList.Add("-NonInteractive");
            cleanup.ArgumentList.Add("-Command");
            cleanup.ArgumentList.Add("Wait-Process -Id $env:FIELDMETER_EXIT_PID -Timeout 60 -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $env:FIELDMETER_RETIRED -ErrorAction Stop");
            using var helper = Process.Start(cleanup);
        }
        catch { File.Move(retired, exe); throw; }
        return retired;
    }
}

