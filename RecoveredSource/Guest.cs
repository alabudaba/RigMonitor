using System;
using System.Net;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

internal sealed class Guest : IAsyncDisposable
{
    internal const int Port = 47653;
    private readonly Meters meters;
    private readonly TimeProvider clock;
    private readonly object gate = new();
    private WebApplication server;
    private string origin,
        grant,
        token;
    private DateTime deadline;

    private string configuredOrigin, challenge, challengeMode;
    private DateTime challengeExpiry;
    private Task listening;
    internal Func<string, string, string, System.Threading.CancellationToken, Task<object>> Onboard;
    internal bool Active
    {
        get { lock (gate) return token != null && clock.GetUtcNow().UtcDateTime < deadline; }
    }

    internal void Configure(string website)
    {
        lock (gate)
        {
            Revoke();
            challenge = null;
            configuredOrigin = LocalState.Origin(website);
        }
    }

    internal Guest(Meters meters, TimeProvider clock = null)
    {
        this.meters = meters;
        this.clock = clock ?? TimeProvider.System;
    }

    private static string Secret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    internal void Revoke()
    {
        lock (gate)
        {
            grant = token = origin = challenge = null;
        }
    }

    internal async Task<string> Approve(string website)
    {
        website = LocalState.Origin(website);
        await Listen();
        lock (gate)
        {
            origin = website;
            token = null;
            grant = Secret();
            deadline = clock.GetUtcNow().UtcDateTime.AddSeconds(90);
            return website + "/guest#" + grant;
        }
    }

    internal Task Listen()
    {
        if (listening == null || listening.IsFaulted) listening = StartListener();
        return listening;
    }

    private async Task StartListener()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = 1024;
            k.Limits.MaxConcurrentConnections = 16;
            k.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(4);
            k.Limits.KeepAliveTimeout = TimeSpan.FromSeconds(5);
            k.Listen(IPAddress.Loopback, Port);
        });
        var app = builder.Build();
        app.Run(Handle);
        try
        {
            await app.StartAsync();
            server = app;
        }
        catch
        {
            await app.DisposeAsync();
            throw;
        }
    }

    private async Task Handle(HttpContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        object result = null;
        res.Headers.CacheControl = "no-store";
        if (req.Path.StartsWithSegments("/v1/onboarding"))
        {
            await HandleOnboarding(ctx);
            return;
        }
        lock (gate)
        {
            if (
                req.Host.Value != "127.0.0.1:" + Port
                || origin == null
                || req.Headers.Origin.ToString() != origin
            )
            {
                res.StatusCode = 403;
                return;
            }
            res.Headers.AccessControlAllowOrigin = origin;
            res.Headers.Vary = "Origin";
            bool exchange = req.Path == "/v1/session",
                sample = req.Path == "/v1/sample";
            if (!exchange && !sample)
            {
                res.StatusCode = 404;
                return;
            }
            var method = exchange ? "POST" : "GET";
            if (req.Method == "OPTIONS")
            {
                if (req.Headers.AccessControlRequestMethod != method)
                {
                    res.StatusCode = 403;
                    return;
                }
                res.Headers.AccessControlAllowMethods = method;
                res.Headers.AccessControlAllowHeaders = "Authorization";
                res.Headers["Access-Control-Allow-Private-Network"] = "true";
                res.StatusCode = 204;
                return;
            }
            var expected = exchange ? grant : token;
            if (
                req.Method != method
                || expected == null
                || clock.GetUtcNow().UtcDateTime >= deadline
                || req.Headers.Authorization.ToString() != "Bearer " + expected
            )
            {
                res.StatusCode = 401;
                return;
            }
            if (exchange)
            {
                grant = null;
                token = Secret();
                deadline = clock.GetUtcNow().UtcDateTime.AddMinutes(10);
                result = new
                {
                    token,
                    expiresIn = 600,
                    version = 1,
                };
            }
            else if (meters.Paused || meters.PublicSample == null)
            {
                res.StatusCode = 503;
                return;
            }
            else
                result = new
                {
                    sample = meters.PublicSample,
                    inventory = meters.PublicInventory,
                };
        }
        await res.WriteAsJsonAsync(result);
    }

    private async Task HandleOnboarding(HttpContext ctx)
    {
        var request = ctx.Request;
        var response = ctx.Response;
        string site = request.Headers.Origin.ToString();
        var parts = request.Path.Value.Split('/');
        if (parts.Length != 5 || parts[3] is not ("guest" or "link" or "resume") ||
            parts[4] is not ("challenge" or "claim"))
        {
            response.StatusCode = 404;
            return;
        }
        var mode = parts[3];
        string issued = null;
        lock (gate)
        {
            if (request.Host.Value != "127.0.0.1:" + Port || site != configuredOrigin ||
                Onboard == null)
            {
                response.StatusCode = 403;
                return;
            }
            response.Headers.AccessControlAllowOrigin = site;
            response.Headers.Vary = "Origin";
            if (request.Method == "OPTIONS" && request.Headers.AccessControlRequestMethod == "POST")
            {
                response.Headers.AccessControlAllowMethods = "POST";
                response.Headers.AccessControlAllowHeaders = "Authorization, X-Fieldmeter-Device";
                response.Headers["Access-Control-Allow-Private-Network"] = "true";
                response.StatusCode = 204;
                return;
            }
            if (request.Method != "POST") { response.StatusCode = 405; return; }
            if (parts[4] == "challenge")
            {
                issued = challenge = Secret();
                challengeMode = mode;
                challengeExpiry = clock.GetUtcNow().UtcDateTime.AddSeconds(30);
            }
            else
            {
                if (challenge == null || challengeMode != mode || clock.GetUtcNow().UtcDateTime >= challengeExpiry ||
                    request.Headers.Authorization.ToString() != "Bearer " + challenge)
                {
                    response.StatusCode = 401;
                    return;
                }
                challenge = null;
            }
        }
        if (issued != null) await response.WriteAsJsonAsync(new { challenge = issued });
        else
        {
            var result = await Onboard(mode, site, request.Headers["X-Fieldmeter-Device"].ToString(), ctx.RequestAborted);
            if (result == null) response.StatusCode = 409;
            else await response.WriteAsJsonAsync(result);
        }
    }

    public async ValueTask DisposeAsync()
    {
        Revoke();
        if (server != null)
        {
            await server.StopAsync().ConfigureAwait(false);
            await server.DisposeAsync().ConfigureAwait(false);
        }
    }
}
