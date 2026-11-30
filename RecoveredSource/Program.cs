using System;
using System.Threading;
using System.Windows.Forms;

internal static class Program
{
	[STAThread]
	private static void Main(string[] args)
	{
		bool createdNew;
		using (new Mutex(initiallyOwned: true, "Local\\Fieldmeter.Desktop.v1", out createdNew))
		{
			if (!createdNew)
			{
				try
				{
					using EventWaitHandle eventWaitHandle = EventWaitHandle.OpenExisting("Local\\Fieldmeter.Show.v1");
					eventWaitHandle.Set();
					return;
				}
				catch (WaitHandleCannotBeOpenedException)
				{
					return;
				}
			}
			Application.EnableVisualStyles();
			Application.SetCompatibleTextRenderingDefault(defaultValue: false);
			try
			{
				Application.Run(new Desk(Array.IndexOf(args, "/background") >= 0,Array.IndexOf(args,"/link")>=0,Array.IndexOf(args,"/guest")>=0));
			}
			catch (Exception ex2)
			{
				MessageBox.Show(ex2.Message, "Fieldmeter could not start");
			}
		}
	}
}
