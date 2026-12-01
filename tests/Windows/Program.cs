using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

if (args.Contains("--licenses-check")) { LicenseChecks.Run(); return; }

if (args.Contains("--retire-self-test")) { InstallChecks.RetireTestCopy(); return; }
var profile = Directory.CreateTempSubdirectory("fieldmeter-native-check-");
Environment.SetEnvironmentVariable("FIELDMETER_PROFILE", profile.FullName);
if (args.Contains("--origin-check"))
{
    try
    {
        const string production = "https://rigmonitor.fly.dev";
        const string local = "http://127.0.0.1:3100";
        if (!LocalState.DevelopmentProfile ||
            LocalState.ResolveConfiguredOrigin(local, production, false) != production ||
            LocalState.ResolveConfiguredOrigin(local, production, true) != local ||
            LocalState.ResolveConfiguredOrigin(production, production, false) != production)
            throw new Exception("Origin isolation failed");
        var test = new LocalState.Device(local, "test-id", "test-token");
        LocalState.Save(test);
        if (LocalState.LoadForProfile(true) != test || LocalState.LoadForProfile(false) != null || LocalState.Load() != null)
            throw new Exception("Stale local link migration failed");
        var linked = new LocalState.Device(production, "test-id", "test-token");
        LocalState.Save(linked);
        if (LocalState.LoadForProfile(false) != linked)
            throw new Exception("Production link was changed");
        Console.WriteLine("Production origin, development isolation and credential migration passed.");
    }
    finally { profile.Delete(true); }
    return;
}
if (LocalState.OpenOnLaunch || LocalState.Paused) throw new Exception("Unexpected defaults");
LocalState.OpenOnLaunch = LocalState.Paused = true;
if (!LocalState.OpenOnLaunch || !LocalState.Paused) throw new Exception("Preferences did not persist");
foreach (var preference in new[] { false, true })
foreach (var open in new[] { false, true })
{
    if (TrayProgram.OpenDashboard(true, open, preference) ||
        TrayProgram.OpenDashboard(false, open, preference) != (open || preference))
        throw new Exception("Unexpected startup dashboard");
}
LocalState.OpenOnLaunch = LocalState.Paused = false;
if (LocalState.OpenOnLaunch || LocalState.Paused) throw new Exception("Preferences did not clear");
if (Hardware.Numeric("N/A") != null || Hardware.Numeric(double.NaN) != null ||
    Hardware.Numeric(0) != 0) throw new Exception("Invalid unsupported sensor handling");
const string origin = "http://127.0.0.1:31662";
var meters = new Meters();
meters.Start();
var clock = new TestClock();
await using var guest = new Guest(meters, clock);
using var client = new HttpClient(new HttpClientHandler { UseProxy = false })
{
    BaseAddress = new Uri("http://127.0.0.1:" + Guest.Port),
};
HttpRequestMessage Request(string method, string path, string site, string bearer = null)
{
    var req = new HttpRequestMessage(new HttpMethod(method), path);
    req.Headers.Add("Origin", site);
    if (bearer != null)
        req.Headers.Authorization = new("Bearer", bearer);
    return req;
}
async Task<JsonElement> Check(HttpRequestMessage req, int expected)
{
    using (req)
    using (var res = await client.SendAsync(req))
    {
        if ((int)res.StatusCode != expected)
            throw new Exception(
                req.Method
                    + " "
                    + req.RequestUri.AbsolutePath
                    + " returned "
                    + (int)res.StatusCode
                    + " expected "
                    + expected
            );
        if (expected == 200)
            return await res.Content.ReadFromJsonAsync<JsonElement>();
        return default;
    }
}
try
{
    if (args.Contains("--browser-fixture"))
    {
        // Private pipe to the browser test process. Never log the single-use grant.
        Console.WriteLine(await guest.Approve(origin));
        await Console.In.ReadLineAsync();
        return;
    }
    await InstallChecks.Run(profile.FullName);
    guest.Configure(origin);
    int claims = 0;
    guest.Onboard = (mode, site, device, ct) => Task.FromResult<object>(new { calls = ++claims });
    await guest.Listen();
    string challenge = "/v1/onboarding/guest/challenge", claim = "/v1/onboarding/guest/claim";
    await Check(Request("POST", challenge, "https://example.invalid"), 403);
    await Check(Request("GET", "/v1/sample", origin), 403);
    async Task<string> Ticket() => (await Check(Request("POST", challenge, origin), 200)).GetProperty("challenge").GetString();
    var ticket = await Ticket();
    await Check(Request("POST", "/v1/onboarding/link/claim", origin, ticket), 401);
    clock.Advance(31);
    await Check(Request("POST", claim, origin, ticket), 401);
    ticket = await Ticket();
    await Check(Request("POST", claim, origin, ticket), 200);
    await Check(Request("POST", claim, origin, ticket), 401);
    if (claims != 1) throw new Exception("Repeated setup");
    await Check(Request("GET", "/v1/sample", origin), 403);
    var expired = new Uri(await guest.Approve(origin)).Fragment[1..];
    clock.Advance(91);
    await Check(Request("POST", "/v1/session", origin, expired), 401);
    var url = new Uri(await guest.Approve(origin));
    string grant = url.Fragment.Substring(1);
    await Check(Request("GET", "/v1/sample", origin), 401);
    await Check(Request("POST", "/v1/session", "https://example.invalid", grant), 403);
    var host = Request("POST", "/v1/session", origin, grant);
    host.Headers.Host = "localhost:" + Guest.Port;
    await Check(host, 403);
    var options = Request("OPTIONS", "/v1/session", origin);
    options.Headers.Add("Access-Control-Request-Method", "POST");
    using (var response = await client.SendAsync(options))
    {
        if (
            response.StatusCode != HttpStatusCode.NoContent
            || response.Headers.GetValues("Access-Control-Allow-Origin").Single() != origin
        )
            throw new Exception("Preflight failed");
    }
    var session = await Check(Request("POST", "/v1/session", origin, grant), 200);
    var token = session.GetProperty("token").GetString();
    await Check(Request("POST", "/v1/session", origin, grant), 401);
    for (int i = 0; meters.PublicSample == null && i < 100; i++)
        await Task.Delay(100);
    var data = await Check(Request("GET", "/v1/sample", origin, token), 200);
    if (data.GetProperty("sample").GetProperty("version").GetInt32() != 1)
        throw new Exception("Invalid sample");
    await Check(Request("GET", "/stats", origin, token), 404);
    meters.Paused = true;
    await Check(Request("GET", "/v1/sample", origin, token), 503);
    clock.Advance(601);
    await Check(Request("GET", "/v1/sample", origin, token), 401);
    guest.Revoke();
    await Check(Request("GET", "/v1/sample", origin, token), 403);
    Console.WriteLine(
        "Guest consent, origin/Host checks, preflight, single use, real sample, pause and revocation passed."
    );
}
finally
{
    meters.Running = false;
    profile.Delete(true);
}
sealed class TestClock : TimeProvider
{
    private DateTimeOffset now = DateTimeOffset.UtcNow;
    public override DateTimeOffset GetUtcNow() => now;
    internal void Advance(int seconds) => now = now.AddSeconds(seconds);
}
