using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading;

internal class Meters
{
	[StructLayout(LayoutKind.Sequential)]
	private class Memory
	{
		public uint size = 64u;

		public uint load;

		public ulong total;

		public ulong available;

		public ulong page;

		public ulong freePage;

		public ulong virt;

		public ulong freeVirt;

		public ulong extended;
	}

	internal volatile object Inventory;

	internal volatile object Current;

	internal volatile bool Running = true;
	internal volatile bool Paused;
	internal volatile Dictionary<string,object> PublicSample;
	private readonly Hardware hardware = new();

	private readonly List<object> history = new List<object>();

	private long idle0;

	private long kernel0;

	private long user0;

	private static string NvPath = Path.Combine(Environment.SystemDirectory, "nvidia-smi.exe");

	internal static Dictionary<string, object> Row(params object[] pairs)
	{
		Dictionary<string, object> dictionary = new Dictionary<string, object>();
		for (int i = 0; i < pairs.Length; i += 2)
		{
			dictionary[(string)pairs[i]] = pairs[i + 1];
		}
		return dictionary;
	}

	internal static List<Dictionary<string, object>> Read(string name, string fields, string scope = "root\\cimv2")
	{
		List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
		try
		{
			using ManagementObjectSearcher managementObjectSearcher = new ManagementObjectSearcher(scope, "SELECT " + fields + " FROM " + name);
			using ManagementObjectCollection managementObjectCollection = managementObjectSearcher.Get();
			foreach (ManagementObject item in managementObjectCollection)
			{
				using (item)
				{
					Dictionary<string, object> dictionary = Row();
					string[] array = fields.Split(',');
					foreach (string text in array)
					{
						dictionary[text] = ((item[text] is string) ? ((string)item[text]).Trim() : item[text]);
					}
					list.Add(dictionary);
				}
			}
		}
		catch (ManagementException)
		{
		}
		catch (UnauthorizedAccessException)
		{
		}
		return list;
	}

	[DllImport("kernel32.dll")]
	private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

	[DllImport("kernel32.dll")]
	private static extern bool GlobalMemoryStatusEx([In][Out] Memory memory);

	private static string[] Nvidia(string fields) => NvidiaRows(fields).FirstOrDefault();

	internal static string[][] NvidiaRows(string fields)
	{
		if (!File.Exists(NvPath))
		{
			return Array.Empty<string[]>();
		}
		try
		{
			ProcessStartInfo processStartInfo = new ProcessStartInfo(NvPath, "--query-gpu=" + fields + " --format=csv,noheader,nounits");
			processStartInfo.UseShellExecute = false;
			processStartInfo.CreateNoWindow = true;
			processStartInfo.RedirectStandardOutput = true;
			using Process process = Process.Start(processStartInfo);
			if (!process.WaitForExit(2000))
			{
				process.Kill();
				return Array.Empty<string[]>();
			}
			if (process.ExitCode != 0)
			{
				return Array.Empty<string[]>();
			}
			return process.StandardOutput.ReadToEnd().Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries).Select(line=>line.Split(',').Select(s=>s.Trim()).ToArray()).ToArray();
		}
		catch
		{
			return Array.Empty<string[]>();
		}
	}

	private static double? Number(string s)
	{
		if (!double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var result))
		{
			return null;
		}
		return result;
	}

	internal void Start()
	{
		Thread thread = new Thread(() =>
		{
			try
			{
				Inventory = Row("system", Read("Win32_ComputerSystem", "Manufacturer,Model"), "cpu", Read("Win32_Processor", "Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed,L2CacheSize,L3CacheSize"), "gpu", Read("Win32_VideoController", "Name,DriverVersion,CurrentHorizontalResolution,CurrentVerticalResolution,CurrentRefreshRate"), "ram", Read("Win32_PhysicalMemory", "DeviceLocator,Manufacturer,PartNumber,Capacity,Speed,ConfiguredClockSpeed"), "disk", Read("Win32_DiskDrive", "Model,Index,Size,FirmwareRevision"), "board", Read("Win32_BaseBoard", "Manufacturer,Product"), "bios", Read("Win32_BIOS", "Manufacturer,SMBIOSBIOSVersion"), "os", Read("Win32_OperatingSystem", "Caption,Version,BuildNumber,OSArchitecture"), "network", Read("Win32_NetworkAdapter WHERE NetEnabled=True", "Name,Speed"), "nvidia", Nvidia("name,memory.total,driver_version,power.limit"), "health", Read("MSFT_PhysicalDisk", "FriendlyName,HealthStatus,OperationalStatus,MediaType,DeviceId", "root\\Microsoft\\Windows\\Storage"), "reliability", Read("MSFT_StorageReliabilityCounter", "DeviceId,PowerOnHours,ReadErrorsUncorrected,Temperature", "root\\Microsoft\\Windows\\Storage"));
			}
			catch
			{
				Inventory = Row("error", "Windows inventory unavailable");
			}
		});
		thread.IsBackground = true;
		thread.Start();
		new Thread(() => { try { hardware.Collect(()=>Running,()=>Paused); } catch(Exception e) {LocalState.Log("counter-worker",e);} }) {IsBackground=true}.Start();
		Thread thread2 = new Thread(() =>
		{
			GetSystemTimes(out idle0, out kernel0, out user0);
			while (Running)
			{
				Thread.Sleep(1500);
				if (Paused || !Running) continue;
				try
				{
					Sample();
				}
				catch(Exception ex)
				{
					LocalState.Log("basic-sample",ex);
				}
			}
		});
		thread2.IsBackground = true;
		thread2.Start();
	}

	private void Sample()
	{
		double? num = null;
		if (GetSystemTimes(out var idle, out var kernel, out var user))
		{
			long num2 = kernel - kernel0 + user - user0;
			if (num2 > 0)
			{
				num = Math.Round(Math.Max(0.0, Math.Min(100.0, 100.0 * (double)(num2 - idle + idle0) / (double)num2)), 1);
			}
			idle0 = idle;
			kernel0 = kernel;
			user0 = user;
		}
		Memory memory = new Memory();
		bool flag = GlobalMemoryStatusEx(memory);
		double? num3 = (flag ? new double?(memory.total - memory.available) : ((double?)null));
		double? num4 = (flag ? new double?(memory.total) : ((double?)null));
		string[] array = Nvidia("utilization.gpu,temperature.gpu,memory.used,power.draw");
		if(array?.Length != 4) array=null;
		double? num5 = ((array == null) ? ((double?)null) : Number(array[0]));
		List<object> list = new List<object>();
		DriveInfo[] drives = DriveInfo.GetDrives();
		foreach (DriveInfo driveInfo in drives)
		{
			try
			{
				if (driveInfo.DriveType == DriveType.Fixed && driveInfo.IsReady)
				{
					list.Add(Row("letter", driveInfo.Name.Substring(0, 2), "size", driveInfo.TotalSize, "free", driveInfo.AvailableFreeSpace, "fs", driveInfo.DriveFormat));
				}
			}
			catch (IOException)
			{
			}
			catch (UnauthorizedAccessException)
			{
			}
		}
		long time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
		history.Add(new object[4]
		{
			time,
			num,
			num5,
			flag ? new double?(Math.Round((double)memory.load, 1)) : ((double?)null)
		});
		history.RemoveAll((object v) => (long)((object[])v)[0] < time - 120000);
		if(history.Count>100)history.RemoveAt(0);
		Current = Row("ts", time, "cpu", num, "gpu", num5, "used", num3, "total", num4, "load", flag ? new double?(memory.load) : ((double?)null), "temp", (array == null) ? ((double?)null) : Number(array[1]), "vused", (array == null) ? ((double?)null) : Number(array[2]), "watts", (array == null) ? ((double?)null) : Number(array[3]), "volumes", list, "history", history.ToArray());
		PublicSample=hardware.Sample((Dictionary<string,object>)Current);
	}
}
