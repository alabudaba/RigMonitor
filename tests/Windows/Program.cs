using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

const string origin = "http://127.0.0.1:31662";
var meters = new Meters();
meters.Start();
await using var guest = new Guest(meters);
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
    guest.Revoke();
    await Check(Request("GET", "/v1/sample", origin, token), 403);
    Console.WriteLine(
        "Guest consent, origin/Host checks, preflight, single use, real sample, pause and revocation passed."
    );
}
finally
{
    meters.Running = false;
}
