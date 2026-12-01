using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class Desk : ApplicationContext
{
    private readonly Host host = new Host();

    private readonly NotifyIcon tray;

    private readonly List<(EventWaitHandle Handle, RegisteredWaitHandle Wait)> signals = new();

    private readonly Control ui = new Control();

    private bool choosingFolder;
    private readonly Guest guest;
    private readonly Cloud cloud;
    private readonly CancellationTokenSource lifetime = new();
    private bool busy;
    private CancellationTokenSource pairing;
    private bool localOnly;
    private string website;

    private async void ActionAsync(Func<System.Threading.Tasks.Task> action)
    {
        if (busy || exiting)
            return;
        busy = true;
        try
        {
            await action();
        }
        catch (OperationCanceledException) { }
        catch (Exception e)
        {
            LocalState.Log("tray-action", e);
            if (!lifetime.IsCancellationRequested)
                MessageBox.Show(e.Message, "RigMonitor");
        }
        finally
        {
            busy = false;
        }
    }

    private bool Settings()
    {
        using var form = new Form
        {
            Text = "RigMonitor settings",
            Width = 460,
            Height = 236,
            StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
        };
        var label = new Label
        {
            Left = 12,
            Top = 82,
            Width = 425,
            Text = "Website origin (disconnect a linked account before changing)",
        };
        var input = new TextBox
        {
            Left = 12,
            Top = 108,
            Width = 416,
            Text = website ?? "",
        };
        var save = new Button
        {
            Left = 336,
            Top = 150,
            Width = 92,
            Text = "Save",
            DialogResult = DialogResult.OK,
        };
        var dashboard = new CheckBox { Left = 12, Top = 10, Width = 400, Text = "Open dashboard on launch", Checked = LocalState.OpenOnLaunch };
        var advanced = new CheckBox { Left = 12, Top = 44, Width = 410, Text = "Advanced settings · website origin" };
        label.Visible = input.Visible = false;
        advanced.CheckedChanged += (_, _) => label.Visible = input.Visible = advanced.Checked;
        form.Controls.AddRange(new Control[] { dashboard, advanced, label, input, save });
        form.AcceptButton = save;
        if (form.ShowDialog() != DialogResult.OK)
            return false;
        var next = LocalState.Origin(input.Text);
        if (cloud.Device != null && next != cloud.Device.Origin)
            throw new InvalidOperationException(
                "Disconnect your account before switching websites."
            );
        if (next != website)
        {
            if (MessageBox.Show("Use " + next + " for future connections?", "Change website",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                return false;
            LocalState.SaveOrigin(next);
            guest.Configure(next);
            website = next;
        }
        LocalState.OpenOnLaunch = dashboard.Checked;
        return true;
    }

    private async Task GuestMode()
    {
        var url = await ConsentGuest(lifetime.Token);
        if (url != null) Cloud.Browse(url);
    }

    private async Task<string> ConsentGuest(CancellationToken ct)
    {
        if (website == null && !Settings())
            return null;
        if (
            MessageBox.Show(
                "Share read-only hardware statistics with "
                    + website
                    + " in this browser for ten minutes? Cloud uploads will stop.",
                "Approve Guest Mode",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2
            ) != DialogResult.Yes
        )
            return null;
        ct.ThrowIfCancellationRequested();
        LocalState.LocalOnly = localOnly = true;
        await cloud.Stop();
        ct.ThrowIfCancellationRequested();
        return await guest.Approve(website);
    }

    private Task Link() => Link(null);

    private async Task Link(Action<string> provideCode)
    {
        if (website == null && !Settings())
            return;
        if (cloud.Device != null)
        {
            if (
                MessageBox.Show(
                    "Resume sending hardware readings to " + cloud.Device.Origin + "?",
                    "Resume remote monitoring",
                    MessageBoxButtons.YesNo
                ) != DialogResult.Yes
            )
                return;
            guest.Revoke();
            LocalState.LocalOnly = false;
            localOnly = false;
            cloud.Start();
            return;
        }
        guest.Revoke();
        await cloud.Stop();
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
        pairing = cancel;
        try
        {
            await cloud.Link(
                website,
                code =>
                {
                    tray.ShowBalloonTip(
                        10000,
                        "Approve this computer",
                        "Confirm code " + code + " on " + website,
                        ToolTipIcon.Info
                    );
                    provideCode?.Invoke(code);
                },
                cancel.Token, openBrowser: provideCode == null
            );
            localOnly = false;
        }
        finally
        {
            pairing = null;
            if (cloud.Device == null) cloud.Status = "Local only";
        }
    }

    private async Task<object> Onboard(string mode, string site, string intendedDevice, CancellationToken request)
    {
        var answer = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        ui.BeginInvoke(new Action(() =>
        {
            if (busy || lifetime.IsCancellationRequested || request.IsCancellationRequested || site != website)
            {
                answer.TrySetResult(null);
                return;
            }
            ActionAsync(async () =>
            {
                try
                {
                    if (mode == "guest")
                    {
                        var url = await ConsentGuest(request);
                        answer.TrySetResult(url == null ? null : new { grant = new Uri(url).Fragment[1..] });
                    }
                    else if (mode == "resume")
                    {
                        if (cloud.Device?.Id != intendedDevice || !localOnly) return;
                        await Link();
                        if (!localOnly) answer.TrySetResult(new { linked = intendedDevice });
                    }
                    else if (cloud.Device != null)
                        answer.TrySetResult(new { linked = cloud.Device.Id, suspended = localOnly });
                    else if (MessageBox.Show(
                        "Allow " + site + " to start account linking on this PC? Compare the code and confirm your account in the browser.",
                        "Allow account linking", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                        MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                    {
                        request.ThrowIfCancellationRequested();
                        await Link(code => answer.TrySetResult(new { code }));
                    }
                }
                finally { answer.TrySetResult(null); }
            });
        }));
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(request, lifetime.Token);
        return await answer.Task.WaitAsync(cancel.Token);
    }

    private void RegisterSignal(string name, Action action)
    {
        var handle = new EventWaitHandle(false, EventResetMode.AutoReset, TrayProgram.Signal(name));
        var wait = ThreadPool.RegisterWaitForSingleObject(handle, (_, _) =>
        {
            if (!lifetime.IsCancellationRequested) ui.BeginInvoke(action);
        }, null, -1, false);
        signals.Add((handle, wait));
    }

    private static string InstallPath =>
        Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fieldmeter",
            "Fieldmeter.exe"
        );

    private static bool Installed =>
        string.Equals(InstallPath, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase);

    private void ChooseFolder()
    {
        if (choosingFolder)
        {
            return;
        }
        choosingFolder = true;
        try
        {
            Form form = new Form();
            form.TopMost = true;
            form.ShowInTaskbar = false;
            form.Opacity = 0.0;
            form.Width = 1;
            form.Height = 1;
            using Form form2 = form;
            FolderBrowserDialog folderBrowserDialog = new FolderBrowserDialog();
            folderBrowserDialog.Description =
                "Choose a folder to browse in RigMonitor. Paired devices can see names, sizes and modification dates inside it.";
            folderBrowserDialog.ShowNewFolderButton = false;
            using FolderBrowserDialog folderBrowserDialog2 = folderBrowserDialog;
            form2.Show();
            if (folderBrowserDialog2.ShowDialog(form2) == DialogResult.OK)
            {
                host.SelectFolder(folderBrowserDialog2.SelectedPath);
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "Folder selection");
        }
        finally
        {
            choosingFolder = false;
        }
    }

    private void Open()
    {
        string text = host.Url + "/#" + host.Owner;
        string text2 = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            "Microsoft",
            "Edge",
            "Application",
            "msedge.exe"
        );
        if (File.Exists(text2))
        {
            ProcessStartInfo processStartInfo = new ProcessStartInfo(text2, "--app=" + text);
            processStartInfo.UseShellExecute = false;
            Process.Start(processStartInfo);
        }
        else
        {
            ProcessStartInfo processStartInfo2 = new ProcessStartInfo(text);
            processStartInfo2.UseShellExecute = true;
            Process.Start(processStartInfo2);
        }
    }

    private void Install()
    {
        if (
            MessageBox.Show(
                "Install RigMonitor for this Windows user and add it to the Start menu?",
                "Install RigMonitor",
                MessageBoxButtons.YesNo
            ) != DialogResult.Yes
        )
        {
            return;
        }
        try
        {
            Installation.Install(Application.ExecutablePath, InstallPath, Installation.Shortcut);
            Installation.RemoveShortcut(Installation.LegacyShortcut, InstallPath);
            MessageBox.Show(
                "Installed. Open RigMonitor from Start next time. You can enable startup from the installed app’s tray menu.",
                "RigMonitor"
            );
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "Installation failed");
        }
    }

    private async Task Uninstall()
    {
        if (!Installed || MessageBox.Show(
            "Remove the installed app, its startup entry and Start menu shortcut for this user?",
            "Uninstall RigMonitor", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
            MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        bool erase = MessageBox.Show("Also remove RigMonitor settings and unlink this computer?",
            "Remove local data", MessageBoxButtons.YesNo) == DialogResult.Yes;
        if (erase)
        {
            LocalState.LocalOnly = localOnly = true;
            if (cloud.Device != null)
            {
                try { await cloud.Disconnect(); }
                catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
                {
                    if (MessageBox.Show("Revocation could not be confirmed. Remove local data anyway? Unlink this PC on the website when online.",
                        "Computer still linked", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                        MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                }
            }
            Installation.ClearProfile(LocalState.DirectoryPath);
        }
        using var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true);
        if (run != null) Installation.SetStartup(run, InstallPath, false);
        Installation.RemoveShortcut(Installation.Shortcut, InstallPath);
        Installation.RemoveShortcut(Installation.LegacyShortcut, InstallPath);
        Installation.Retire(InstallPath);
        ExitThread();
    }

    internal Desk(bool background, bool link = false, bool guestMode = false, bool open = false)
    {
        guest = new Guest(host.Meters);
        cloud = new Cloud(host.Meters);
        website = cloud.Device?.Origin ?? LocalState.ReadOrigin();
        localOnly = LocalState.LocalOnly;
        if (!localOnly)
            cloud.Start();
        ui.CreateControl();
        _ = ui.Handle;
        Action pickFolder = () =>
        {
            ui.BeginInvoke(new Action(ChooseFolder));
        };
        host.PickFolder = pickFolder;
        ContextMenuStrip contextMenuStrip = new ContextMenuStrip
        {
            Items =
            {
                {
                    "Open RigMonitor",
                    (Image)null,
                    (EventHandler)(
                        (object param0, EventArgs param1) =>
                        {
                            Open();
                        }
                    )
                },
            },
        };
        var status = contextMenuStrip.Items.Add("Local only");
        status.Enabled = false;
        contextMenuStrip.Opening += (s, e) =>
            status.Text = host.Meters.Paused ? "Monitoring paused" : guest.Active ? "Guest access active" :
                host.Meters.PublicSample == null ? "Starting" : cloud.Status;
        contextMenuStrip.Items.Add("Guest Mode…", null, (s, e) => ActionAsync(GuestMode));
        contextMenuStrip.Items.Add("Third-party licenses and source…", null, (_, _) => Legal.Show());
        contextMenuStrip.Items.Add("Link account / resume uploads…", null, (s, e) =>
            ActionAsync(Link)
        );
        var cancelLink = contextMenuStrip.Items.Add("Cancel account linking", null, (_, _) => pairing?.Cancel());
        contextMenuStrip.Opening += (_, _) => cancelLink.Visible = pairing != null;
        contextMenuStrip.Items.Add("Disconnect account", null, (s, e) =>
            ActionAsync(async () =>
            {
                if (cloud.Device == null)
                    return;
                if (
                    MessageBox.Show(
                        "Unlink this PC and revoke its token?",
                        "Disconnect account",
                        MessageBoxButtons.YesNo
                    ) != DialogResult.Yes
                )
                    return;
                LocalState.LocalOnly = true;
                localOnly = true;
                try { await cloud.Disconnect(); }
                catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
                {
                    LocalState.Log("disconnect-unconfirmed", e);
                    if (MessageBox.Show(
                        "The server could not confirm revocation. Forget this link on this PC anyway? " +
                        "Unlink the computer on its old website when available. This does not revoke the server-side token.",
                        "Forget offline connection", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                        MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                    await cloud.ForgetLocal();
                }
                website = LocalState.ReadOrigin();
                guest.Configure(website);
            })
        );
        var pause = new ToolStripMenuItem(host.Meters.Paused ? "Resume monitoring" : "Pause monitoring");
        pause.Click += (s, e) =>
            ActionAsync(async () =>
            {
                LocalState.Paused = host.Meters.Paused = !host.Meters.Paused;
                pause.Text = host.Meters.Paused ? "Resume monitoring" : "Pause monitoring";
                if (host.Meters.Paused)
                    await cloud.Stop();
                else if (!localOnly)
                    cloud.Start();
            });
        contextMenuStrip.Items.Add(pause);
        contextMenuStrip.Items.Add("Settings…", null, (s, e) =>
            ActionAsync(() =>
            {
                Settings();
                return System.Threading.Tasks.Task.CompletedTask;
            })
        );
        if (!Installed)
        {
            contextMenuStrip.Items.Add(
                "Install for this user…",
                null,
                (object param0, EventArgs param1) =>
                {
                    Install();
                }
            );
        }
        else
        {
            ToolStripMenuItem startup = new ToolStripMenuItem(
                "Start in the tray at Windows sign-in"
            );
            using (
                RegistryKey registryKey = Registry.CurrentUser.OpenSubKey(
                    "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
                )
            )
            {
                startup.Checked = string.Equals(registryKey?.GetValue("Fieldmeter") as string,
                    Installation.StartupCommand(InstallPath), StringComparison.OrdinalIgnoreCase);
            }
            startup.Click += (object param0, EventArgs param1) =>
            {
                try
                {
                    using RegistryKey registryKey2 = Registry.CurrentUser.CreateSubKey(
                        "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
                    );
                    Installation.SetStartup(registryKey2, InstallPath, !startup.Checked);
                    startup.Checked = !startup.Checked;
                }
                catch (Exception ex)
                {
                    MessageBox.Show(ex.Message, "Startup setting");
                }
            };
            contextMenuStrip.Items.Add(startup);
            contextMenuStrip.Items.Add("Uninstall…", null, (_, _) => ActionAsync(Uninstall));
        }
        contextMenuStrip.Items.Add("Quit and disconnect", null, (object param0, EventArgs param1) =>
        {
            ExitThread();
        });
        tray = new NotifyIcon
        {
            Text = "RigMonitor • PC monitor",
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
            ContextMenuStrip = contextMenuStrip,
            Visible = true,
        };
        tray.DoubleClick += (object param0, EventArgs param1) =>
        {
            Open();
        };
        RegisterSignal("Show.v1", Open);
        RegisterSignal("Guest", () => ActionAsync(GuestMode));
        RegisterSignal("Link", () => ActionAsync(Link));
        if (website != null) guest.Configure(website);
        guest.Onboard = Onboard;
        StartBridge();
        if (guestMode)
            ui.BeginInvoke(new Action(() => ActionAsync(GuestMode)));
        else if (link)
            ui.BeginInvoke(new Action(() => ActionAsync(Link)));
        else if (TrayProgram.OpenDashboard(background, open, LocalState.OpenOnLaunch))
        {
            Open();
        }
    }

    private async void StartBridge()
    {
        try { await guest.Listen(); }
        catch (Exception e) { LocalState.Log("loopback-unavailable", e); }
    }

    private bool exiting;

    protected override async void ExitThreadCore()
    {
        if (exiting) return;
        exiting = true;
        lifetime.Cancel();

        try
        {
            await cloud.Stop();
            cloud.Dispose();
        }
        catch (Exception e)
        {
            LocalState.Log("cloud-shutdown", e);
        }

        try
        {
            await guest.DisposeAsync();
        }
        catch (Exception e)
        {
            LocalState.Log("guest-shutdown", e);
        }
        foreach (var signal in signals) { signal.Wait.Unregister(null); signal.Handle.Dispose(); }
        tray.Visible = false;
        tray.Dispose();
        ui.Dispose();
        host.Dispose();
        base.ExitThreadCore();
    }
}
