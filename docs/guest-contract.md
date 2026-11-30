# Guest protocol v1

The website's Guest page and Windows application exchange data directly on `http://127.0.0.1:47653`. There is one fixed port and no port scan. Kestrel starts after tray approval. A port conflict produces a tray error. The existing owner dashboard uses a separate ephemeral listener and credentials.

1. The user selects **Guest Mode** in the tray. The dialog names the configured site and the ten-minute access period. Approval stops cloud uploads and remembers local-only mode across app restarts.
2. The app opens `<exact-origin>/guest#<grant>` with a 256-bit, single-use, 90-second grant. The fragment stays out of the HTTP request. The browser removes it from the displayed URL.
3. The guest page sends `POST /v1/session` with `Authorization: Bearer <grant>`, no cookies and no body. A successful response contains version 1, a new random token and expiresIn=600.
4. The page polls `GET /v1/sample` with the session bearer approximately every 1.5 seconds. A response contains a v1 sample and hardware inventory. Both stay in tab memory. A sleeping, paused or starting sampler can return 503.
5. Both routes require exact Origin and the literal Host with port. Valid CORS preflights return 204, the approved origin, the route's method, Authorization, and the legacy private-network permission header. Browser-controlled Local Network Access permission still applies.
6. Starting a fresh guest session replaces the previous grant and token. Switching to account mode, changing the website, or exiting revokes guest access. Expiry requires fresh tray approval. A temporary connection failure retries locally.

The guest document has a separate CSP allowing fetch connections only to the loopback API. It has no analytics or telemetry forwarding. In Chrome and Edge, allow the native browser's local-network permission if requested. If a browser or enterprise policy blocks the connection, open the embedded dashboard from the Windows tray. The hosted HTTPS-to-loopback flow requires a production validation pass. [Chrome Local Network Access](https://developer.chrome.com/blog/local-network-access)
