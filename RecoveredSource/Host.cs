using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading;
using System.Text.Json;

internal sealed class Host : IDisposable
{
	internal readonly Meters Meters = new Meters();

	internal readonly string Owner = Token();

	private readonly TcpListener local = new TcpListener(IPAddress.Loopback, 0);

	private TcpListener lan;

	private X509Certificate2 cert;

	private readonly object gate = new object();

	private readonly SemaphoreSlim connections = new SemaphoreSlim(20);

	private string phoneUrl;

	private string code;

	private string viewer;

	private string fingerprint;

	private string pendingAction;

	private DateTime expires;

	private DateTime due;

	private int attempts;

	private bool power;

	private Timer timer;

	private readonly string page;

	private FolderView folder;

	internal Action PickFolder;

	internal string Url => "http://127.0.0.1:" + ((IPEndPoint)local.LocalEndpoint).Port;

	private static string Token()
	{
		byte[] array = new byte[32];
		using (RandomNumberGenerator randomNumberGenerator = RandomNumberGenerator.Create())
		{
			randomNumberGenerator.GetBytes(array);
		}
		return Convert.ToBase64String(array).TrimEnd('=').Replace('+', '-')
			.Replace('/', '_');
	}

	internal void SelectFolder(string path)
	{
		FolderView folderView = new FolderView(path);
		lock (gate)
		{
			folder = folderView;
		}
	}

	internal Host()
	{
		using (StreamReader streamReader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("dashboard")))
		{
			page = streamReader.ReadToEnd();
		}
		Meters.Paused = LocalState.Paused;
		Meters.Start();
		Listen(local, tls: false);
	}

	private void Listen(TcpListener server, bool tls)
	{
		server.Start(16);
		Thread thread = new Thread(() =>
		{
			try
			{
				while (true)
				{
					TcpClient c = server.AcceptTcpClient();
					if (!connections.Wait(0))
					{
						c.Close();
					}
					else
					{
						ThreadPool.QueueUserWorkItem((object param0) =>
						{
							try
							{
								Serve(c, tls);
							}
							catch
							{
							}
							finally
							{
								c.Close();
								connections.Release();
							}
						});
					}
				}
			}
			catch (SocketException)
			{
			}
			catch (ObjectDisposedException)
			{
			}
		});
		thread.IsBackground = true;
		thread.Start();
	}

	private static bool Private(IPAddress ip)
	{
		byte[] addressBytes = ip.GetAddressBytes();
		if (addressBytes.Length == 4)
		{
			if (addressBytes[0] != 10 && (addressBytes[0] != 172 || addressBytes[1] < 16 || addressBytes[1] > 31))
			{
				if (addressBytes[0] == 192)
				{
					return addressBytes[1] == 168;
				}
				return false;
			}
			return true;
		}
		return false;
	}

	private void Share()
	{
		if (lan != null)
		{
			NewCode();
			return;
		}
		IOrderedEnumerable<NetworkInterface> source = from n in NetworkInterface.GetAllNetworkInterfaces()
			where n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback
			orderby n.GetIPProperties().GatewayAddresses.Count > 0 descending
			select n;
		IPAddress iPAddress = (from a in source.SelectMany((NetworkInterface n) => n.GetIPProperties().UnicastAddresses)
			select a.Address).FirstOrDefault(Private);
		if (iPAddress == null)
		{
			throw new InvalidOperationException("Connect this PC to a private IPv4 home network first.");
		}
		using (RSA rSA = RSA.Create())
		{
			rSA.KeySize = 2048;
			CertificateRequest certificateRequest = new CertificateRequest("CN=Fieldmeter local dashboard", rSA, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
			SubjectAlternativeNameBuilder subjectAlternativeNameBuilder = new SubjectAlternativeNameBuilder();
			subjectAlternativeNameBuilder.AddIpAddress(iPAddress);
			certificateRequest.CertificateExtensions.Add(subjectAlternativeNameBuilder.Build());
			using X509Certificate2 x509Certificate = certificateRequest.CreateSelfSigned(DateTimeOffset.Now.AddMinutes(-5.0), DateTimeOffset.Now.AddDays(7.0));
			cert = X509CertificateLoader.LoadPkcs12(x509Certificate.Export(X509ContentType.Pfx), null);
		}
		using (SHA256 sHA = SHA256.Create())
		{
			fingerprint = BitConverter.ToString(sHA.ComputeHash(cert.RawData)).Replace("-", ":");
		}
		TcpListener tcpListener = new TcpListener(iPAddress, 0);
		Listen(tcpListener, tls: true);
		lan = tcpListener;
		phoneUrl = string.Concat("https://", iPAddress, ":", ((IPEndPoint)tcpListener.LocalEndpoint).Port);
		NewCode();
	}

	private void NewCode()
	{
		byte[] array = new byte[4];
		using (RandomNumberGenerator randomNumberGenerator = RandomNumberGenerator.Create())
		{
			randomNumberGenerator.GetBytes(array);
		}
		code = (BitConverter.ToUInt32(array, 0) % 100000000).ToString("D8");
		attempts = 0;
		expires = DateTime.UtcNow.AddMinutes(5.0);
	}

	private void Cancel()
	{
		if (timer != null)
		{
			timer.Dispose();
			timer = null;
		}
		pendingAction = null;
	}

	private void CloseShare()
	{
		Cancel();
		folder = null;
		power = false;
		viewer = null;
		code = null;
		phoneUrl = null;
		if (lan != null)
		{
			lan.Stop();
			lan = null;
		}
		if (cert != null)
		{
			cert.Dispose();
			cert = null;
		}
	}

	private void Schedule(string action)
	{
		if (pendingAction != null)
		{
			throw new InvalidOperationException("A power action is already pending.");
		}
		due = DateTime.UtcNow.AddSeconds(30.0);
		pendingAction = action;
		timer = new Timer((object param0) =>
		{
			lock (gate)
			{
				if (pendingAction != action || !power)
				{
					return;
				}
				Cancel();
				ProcessStartInfo startInfo = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "shutdown.exe"), (action == "restart") ? "/r /t 0" : "/s /t 0")
				{
					UseShellExecute = false,
					CreateNoWindow = true
				};
				try
				{
					using (Process.Start(startInfo))
					{
					}
				}
				catch
				{
				}
			}
		}, null, 30000, -1);
	}

	private void Serve(TcpClient client, bool tls)
	{
		client.ReceiveTimeout = 4000;
		client.SendTimeout = 4000;
		Stream stream = client.GetStream();
		if (tls)
		{
			if (!Private(((IPEndPoint)client.Client.RemoteEndPoint).Address))
			{
				return;
			}
			X509Certificate2 x509Certificate;
			lock (gate)
			{
				x509Certificate = cert;
			}
			if (x509Certificate == null)
			{
				return;
			}
			SslStream sslStream = new SslStream(stream, leaveInnerStreamOpen: false);
			sslStream.AuthenticateAsServer(x509Certificate, clientCertificateRequired: false, SslProtocols.Tls12, checkCertificateRevocation: false);
			stream = sslStream;
		}
		using (stream)
		{
			List<byte> list = new List<byte>();
			int num;
			while (list.Count < 8192 && (num = stream.ReadByte()) >= 0)
			{
				list.Add((byte)num);
				int count = list.Count;
				if (count >= 4 && list[count - 4] == 13 && list[count - 3] == 10 && list[count - 2] == 13 && list[count - 1] == 10)
				{
					break;
				}
			}
			if (list.Count >= 8192)
			{
				return;
			}
			string[] array = Encoding.ASCII.GetString(list.ToArray()).Split(new string[1] { "\r\n" }, StringSplitOptions.None);
			string[] array2 = array[0].Split(' ');
			if (array2.Length != 3)
			{
				return;
			}
			Dictionary<string, string> dictionary = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
			foreach (string item in array.Skip(1))
			{
				int num2 = item.IndexOf(':');
				if (num2 > 0)
				{
					dictionary[item.Substring(0, num2)] = item.Substring(num2 + 1).Trim();
				}
			}
			IPEndPoint iPEndPoint = (IPEndPoint)client.Client.LocalEndPoint;
			if (!dictionary.TryGetValue("Host", out var value) || value != iPEndPoint.ToString() || (dictionary.TryGetValue("Origin", out var value2) && value2 != (tls ? "https://" : "http://") + value))
			{
				return;
			}
			if (array2[0] == "GET" && array2[1] == "/")
			{
				Send(stream, 200, page, "text/html; charset=utf-8");
				return;
			}
			if (array2[0] != "POST")
			{
				Send(stream, 404, "{}");
				return;
			}
			dictionary.TryGetValue("Authorization", out var value3);
			int num3 = 200;
			object obj = null;
			FolderView folderView = null;
			lock (gate)
			{
				bool flag = !tls && value3 == "Bearer " + Owner;
				bool flag2 = tls && viewer != null && value3 == "Bearer " + viewer;
				try
				{
					if (array2[1] == "/pair" && tls && lan != null)
					{
						dictionary.TryGetValue("X-Pair-Code", out var value4);
						if (code != null && expires > DateTime.UtcNow && ++attempts <= 5 && code == value4)
						{
							viewer = Token();
							code = null;
							obj = Meters.Row("token", viewer);
						}
						else
						{
							num3 = 403;
						}
					}
					else if (!flag && !flag2)
					{
						num3 = 403;
					}
					else
					{
						switch (array2[1])
						{
						case "/stats":
							obj = Meters.Row("live", Meters.Current, "inventory", Meters.Inventory, "owner", flag, "power", power, "pending", pendingAction, "due", (pendingAction == null) ? 0 : new DateTimeOffset(due).ToUnixTimeMilliseconds(), "url", flag ? phoneUrl : null, "pin", (flag && DateTime.UtcNow < expires && attempts < 5) ? code : null, "fingerprint", flag ? fingerprint : null, "folderName", (folder == null) ? null : folder.Name, "folderVersion", (folder == null) ? null : folder.Version);
							break;
						case "/choose-folder":
							if (!flag || PickFolder == null)
							{
								num3 = 403;
							}
							else
							{
								PickFolder();
							}
							break;
						case "/clear-folder":
							if (!flag)
							{
								num3 = 403;
							}
							else
							{
								folder = null;
							}
							break;
						case "/folders":
						{
							if (folder == null || !dictionary.TryGetValue("X-Folder-Version", out var value5) || value5 != folder.Version)
							{
								num3 = 409;
							}
							else
							{
								folderView = folder;
							}
							break;
						}
						case "/share":
							if (!flag)
							{
								num3 = 403;
							}
							else
							{
								Share();
							}
							break;
						case "/unshare":
							if (!flag)
							{
								num3 = 403;
							}
							else
							{
								CloseShare();
							}
							break;
						case "/power-on":
						case "/power-off":
							if (!flag || lan == null)
							{
								num3 = 403;
								break;
							}
							power = array2[1] == "/power-on";
							if (!power)
							{
								Cancel();
							}
							break;
						case "/restart":
						case "/shutdown":
							if (!power)
							{
								num3 = 403;
							}
							else
							{
								Schedule(array2[1].Substring(1));
							}
							break;
						case "/cancel":
							Cancel();
							break;
						default:
							num3 = 404;
							break;
						}
					}
				}
				catch (Exception ex)
				{
					num3 = 409;
					obj = Meters.Row("error", ex.Message);
				}
			}
			if (folderView != null)
			{
				try
				{
					string relative = (dictionary.TryGetValue("X-Folder-Path", out var value6) ? Encoding.UTF8.GetString(Convert.FromBase64String(value6)) : "");
					int num4 = (dictionary.TryGetValue("X-Folder-Page", out var value7) ? int.Parse(value7) : 0);
					obj = folderView.List(relative, num4);
					lock (gate)
					{
						if (folder != folderView || (tls && (viewer == null || value3 != "Bearer " + viewer)))
						{
							num3 = 403;
							obj = null;
						}
					}
				}
				catch (Exception)
				{
					num3 = 409;
					obj = Meters.Row("error", "Folder unavailable. Go back or select it again on the PC.");
				}
			}
			Send(stream, num3, JsonSerializer.Serialize(obj ?? Meters.Row("ok", num3 == 200)));
		}
	}

	private static void Send(Stream s, int code, string text, string mime = "application/json")
	{
		byte[] bytes = Encoding.UTF8.GetBytes(text);
		byte[] bytes2 = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " " + ((code == 200) ? "OK" : "Request rejected") + "\r\nContent-Type: " + mime + "\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Length: " + bytes.Length + "\r\nConnection: close\r\n\r\n");
		s.Write(bytes2, 0, bytes2.Length);
		s.Write(bytes, 0, bytes.Length);
	}

	public void Dispose()
	{
		lock (gate)
		{
			CloseShare();
			Meters.Running = false;
			local.Stop();
		}
	}
}
