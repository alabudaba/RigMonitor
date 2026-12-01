using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

internal static class LocalState
{
    internal static readonly string DirectoryPath = Environment.GetEnvironmentVariable(
        "FIELDMETER_PROFILE"
    )
        ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Fieldmeter"
        );

    private static string FileAt(string name) => Path.Combine(DirectoryPath, name);

    internal sealed record Device(string Origin, string Id, string Token);

    private static readonly object logLock = new();

    internal static void Log(string operation, Exception e)
    {
        lock (logLock)
            try
            {
                Directory.CreateDirectory(DirectoryPath);
                var path = FileAt("events.log");
                if (File.Exists(path) && new FileInfo(path).Length > 262144)
                    File.Move(path, path + ".1", true);
                File.AppendAllText(
                    path,
                    JsonSerializer.Serialize(
                        new
                        {
                            ts = DateTimeOffset.UtcNow,
                            operation,
                            error = e.GetType().Name,
                        }
                    ) + Environment.NewLine
                );
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
    }

    internal static string Origin(string input)
    {
        if (
            !Uri.TryCreate(input?.Trim(), UriKind.Absolute, out var uri)
            || uri.UserInfo != ""
            || uri.Query != ""
            || uri.Fragment != ""
            || uri.AbsolutePath != "/"
            || !(uri.Scheme == "https" || (uri.Scheme == "http" && uri.Host == "127.0.0.1"))
        )
            throw new ArgumentException(
                "Enter the HTTPS website origin, or http://127.0.0.1 with a development port."
            );
        return uri.GetLeftPart(UriPartial.Authority);
    }

    internal static bool OpenOnLaunch
    {
        get => File.Exists(FileAt("open-dashboard"));
        set => Flag("open-dashboard", value);
    }

    internal static bool Paused
    {
        get => File.Exists(FileAt("paused"));
        set => Flag("paused", value);
    }

    private static void Flag(string name, bool enabled)
    {
        if (enabled) Write(name, Array.Empty<byte>());
        else if (File.Exists(FileAt(name))) File.Delete(FileAt(name));
    }

    internal static bool LocalOnly
    {
        get => File.Exists(FileAt("local-only"));
        set
        {
            if (value)
                Write("local-only", Array.Empty<byte>());
            else if (File.Exists(FileAt("local-only")))
                File.Delete(FileAt("local-only"));
        }
    }

    internal static string ReadOrigin()
    {
        var fallback = Assembly
            .GetExecutingAssembly()
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(a => a.Key == "WebsiteOrigin")
            ?.Value;
        var configured = Environment.GetEnvironmentVariable("FIELDMETER_ORIGIN")
            ?? (
                File.Exists(FileAt("website.txt"))
                    ? File.ReadAllText(FileAt("website.txt"))
                    : fallback
            );
        return Origin(string.IsNullOrWhiteSpace(configured) ? fallback : configured);
    }

    private static void Write(string name, byte[] bytes)
    {
        Directory.CreateDirectory(DirectoryPath);
        string path = FileAt(name),
            temp = path + ".new";
        File.WriteAllBytes(temp, bytes);
        File.Move(temp, path, true);
    }

    internal static void SaveOrigin(string origin) =>
        Write("website.txt", Encoding.UTF8.GetBytes(Origin(origin)));

    internal static Device Load()
    {
        if (!File.Exists(FileAt("device.dpapi")))
            return null;
        return JsonSerializer.Deserialize<Device>(
            ProtectedData.Unprotect(
                File.ReadAllBytes(FileAt("device.dpapi")),
                null,
                DataProtectionScope.CurrentUser
            )
        );
    }

    internal static void Save(Device device) =>
        Write(
            "device.dpapi",
            ProtectedData.Protect(
                JsonSerializer.SerializeToUtf8Bytes(device),
                null,
                DataProtectionScope.CurrentUser
            )
        );

    internal static void Clear() => File.Delete(FileAt("device.dpapi"));
}
