using System;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class TrayProgram
{
    // Keep the original mutex for ordinary installs. Explicit test/development profiles are isolated.
    private static readonly string Suffix = Environment.GetEnvironmentVariable("FIELDMETER_PROFILE") == null
        ? "" : "." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            Path.GetFullPath(LocalState.DirectoryPath).TrimEnd(Path.DirectorySeparatorChar).ToUpperInvariant())));
    internal static string Signal(string name) => @"Local\Fieldmeter." + name + Suffix;

    internal static bool OpenDashboard(bool background, bool open, bool preference) =>
        !background && (open || preference);

    [STAThread]
    private static void Main(string[] args)
    {
        bool Has(string flag) => Array.Exists(args, a => a.Equals(flag, StringComparison.OrdinalIgnoreCase));
        bool background = Has("/background"), guest = Has("/guest"), link = Has("/link"), open = Has("/open");
        using var mutex = new Mutex(true, Signal("Desktop.v1"), out bool first);
        var version = typeof(TrayProgram).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion;
        var marker = Signal("Running." + version);
        if (!first)
        {
            if (background && !guest && !link) return;
            if (!EventWaitHandle.TryOpenExisting(marker, out var ready))
            {
                MessageBox.Show("Another Fieldmeter version is running. Quit that copy, then launch this version again.", "Fieldmeter is already running");
                return;
            }
            using (ready)
            {
                if (!ready.WaitOne(5000)) return;
                string action = guest ? "Guest" : link ? "Link" : open || LocalState.OpenOnLaunch ? "Show.v1" : null;
                if (action != null && EventWaitHandle.TryOpenExisting(Signal(action), out var signal))
                    using (signal) signal.Set();
            }
            return;
        }
        using var started = new EventWaitHandle(false, EventResetMode.ManualReset, marker);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            using var desk = new Desk(background, link, guest, open);
            started.Set();
            Application.Run(desk);
        }
        catch (Exception e)
        {
            LocalState.Log("startup", e);
            MessageBox.Show(e.Message, "Fieldmeter could not start");
        }
    }
}
