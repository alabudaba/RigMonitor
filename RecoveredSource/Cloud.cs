using System;
using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

internal sealed class Cloud : IDisposable
{
    private readonly Meters meters;
    private readonly HttpClient http = new(
        new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }
    )
    {
        Timeout = TimeSpan.FromSeconds(12),
    };
    private readonly HttpMessageInvoker transport = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false
    });
    private CancellationTokenSource active;
    private Task worker = Task.CompletedTask;
    internal LocalState.Device Device { get; private set; }
    internal volatile string Status = "Local only";

    internal Cloud(Meters meters)
    {
        this.meters = meters;
        try
        {
            Device = LocalState.LoadForProfile(LocalState.DevelopmentProfile);
        }
        catch (Exception e)
        {
            LocalState.Log("credential-read", e);
            Status = "Credential unavailable";
        }
    }

    internal static void Browse(string url) =>
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

    internal async Task Link(string origin, Action<string> display, CancellationToken ct, bool openBrowser = true)
    {
        if (Device != null)
            throw new InvalidOperationException("Disconnect the linked computer first.");
        using var start = await http.PostAsJsonAsync(origin + "/api/link/start", new { }, ct);
        start.EnsureSuccessStatusCode();
        var info = await start.Content.ReadFromJsonAsync<JsonElement>(ct);
        var secret = info.GetProperty("deviceCode").GetString();
        var code = info.GetProperty("userCode").GetString();
        Status = "Waiting for account approval · " + code;
        display(code);
        if (openBrowser) Browse(origin + "/link#" + Uri.EscapeDataString(code));
        var until = DateTime.UtcNow.AddMinutes(10);
        while (DateTime.UtcNow < until)
        {
            await Task.Delay(TimeSpan.FromSeconds(3.1), ct);
            using var res = await http.PostAsJsonAsync(
                origin + "/api/link/poll",
                new { deviceCode = secret },
                ct
            );
            if (res.StatusCode == HttpStatusCode.TooManyRequests)
                continue;
            res.EnsureSuccessStatusCode();
            var body = await res.Content.ReadFromJsonAsync<JsonElement>(ct);
            switch (body.GetProperty("status").GetString())
            {
                case "pending":
                    continue;
                case "linked":
                    var device = new LocalState.Device(
                        origin,
                        body.GetProperty("deviceId").GetString(),
                        body.GetProperty("deviceToken").GetString()
                    );
                    LocalState.Save(device);
                    Device = device;
                    LocalState.LocalOnly = false;
                    Start();
                    return;
                default:
                    throw new InvalidOperationException("Link request expired or denied.");
            }
        }
        throw new TimeoutException("Link request expired.");
    }

    internal async Task Stop()
    {
        var previous = active;
        previous?.Cancel();
        await worker;
        previous?.Dispose();
        active = null;
        Status = Device == null ? "Local only" : "Linked · uploads stopped";
    }

    internal void Start()
    {
        if (Device == null || active != null || meters.Paused)
            return;
        active = new CancellationTokenSource();
        worker = Run(Device, active.Token);
    }

    internal async Task Disconnect()
    {
        await Stop();
        if (Device != null)
        {
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                Device.Origin + "/api/device/disconnect"
            );
            request.Headers.Authorization = new("Bearer", Device.Token);
            using var response = await http.SendAsync(request);
            if (response.StatusCode != HttpStatusCode.Unauthorized)
                response.EnsureSuccessStatusCode();
            LocalState.Clear();
            Device = null;
        }
        Status = "Local only";
    }

    internal async Task ForgetLocal()
    {
        await Stop();
        LocalState.Clear();
        Device = null;
        Status = "Local only";
    }

    private async Task Run(LocalState.Device device, CancellationToken ct)
    {
        int delay = 1;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                Status = "Connecting";
                using var ws = new ClientWebSocket();
                ws.Options.SetRequestHeader("Authorization", "Bearer " + device.Token);
                ws.Options.CollectHttpResponseDetails = true;
                var uri = new UriBuilder(device.Origin)
                {
                    Scheme = device.Origin.StartsWith("https:") ? "wss" : "ws",
                    Path = "/ingest",
                }.Uri;
                try
                {
                    await ws.ConnectAsync(uri, transport, ct).ConfigureAwait(false);
                }
                catch (WebSocketException) when (ws.HttpStatusCode == HttpStatusCode.Unauthorized)
                {
                    Status = "Link revoked";
                    LocalState.Clear();
                    Device = null;
                    return;
                }
                using var connection = CancellationTokenSource.CreateLinkedTokenSource(ct);
                var inbound = WatchClose(ws, connection);
                // Start each authorized connection with a new sample, including after leaving Guest Mode.
                long last = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                object inventory = null;
                try
                {
                    while (ws.State == WebSocketState.Open && !connection.IsCancellationRequested)
                    {
                        var source = meters.PublicInventory;
                        if (source != null && inventory != source)
                        {
                            await Send(
                                ws,
                                new
                                {
                                    version = 1,
                                    type = "inventory",
                                    inventory = source,
                                },
                                connection.Token
                            );
                            inventory = source;
                        }
                        var sample = meters.PublicSample;
                        if (
                            sample != null
                            && (long)sample["ts"] > last
                            && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - (long)sample["ts"]
                                < 10000
                            && !meters.Paused
                        )
                        {
                            await Send(ws, sample, connection.Token);
                            last = (long)sample["ts"];
                            delay = 1;
                            Status = "Connected";
                        }
                        await Task.Delay(1000, connection.Token).ConfigureAwait(false);
                    }
                }
                finally
                {
                    connection.Cancel();
                    ws.Abort();
                    await inbound.ConfigureAwait(false);
                }
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                LocalState.Log("upload", e);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (WebSocketException) when (ct.IsCancellationRequested)
            {
                break;
            }
            Status = delay >= 8 ? "Offline · retrying" : "Reconnecting";
            try
            {
                await Task.Delay(delay * 1000 + Random.Shared.Next(1000), ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            delay = Math.Min(60, delay * 2);
        }
    }

    private static async Task WatchClose(ClientWebSocket ws, CancellationTokenSource lifetime)
    {
        try
        {
            var buffer = new byte[256];
            await ws.ReceiveAsync(new ArraySegment<byte>(buffer), lifetime.Token)
                .ConfigureAwait(false);
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
        finally
        {
            lifetime.Cancel();
        }
    }

    private static Task Send(ClientWebSocket ws, object value, CancellationToken ct) =>
        ws.SendAsync(
            new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(value)),
            WebSocketMessageType.Text,
            true,
            ct
        );

    public void Dispose()
    {
        active?.Cancel();
        try { worker.GetAwaiter().GetResult(); } catch (OperationCanceledException) { }
        active?.Dispose();
        transport.Dispose();
        http.Dispose();
    }
}
