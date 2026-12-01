using System.Reflection;
using System.Windows.Forms;

internal static class LicenseChecks
{
    internal static void Run()
    {
        Exception failure = null;
        var thread = new Thread(() => {
            using var timer = new System.Windows.Forms.Timer { Interval = 300 };
            timer.Tick += (_, _) => {
                timer.Stop();
                var form = Application.OpenForms.Cast<Form>().Single();
                try {
                    var select = form.Controls.OfType<ComboBox>().Single();
                    var text = form.Controls.OfType<TextBox>().Single();
                    var assembly = typeof(Legal).Assembly;
                    var resources = assembly.GetManifestResourceNames().Where(n => n.StartsWith("Licenses.")).ToArray();
                    if (!text.ReadOnly || select.Items.Count != resources.Length || resources.Length < 18)
                        throw new Exception("Incomplete license viewer");
                    for (int i=0; i<select.Items.Count; i++) {
                        select.SelectedIndex=i;
                        using var reader = new StreamReader(assembly.GetManifestResourceStream("Licenses."+select.Items[i])!);
                        string expected = reader.ReadToEnd().Replace("\r\n","\n");
                        if (text.Text.Replace("\r\n","\n") != expected) throw new Exception("Truncated license: "+select.Items[i]);
                    }
                } catch(Exception e) {failure=e;}
                finally {form.Close();}
            };
            timer.Start(); Legal.Show();
        });
        thread.SetApartmentState(ApartmentState.STA); thread.Start();
        if (!thread.Join(TimeSpan.FromSeconds(20))) throw new Exception("License viewer timed out");
        if (failure != null) throw failure;
        Console.WriteLine("Offline license viewer displayed every embedded document in full, including long notices.");
    }
}
