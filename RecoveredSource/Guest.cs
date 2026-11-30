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
    private readonly object gate = new();
    private WebApplication server;
    private string origin,
        grant,
        token;
    private DateTime deadline;

    internal Guest(Meters meters)
    {
        this.meters = meters;
    }

    private static string Secret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    internal void Revoke()
    {
        lock (gate)
        {
            grant = token = origin = null;
        }
    }

    internal async Task<string> Approve(string website)
    {
        website = LocalState.Origin(website);
        if (server == null)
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
        lock (gate)
        {
            origin = website;
            token = null;
            grant = Secret();
            deadline = DateTime.UtcNow.AddSeconds(90);
            return website + "/guest#" + grant;
        }
    }

    private async Task Handle(HttpContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        object result = null;
        res.Headers.CacheControl = "no-store";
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
                || DateTime.UtcNow >= deadline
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
                deadline = DateTime.UtcNow.AddMinutes(10);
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
                    inventory = Hardware.Inventory(meters.Inventory),
                };
        }
        await res.WriteAsJsonAsync(result);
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
