using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

internal sealed class FolderView
{
	private sealed class DirectoryLocks : IDisposable
	{
		private readonly List<SafeFileHandle> held = new List<SafeFileHandle>();

		internal DirectoryLocks(string target)
		{
			try
			{
				Stack<DirectoryInfo> stack = new Stack<DirectoryInfo>();
				for (DirectoryInfo directoryInfo = new DirectoryInfo(target); directoryInfo != null; directoryInfo = directoryInfo.Parent)
				{
					stack.Push(directoryInfo);
				}
				foreach (DirectoryInfo item in stack)
				{
					SafeFileHandle safeFileHandle = CreateFile(item.FullName, 128u, 3u, IntPtr.Zero, 3u, 35651584u, IntPtr.Zero);
					held.Add(safeFileHandle);
					if (safeFileHandle.IsInvalid || (File.GetAttributes(item.FullName) & FileAttributes.ReparsePoint) != 0)
					{
						throw new IOException("This folder is no longer accessible.");
					}
				}
			}
			catch
			{
				Dispose();
				throw;
			}
		}

		public void Dispose()
		{
			foreach (SafeFileHandle item in held)
			{
				item.Dispose();
			}
		}
	}

	private const FileAttributes Skip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint;

	private readonly string root;

	internal readonly string Version = Guid.NewGuid().ToString("N");

	internal readonly string Name;

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
	private static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);

	internal FolderView(string path)
	{
		root = Path.GetFullPath(path);
		DriveInfo driveInfo = new DriveInfo(Path.GetPathRoot(root));
		if (driveInfo.DriveType != DriveType.Fixed && driveInfo.DriveType != DriveType.Removable)
		{
			throw new IOException("Choose a folder on a local disk.");
		}
		Name = new DirectoryInfo(root).Name;
		using (new DirectoryLocks(root))
		{
		}
	}

	internal object List(string relative, int page)
	{
		if (relative.Length > 2048 || page < 0 || page > 100000)
		{
			throw new IOException();
		}
		string text = root;
		if (relative.Length > 0)
		{
			string[] array = relative.Split('/');
			foreach (string text2 in array)
			{
				if (text2.Length == 0 || text2 == "." || text2 == ".." || text2.EndsWith(".") || text2.EndsWith(" ") || text2.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
				{
					throw new IOException();
				}
				text = Path.Combine(text, text2);
			}
		}
		using (new DirectoryLocks(text))
		{
			DirectoryInfo directoryInfo = new DirectoryInfo(text);
			DirectoryInfo directoryInfo2 = directoryInfo;
			while (!string.Equals(directoryInfo2.FullName, new DirectoryInfo(root).FullName, StringComparison.OrdinalIgnoreCase))
			{
				if (directoryInfo2 == null || (directoryInfo2.Attributes & (FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint)) != 0)
				{
					throw new IOException();
				}
				directoryInfo2 = directoryInfo2.Parent;
			}
			List<FileSystemInfo> list = (from f in directoryInfo.EnumerateFileSystemInfos()
				where (f.Attributes & (FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint)) == 0
				orderby !(f is DirectoryInfo)
				select f).ThenBy((FileSystemInfo f) => f.Name, StringComparer.OrdinalIgnoreCase).ToList();
			Dictionary<string, object>[] array2 = (from f in list.Skip(page * 80).Take(80)
				select Meters.Row("name", f.Name, "folder", f is DirectoryInfo, "size", (f is FileInfo) ? new long?(((FileInfo)f).Length) : ((long?)null), "modified", f.LastWriteTimeUtc.ToString("o"))).ToArray();
			return Meters.Row("entries", array2, "total", list.Count, "pages", (list.Count + 80 - 1) / 80, "page", page, "version", Version);
		}
	}
}
