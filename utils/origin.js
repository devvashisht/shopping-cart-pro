
// Decides whether a browser page on `origin` may talk to this server.
//
// Browsers send Origin on cross-origin requests and on every WebSocket
// handshake. CORS protects HTTP responses, but browsers never apply CORS to
// WebSockets, so any site could open a socket to us unless the server checks
// Origin itself (Cross-Site WebSocket Hijacking).

function isOriginAllowed(origin, { host, allowlist }) {
    // No Origin: not a browser page (curl, a Node client, a test). CORS and
    // origin checks only protect browser users from other websites.
    if (origin === undefined) {
        return true;
    }

    if (allowlist.includes(origin)) {
        return true;
    }

    // Same origin: the page was served by this server, so its origin's
    // host:port matches the Host it is connecting to. Behind a proxy that
    // rewrites Host, list the public origin in CORS_ORIGINS instead.
    try {
        return new URL(origin).host === host;
    } catch {
        // Includes Origin: "null" (sandboxed iframes, file:// pages)
        return false;
    }
}

module.exports = { isOriginAllowed };
