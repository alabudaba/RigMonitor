using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
internal static class Legal
{
    internal static void Show()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var names = assembly.GetManifestResourceNames().Where(n => n.StartsWith("Licenses.", StringComparison.Ordinal))
            .OrderBy(n => n.Contains("THIRD-PARTY-NOTICES") ? "" : n).ToArray();
        using var form = new Form { Text = "RigMonitor · Third-party licenses and source", Width = 850, Height = 650,
            StartPosition = FormStartPosition.CenterScreen };
        var selection = new ComboBox { Dock = DockStyle.Top, DropDownStyle = ComboBoxStyle.DropDownList, AccessibleName = "License document" };
        var content = new TextBox { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true,
            MaxLength = int.MaxValue, ScrollBars = ScrollBars.Both, WordWrap = false, AccessibleName = "License text and source information" };
        selection.Items.AddRange(names.Select(n => (object)n.Substring("Licenses.".Length)).ToArray());
        selection.SelectedIndexChanged += (_, _) => {
            using var reader = new StreamReader(assembly.GetManifestResourceStream(names[selection.SelectedIndex]));
            content.Text = reader.ReadToEnd().Replace("\r\n", "\n").Replace("\n", Environment.NewLine);
        };
        form.Controls.Add(content); form.Controls.Add(selection);
        if (names.Length > 0) selection.SelectedIndex = 0;
        form.ShowDialog();
    }
}
