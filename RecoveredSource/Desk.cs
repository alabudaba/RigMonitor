using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class Desk : ApplicationContext
{
    private readonly Host host = new Host();

    private readonly NotifyIcon tray;

    private readonly EventWaitHandle reopen;

    private readonly RegisteredWaitHandle registration;

    private readonly Control ui = new Control();

    private bool choosingFolder;
    private readonly Guest guest;
    private readonly Cloud cloud;
    private readonly CancellationTokenSource lifetime = new();
    private bool busy;
    private bool localOnly;
    private string website;

    private async void ActionAsync(Func<System.Threading.Tasks.Task> action)
    {
        if (busy)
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
                MessageBox.Show(e.Message, "Fieldmeter");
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
            Text = "Fieldmeter settings",
            Width = 460,
            Height = 164,
            StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
        };
        var label = new Label
        {
            Left = 12,
            Top = 12,
            Width = 425,
            Text = "Website origin for Guest Mode and account linking",
        };
        var input = new TextBox
        {
            Left = 12,
            Top = 39,
            Width = 416,
            Text = website ?? "",
        };
        var save = new Button
        {
            Left = 336,
            Top = 73,
            Width = 92,
            Text = "Save",
            DialogResult = DialogResult.OK,
        };
        form.Controls.AddRange(new Control[] { label, input, save });
        form.AcceptButton = save;
        if (form.ShowDialog() != DialogResult.OK)
            return false;
        var next = LocalState.Origin(input.Text);
        if (cloud.Device != null && next != cloud.Device.Origin)
            throw new InvalidOperationException(
                "Disconnect your account before switching websites."
            );
        guest.Revoke();
        LocalState.SaveOrigin(next);
        website = next;
        return true;
    }

    private async System.Threading.Tasks.Task GuestMode()
    {
        if (website == null && !Settings())
            return;
        if (
            MessageBox.Show(
                "Share read-only hardware statistics with "
                    + website
                    + " in this browser for ten minutes? Cloud uploads will stop.",
                "Approve Guest Mode",
                MessageBoxButtons.YesNo
            ) != DialogResult.Yes
        )
            return;
        await cloud.Stop();
        LocalState.LocalOnly = true;
        localOnly = true;
        Cloud.Browse(await guest.Approve(website));
    }

    private async System.Threading.Tasks.Task Link()
    {
        if (website == null && !Settings())
            return;
        guest.Revoke();
        await cloud.Stop();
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
            LocalState.LocalOnly = false;
            localOnly = false;
            cloud.Start();
            return;
        }
        await cloud.Link(
            website,
            code =>
                tray.ShowBalloonTip(
                    10000,
                    "Approve this computer",
                    "Confirm code " + code + " on " + website,
                    ToolTipIcon.Info
                ),
            lifetime.Token
        );
        LocalState.LocalOnly = false;
        localOnly = false;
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
                "Choose a folder to browse in Fieldmeter. Paired devices can see names, sizes and modification dates inside it.";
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
                "Install Fieldmeter for this Windows user and add it to the Start menu?",
                "Install Fieldmeter",
                MessageBoxButtons.YesNo
            ) != DialogResult.Yes
        )
        {
            return;
        }
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(InstallPath));
            if (!Installed)
            {
                File.Copy(Application.ExecutablePath, InstallPath, overwrite: true);
            }
            string text = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                "Fieldmeter.lnk"
            );
            Type typeFromProgID = Type.GetTypeFromProgID("WScript.Shell", throwOnError: true);
            object target = Activator.CreateInstance(typeFromProgID);
            object obj = typeFromProgID.InvokeMember(
                "CreateShortcut",
                BindingFlags.InvokeMethod,
                null,
                target,
                new object[1] { text }
            );
            obj.GetType()
                .InvokeMember(
                    "TargetPath",
                    BindingFlags.SetProperty,
                    null,
                    obj,
                    new object[1] { InstallPath }
                );
            obj.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, obj, null);
            MessageBox.Show(
                "Installed. Open Fieldmeter from Start next time. You can enable startup from the installed app’s tray menu.",
                "Fieldmeter"
            );
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "Installation failed");
        }
    }

    internal Desk(bool background, bool link = false, bool guestMode = false)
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
                    "Open Fieldmeter",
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
            status.Text = host.Meters.Paused ? "Monitoring paused" : cloud.Status;
        contextMenuStrip.Items.Add("Guest Mode…", null, (s, e) => ActionAsync(GuestMode));
        contextMenuStrip.Items.Add("Link account / resume uploads…", null, (s, e) =>
            ActionAsync(Link)
        );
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
                await cloud.Disconnect();
            })
        );
        var pause = new ToolStripMenuItem("Pause monitoring");
        pause.Click += (s, e) =>
            ActionAsync(async () =>
            {
                host.Meters.Paused = !host.Meters.Paused;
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
                startup.Checked = registryKey != null && registryKey.GetValue("Fieldmeter") != null;
            }
            startup.Click += (object param0, EventArgs param1) =>
            {
                try
                {
                    using RegistryKey registryKey2 = Registry.CurrentUser.CreateSubKey(
                        "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
                    );
                    if (startup.Checked)
                    {
                        registryKey2.DeleteValue("Fieldmeter", throwOnMissingValue: false);
                    }
                    else
                    {
                        registryKey2.SetValue("Fieldmeter", "\"" + InstallPath + "\" /background");
                    }
                    startup.Checked = !startup.Checked;
                }
                catch (Exception ex)
                {
                    MessageBox.Show(ex.Message, "Startup setting");
                }
            };
            contextMenuStrip.Items.Add(startup);
        }
        contextMenuStrip.Items.Add("Quit and disconnect", null, (object param0, EventArgs param1) =>
        {
            ExitThread();
        });
        tray = new NotifyIcon
        {
            Text = "Fieldmeter • PC monitor",
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
            ContextMenuStrip = contextMenuStrip,
            Visible = true,
        };
        tray.DoubleClick += (object param0, EventArgs param1) =>
        {
            Open();
        };
        reopen = new EventWaitHandle(
            initialState: false,
            EventResetMode.AutoReset,
            "Local\\Fieldmeter.Show.v1"
        );
        registration = ThreadPool.RegisterWaitForSingleObject(
            reopen,
            (object param0, bool param1) =>
            {
                if (!ui.IsDisposed)
                {
                    ui.BeginInvoke(new Action(Open));
                }
            },
            null,
            -1,
            executeOnlyOnce: false
        );
        if (guestMode)
            ui.BeginInvoke(new Action(() => ActionAsync(GuestMode)));
        else if (link)
            ui.BeginInvoke(new Action(() => ActionAsync(Link)));
        else if (!background)
        {
            Open();
        }
    }

    protected override void ExitThreadCore()
    {
        lifetime.Cancel();
        cloud.Dispose();
        guest.DisposeAsync().AsTask().GetAwaiter().GetResult();
        registration.Unregister(null);
        reopen.Dispose();
        tray.Visible = false;
        tray.Dispose();
        ui.Dispose();
        host.Dispose();
        base.ExitThreadCore();
    }
}
