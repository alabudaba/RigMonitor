using System.Diagnostics;
using Microsoft.Win32;

internal static class InstallChecks
{
    internal static void RetireTestCopy()
    {
        string exe = Environment.ProcessPath!;
        if (!System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(exe), @"^Fieldmeter-check-[a-f0-9]{32}\.exe$"))
            throw new InvalidOperationException("Expected disposable test copy");
        Console.WriteLine(Installation.Retire(exe));
    }

    internal static async Task Run(string directory)
    {
        var exe = Environment.ProcessPath!;
        var installed = Path.Combine(directory, "Fieldmeter.exe");
        var shortcut = Path.Combine(directory, "Fieldmeter.lnk");
        var unrelated = Path.Combine(directory, "keep.txt");
        File.WriteAllText(unrelated, "keep");
        Installation.Install(exe, installed, shortcut);
        Installation.Install(exe, installed, shortcut);
        if (new FileInfo(installed).Length != new FileInfo(exe).Length || !File.Exists(shortcut))
            throw new Exception("Per-user package or shortcut missing");
        Installation.RemoveShortcut(shortcut, unrelated);
        if (!File.Exists(shortcut)) throw new Exception("Removed unrelated shortcut");
        Installation.RemoveShortcut(shortcut, installed);
        if (File.Exists(shortcut)) throw new Exception("Owned shortcut survived uninstall");

        string key = @"Software\Fieldmeter-check-" + Guid.NewGuid().ToString("N");
        try
        {
            using var run = Registry.CurrentUser.CreateSubKey(key);
            Installation.SetStartup(run, installed, true);
            if (!Equals(run.GetValue("Fieldmeter"), Installation.StartupCommand(installed))) throw new Exception("Startup path");
            Installation.SetStartup(run, installed, false);
            if (run.GetValue("Fieldmeter") != null) throw new Exception("Startup cleanup");
            run.SetValue("Fieldmeter", unrelated);
            Installation.SetStartup(run, installed, false);
            if (!Equals(run.GetValue("Fieldmeter"), unrelated)) throw new Exception("Unrelated startup entry removed");
        }
        finally { Registry.CurrentUser.DeleteSubKey(key, false); }
        LocalState.SaveOrigin("https://example.invalid");
        Installation.ClearProfile(directory);
        if (File.Exists(Path.Combine(directory, "website.txt")) || !File.Exists(unrelated)) throw new Exception("Profile cleanup");

        string copy = Path.Combine(Path.GetDirectoryName(exe)!, "Fieldmeter-check-" + Guid.NewGuid().ToString("N") + ".exe");
        File.Copy(exe, copy);
        try
        {
            using var child = Process.Start(new ProcessStartInfo(copy, "--retire-self-test")
                { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })!;
            var retired = (await child.StandardOutput.ReadToEndAsync()).Trim();
            await child.WaitForExitAsync();
            if (child.ExitCode != 0 || File.Exists(copy) || string.IsNullOrEmpty(retired)) throw new Exception("Self-removal failed");
            for (int i = 0; i < 100 && File.Exists(retired); i++) await Task.Delay(100);
            if (File.Exists(retired)) throw new Exception("Pending binary cleanup");
        }
        finally { File.Delete(copy); }
        Console.WriteLine("Install, reinstall, shortcut, startup ownership, profile cleanup and running image removal passed.");
    }
}

