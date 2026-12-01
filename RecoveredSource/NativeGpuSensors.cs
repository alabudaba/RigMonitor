using System;
using System.Collections.Generic;
using System.Linq;
using LibreHardwareMonitor.Hardware;

// Optional, read-only GPU sensor provider. Owned by the detailed collection worker.
internal sealed class NativeGpuSensors : IDisposable
{
    internal sealed record Reading(string Name, Dictionary<string, double?> Values, double?[] Fans, Dictionary<string, object>[] FanSensors);
    private Computer computer;
    private long retryAfter;

    internal List<Reading> Read()
    {
        var result = new List<Reading>();
        if (Environment.TickCount64 < retryAfter) return result;
        try
        {
            if (computer == null)
            {
                computer = new Computer { IsGpuEnabled = true };
                computer.Open();
            }
            foreach (var gpu in computer.Hardware)
            {
                if (!gpu.HardwareType.ToString().StartsWith("Gpu", StringComparison.OrdinalIgnoreCase)) continue;
                gpu.Update();
                double? ReadValue(SensorType type, double min, double max, params string[] names)
                {
                    foreach (var name in names)
                        foreach (var s in gpu.Sensors)
                            if (s.SensorType == type && string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)
                                && s.Value is float v && float.IsFinite(v) && v >= min && v <= max) return v;
                    return null;
                }
                var values = new Dictionary<string, double?>
                {
                    ["hotspotC"] = ReadValue(SensorType.Temperature, -80, 250, "GPU Hot Spot", "GPU Hotspot"),
                    ["memoryClockMHz"] = ReadValue(SensorType.Clock, 0, 100000, "GPU Memory"),
                    ["voltageV"] = ReadValue(SensorType.Voltage, 0, 10, "GPU Core", "GPU Core Voltage"),
                    ["tempC"] = ReadValue(SensorType.Temperature, -80, 250, "GPU Core", "GPU Temperature"),
                    ["load"] = ReadValue(SensorType.Load, 0, 100, "GPU Core", "D3D 3D"),
                    ["clockMHz"] = ReadValue(SensorType.Clock, 0, 100000, "GPU Core"),
                    ["powerW"] = ReadValue(SensorType.Power, 0, 10000, "GPU Board Power", "GPU Power", "GPU Package"),
                    ["vramMiB"] = ReadValue(SensorType.SmallData, 0, 100000000, "GPU Memory Used", "D3D Dedicated Memory Used"),
                    ["vramTotalMiB"] = ReadValue(SensorType.SmallData, 1, 100000000, "GPU Memory Total")
                };
                if (values["vramMiB"] > values["vramTotalMiB"]) values["vramMiB"] = null;
                var fanChannels = gpu.Sensors.Where(s => s.SensorType == SensorType.Fan && s.Value is float v && float.IsFinite(v) && v >= 0 && v <= 100000)
                    .OrderBy(s => s.Identifier.ToString(), StringComparer.Ordinal)
                    .Take(64).ToArray();
                var fans = fanChannels.Select(s => (double?)s.Value).ToArray();
                var namedFans = fanChannels.Take(8).Select(s => new Dictionary<string, object>
                {
                    ["name"] = string.IsNullOrEmpty(Hardware.Text(s.Name)) ? "Fan" : Hardware.Text(s.Name),
                    ["rpm"] = (double)s.Value.Value
                }).ToArray();
                var controls = gpu.Sensors.Where(s => s.SensorType == SensorType.Control && s.Name.Contains("Fan", StringComparison.OrdinalIgnoreCase)).ToArray();
                values["fanPct"] = controls.Length == 1 && controls[0].Value is float pct && float.IsFinite(pct) && pct >= 0 && pct <= 100 ? (double?)pct : null;
                result.Add(new Reading(Hardware.Text(gpu.Name), values, fans, namedFans));
            }
            return result;
        }
        catch (Exception e)
        {
            LocalState.Log("native-gpu-sensors", e);
            Suspend();
            retryAfter = Environment.TickCount64 + 60000;
            return new List<Reading>();
        }
    }
    internal void Suspend()
    {
        var old = computer;
        computer = null;
        if (old != null)
            try { old.Close(); } catch (Exception e) { LocalState.Log("native-gpu-close", e); }
    }
    public void Dispose() => Suspend();
}
