using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using Row = System.Collections.Generic.Dictionary<string, object>;

// Resolve Windows GPU performance-counter LUIDs to their DXGI adapter descriptions.
internal static class GraphicsAdapters
{
    [DllImport("dxgi.dll")]
    private static extern int CreateDXGIFactory1(ref Guid iid, out IntPtr factory);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Description
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string Name;
        public uint Vendor,
            Device,
            Subsystem,
            Revision;
        public UIntPtr Dedicated,
            System,
            Shared;
        public uint Low,
            High,
            Flags;
    }

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int EnumAdapter(IntPtr factory, uint index, out IntPtr adapter);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetDescription(IntPtr adapter, out Description description);

    private static T Method<T>(IntPtr instance, int slot)
        where T : Delegate =>
        Marshal.GetDelegateForFunctionPointer<T>(
            Marshal.ReadIntPtr(Marshal.ReadIntPtr(instance), slot * IntPtr.Size)
        );

    internal static Dictionary<string, string> Read()
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var guid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
        if (CreateDXGIFactory1(ref guid, out var factory) < 0)
            return result;
        try
        {
            var next = Method<EnumAdapter>(factory, 12);
            for (uint i = 0; i < 32 && next(factory, i, out var adapter) == 0; i++)
            {
                try
                {
                    if (
                        Method<GetDescription>(adapter, 10)(adapter, out var desc) == 0
                        && (desc.Flags & 2) == 0
                    )
                        result[$"luid_0x{desc.High:x8}_0x{desc.Low:x8}"] = desc.Name.Trim();
                }
                finally
                {
                    Marshal.Release(adapter);
                }
            }
        }
        finally
        {
            Marshal.Release(factory);
        }
        return result;
    }
}

internal sealed class Hardware
{
    private volatile Row details = new();
    private long refreshed;
    private volatile string[] primaryNvidia;
    internal string[] NvidiaReading => Environment.TickCount64 - Interlocked.Read(ref refreshed) < 20000
        ? primaryNvidia : null;

    internal static string Text(object value) =>
        value == null
            ? null
            : new string(
                value.ToString().Trim().Where(c => !char.IsControl(c)).Take(160).ToArray()
            );

    internal static double? Numeric(object value) =>
        double.TryParse(
            Convert.ToString(value, CultureInfo.InvariantCulture),
            NumberStyles.Float,
            CultureInfo.InvariantCulture,
            out var n
        )
        && double.IsFinite(n)
        && n >= 0
            ? n
            : null;

    private static double? Value(Row row, string key) =>
        row != null && row.TryGetValue(key, out var n) ? Numeric(n) : null;

    internal void Collect(Func<bool> running, Func<bool> paused)
    {
        using var native = new NativeGpuSensors();
        var adapters = GraphicsAdapters.Read();
        long nextStorage = 0, nextSensorProbe = 0;
        var disks = new List<Row>();
        var reliability = new List<Row>();
        while (running())
        {
            if (!paused())
                try
                {
                    var cpu = Meters.Read(
                        "Win32_PerfFormattedData_Counters_ProcessorInformation",
                        "Name,PercentProcessorTime,ProcessorFrequency"
                    );
                    var disk = Meters
                        .Read(
                            "Win32_PerfFormattedData_PerfDisk_PhysicalDisk WHERE Name='_Total'",
                            "DiskReadBytesPersec,DiskWriteBytesPersec"
                        )
                        .FirstOrDefault();
                    var net = Meters.Read(
                        "Win32_PerfFormattedData_Tcpip_NetworkInterface",
                        "BytesReceivedPersec,BytesSentPersec"
                    );
                    var engines = Meters.Read(
                        "Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine",
                        "Name,UtilizationPercentage"
                    );
                    var memory = Meters.Read(
                        "Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory",
                        "Name,DedicatedUsage"
                    );
                    var sensors = Environment.TickCount64 < nextSensorProbe ? new List<Row>() : Meters.Read(
                        "Sensor",
                        "Identifier,Parent,SensorType,Name,Value",
                        @"root\LibreHardwareMonitor"
                    );
                    if (sensors.Count == 0 && Environment.TickCount64 >= nextSensorProbe)
                        nextSensorProbe = Environment.TickCount64 + 60000;
                    var gpuSensors = sensors.Count == 0 ? new List<Row>() : Meters
                        .Read(
                            "Hardware",
                            "Identifier,HardwareType,Name",
                            @"root\LibreHardwareMonitor"
                        )
                        .Where(r =>
                            Convert
                                .ToString(r["HardwareType"])
                                .StartsWith("Gpu", StringComparison.OrdinalIgnoreCase)
                        )
                        .ToList();
                    var integrated = native.Read();
                    var gpus = new List<Row>();
                    var integratedFans = new List<double?>();
                    var nv = Meters
                        .NvidiaRows(
                            "name,utilization.gpu,temperature.gpu,clocks.gr,power.draw,memory.used,memory.total"
                        )
                        .Where(a => a.Length == 7)
                        .ToList();
                    primaryNvidia = nv.FirstOrDefault();
                    foreach (var adapter in adapters)
                    {
                        var groups = engines
                            .Where(r =>
                                Convert
                                    .ToString(r["Name"])
                                    .Contains(adapter.Key, StringComparison.OrdinalIgnoreCase)
                            )
                            .GroupBy(r => Convert.ToString(r["Name"]).Split("phys_").Last());
                        double? busy = groups
                            .Where(g => g.Any(r => Value(r, "UtilizationPercentage").HasValue))
                            .Select(g =>
                                (double?)
                                    Math.Min(
                                        100,
                                        g.Sum(r => Value(r, "UtilizationPercentage") ?? 0)
                                    )
                            )
                            .Max();
                        var mem = memory.FirstOrDefault(r =>
                            Convert
                                .ToString(r["Name"])
                                .Contains(adapter.Key, StringComparison.OrdinalIgnoreCase)
                        );
                        var index = nv.FindIndex(a =>
                            string.Equals(a[0], adapter.Value, StringComparison.OrdinalIgnoreCase)
                        );
                        string[] n = index < 0 ? null : nv[index];
                        if (index >= 0)
                            nv.RemoveAt(index);
                        var gpu = Gpu(
                            adapter.Value,
                            n,
                            busy,
                            Value(mem, "DedicatedUsage") / 1048576
                        );
                        var matches = gpuSensors
                            .Where(r =>
                                string.Equals(
                                    Text(r["Name"]),
                                    adapter.Value,
                                    StringComparison.OrdinalIgnoreCase
                                )
                            )
                            .ToList();
                        if (
                            matches.Count == 1
                            && adapters.Values.Count(v => v == adapter.Value) == 1
                        )
                        {
                            var chip = matches[0];
                            var values = sensors
                                .Where(r => Equals(r["Parent"], chip["Identifier"]))
                                .ToList();
                            double? Sensor(string type, params string[] names) =>
                                Value(
                                    values.FirstOrDefault(r =>
                                        Equals(r["SensorType"], type)
                                        && names.Contains(
                                            Text(r["Name"]),
                                            StringComparer.OrdinalIgnoreCase
                                        )
                                    ),
                                    "Value"
                                );
                            gpu["tempC"] ??= Sensor("Temperature", "GPU Core", "GPU Temperature");
                            gpu["load"] ??= Sensor("Load", "GPU Core", "D3D 3D");
                            gpu["clockMHz"] ??= Sensor("Clock", "GPU Core");
                            gpu["powerW"] ??= Sensor(
                                "Power",
                                "GPU Package",
                                "GPU Board Power",
                                "GPU Power"
                            );
                            gpu["vramMiB"] ??= Sensor("SmallData", "GPU Memory Used");
                            gpu["vramTotalMiB"] ??= Sensor("SmallData", "GPU Memory Total");
                        }
                        var candidates = integrated.Where(r => string.Equals(r.Name, adapter.Value, StringComparison.OrdinalIgnoreCase)).ToArray();
                        if (candidates.Length == 1 && adapters.Values.Count(v => string.Equals(v, adapter.Value, StringComparison.OrdinalIgnoreCase)) == 1)
                        {
                            var reading = candidates[0];
                            foreach (var field in reading.Values)
                                if (field.Value.HasValue && (!gpu.TryGetValue(field.Key, out var existing) || existing == null)) gpu[field.Key] = field.Value.Value;
                            if (reading.FanSensors.Length > 0) gpu["fanSensors"] = reading.FanSensors;
                            integratedFans.AddRange(reading.Fans);
                        }
                        gpus.Add(gpu);
                    }
                    foreach (var n in nv)
                        gpus.Add(Gpu(n[0], n, null, null));
                    if (Environment.TickCount64 >= nextStorage)
                    {
                        nextStorage = Environment.TickCount64 + 30000;
                        disks = Meters.Read(
                            "MSFT_PhysicalDisk",
                            "DeviceId,HealthStatus",
                            @"root\Microsoft\Windows\Storage"
                        );
                        reliability = Meters.Read(
                            "MSFT_StorageReliabilityCounter",
                            "DeviceId,Temperature",
                            @"root\Microsoft\Windows\Storage"
                        );
                    }
                    double? Package(string type) =>
                        Value(
                            sensors.FirstOrDefault(r =>
                                Convert
                                    .ToString(r["Identifier"])
                                    .Contains("cpu", StringComparison.OrdinalIgnoreCase)
                                && Equals(r["SensorType"], type)
                                && Convert
                                    .ToString(r["Name"])
                                    .Contains("Package", StringComparison.OrdinalIgnoreCase)
                            ),
                            "Value"
                        );
                    details = Meters.Row(
                        "cores",
                        cpu.Where(r => !Convert.ToString(r["Name"]).Contains("_Total"))
                            .OrderBy(r => Index(r, 0))
                            .ThenBy(r => Index(r, 1))
                            .Select(r => Value(r, "PercentProcessorTime"))
                            .Take(1024)
                            .ToArray(),
                        "cpuMHz",
                        Value(
                            cpu.FirstOrDefault(r => Equals(r["Name"], "_Total")),
                            "ProcessorFrequency"
                        ),
                        "cpuC",
                        Package("Temperature"),
                        "cpuW",
                        Package("Power"),
                        "readBps",
                        Value(disk, "DiskReadBytesPersec"),
                        "writeBps",
                        Value(disk, "DiskWriteBytesPersec"),
                        "rxBps",
                        net.Any(r => Value(r, "BytesReceivedPersec").HasValue) ? net.Sum(r => Value(r, "BytesReceivedPersec")) : null,
                        "txBps",
                        net.Any(r => Value(r, "BytesSentPersec").HasValue) ? net.Sum(r => Value(r, "BytesSentPersec")) : null,
                        "gpus",
                        gpus,
                        "fansRpm",
                        sensors.Any(r => Equals(r["SensorType"], "Fan") && Value(r, "Value").HasValue)
                            ? sensors.Where(r => Equals(r["SensorType"], "Fan")).Select(r => Value(r, "Value")).Take(64).ToArray()
                            : integratedFans.Take(64).ToArray(),
                        "drives",
                        disks
                            .Take(64)
                            .Select(d =>
                                Meters.Row(
                                    "index",
                                    Value(d, "DeviceId"),
                                    "health",
                                    Value(d, "HealthStatus") switch
                                    {
                                        0 => "Healthy",
                                        1 => "Warning",
                                        2 => "Unhealthy",
                                        _ => "Unknown",
                                    },
                                    "tempC",
                                    Value(
                                        reliability.FirstOrDefault(r =>
                                            Equals(r["DeviceId"], d["DeviceId"])
                                        ),
                                        "Temperature"
                                    )
                                        is > 0
                                            and var t
                                        ? t
                                        : null
                                )
                            )
                            .ToArray()
                    );
                    Interlocked.Exchange(ref refreshed, Environment.TickCount64);
                }
                catch (Exception e)
                {
                    LocalState.Log("hardware", e);
                }
            if (paused()) native.Suspend();
            Thread.Sleep(3000);
        }
    }

    private static int Index(Row row, int component)
    {
        var parts = Convert.ToString(row["Name"]).Split(',');
        return parts.Length > component && int.TryParse(parts[component], out var n) ? n : 0;
    }

    private static Row Gpu(string name, string[] n, double? busy, double? mem) =>
        Meters.Row(
            "name",
            Text(name),
            "load",
            Numeric(n?[1]) ?? busy,
            "tempC",
            Numeric(n?[2]),
            "clockMHz",
            Numeric(n?[3]),
            "powerW",
            Numeric(n?[4]),
            "vramMiB",
            Numeric(n?[5]) ?? mem,
            "vramTotalMiB",
            Numeric(n?[6])
        );

    internal Row Sample(Row live)
    {
        var result = Meters.Row(
            "version",
            1,
            "type",
            "sample",
            "ts",
            live["ts"],
            "cpu",
            live["cpu"],
            "load",
            live["load"],
            "used",
            live["used"],
            "total",
            live["total"],
            "uptimeS",
            Environment.TickCount64 / 1000,
            "volumes",
            ((List<object>)live["volumes"])
                .Cast<Row>()
                .Select(v =>
                    Meters.Row("letter", v["letter"], "size", v["size"], "free", v["free"])
                )
                .ToArray()
        );
        foreach (
            var key in new[] { "cpuMHz", "cpuC", "cpuW", "readBps", "writeBps", "rxBps", "txBps" }
        )
            result[key] = null;
        foreach (var key in new[] { "cores", "gpus", "fansRpm", "drives" })
            result[key] = Array.Empty<object>();
        if (Environment.TickCount64 - Interlocked.Read(ref refreshed) < 20000)
            foreach (var pair in details)
                result[pair.Key] = pair.Value;
        return result;
    }

    private static readonly Lazy<string> DetectedFormFactor = new(DetectFormFactor);
    private static string DetectFormFactor()
    {
        try
        {
            var found = new HashSet<string>();
            foreach (var row in Meters.Read("Win32_SystemEnclosure", "ChassisTypes"))
            {
                if (!row.TryGetValue("ChassisTypes", out var raw) || raw is not Array types) continue;
                foreach (var item in types)
                {
                    string kind = Convert.ToInt32(item) switch
                    {
                        3 or 4 or 5 or 6 or 7 or 15 or 16 or 24 or 35 => "desktop",
                        8 or 9 or 10 or 14 or 31 or 32 => "laptop",
                        13 => "all-in-one",
                        11 or 23 or 28 or 29 or 30 => "unknown",
                        _ => null
                    };
                    if (kind != null) found.Add(kind);
                }
            }
            if (found.Count == 1) return found.First();
            if (found.Count > 1) return "unknown";
        }
        catch (Exception e) { LocalState.Log("form-factor", e); }
        try
        {
            var row = Meters.Read("Win32_ComputerSystem", "PCSystemType").FirstOrDefault();
            return Value(row, "PCSystemType") switch
            {
                1 => "desktop",
                2 => "laptop",
                _ => "unknown"
            };
        }
        catch (Exception e) { LocalState.Log("form-factor", e); return "unknown"; }
    }

    internal static object Inventory(object original)
    {
        if (original is not Row inv)
            return null;
        IEnumerable<Row> Rows(string key) =>
            inv.TryGetValue(key, out var value) && value is List<Row> rows
                ? rows
                : Enumerable.Empty<Row>();
        string[] Names(string key, string field, int limit) =>
            Rows(key)
                .Select(r => Text(r[field]))
                .Where(s => !string.IsNullOrEmpty(s))
                .Take(limit)
                .ToArray();
        return new
        {
            formFactor = DetectedFormFactor.Value,
            cpu = Names("cpu", "Name", 16),
            graphics = Names("gpu", "Name", 32),
            board = Names("board", "Product", 1).FirstOrDefault(),
            bios = Names("bios", "SMBIOSBIOSVersion", 1).FirstOrDefault(),
            os = Names("os", "Caption", 1).FirstOrDefault(),
            memorySpeedMTs = Rows("ram")
                .Select(r => Value(r, "ConfiguredClockSpeed") is > 0 and var mhz ? (double?)mhz : null)
                .Take(64)
                .ToArray(),
            disks = Names("disk", "Model", 64),
        };
    }
}
