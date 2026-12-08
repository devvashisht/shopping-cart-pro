
// Security headers (helmet) and CORS for every HTTP response.

const helmet = require("helmet");
const cors = require("cors");

const config = require("../config");

// Content-Security-Policy tells the browser where this page may load things
// from. If an attacker injects <script>alert(1)</script> into a page, the
// browser refuses to run it: inline scripts aren't on the list. Our views
// load only local files, so the policy can be strict.
const securityHeaders = helmet({
    contentSecurityPolicy: {
        directives: {
            "default-src": ["'self'"],
            "script-src": ["'self'"],
            // No 'unsafe-inline': views use /css/style.css only. Setting
            // element.style from a script is still allowed.
            "style-src": ["'self'"],
            // Product images are URLs stored in the database (placehold.co)
            "img-src": ["'self'", "data:", "https:"],
            // fetch() and the Socket.IO connection go to this server only
            "connect-src": ["'self'"],
            // Nobody may show our pages in a frame (clickjacking)
            "frame-ancestors": ["'none'"],
            "form-action": ["'self'"],
            // Turns http:// subresources into https://; only makes sense
            // where HTTPS exists. null removes helmet's default.
            "upgrade-insecure-requests": config.isProduction ? [] : null
        }
    },
    // HSTS makes browsers use HTTPS for this host for a year. Never on
    // plain-http localhost: browsers ignore it there and it misleads.
    strictTransportSecurity: config.isProduction
});

// CORS lets pages on *other* origins read our responses. Same-origin pages
// (all of ours) don't need it. Without a matching origin no CORS headers are
// sent, so the other site's browser hides the response from its script.
//
// CORS is enforced by the browser, not the server: the request still
// reaches us. It stops other sites reading data, not sending requests.
const corsPolicy = cors({
    origin: [...config.corsOrigins],
    // Clients send the JWT in the Authorization header
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PATCH", "DELETE"],
    exposedHeaders: ["X-Request-Id"],
    // Browsers may cache a preflight answer for 10 minutes
    maxAge: 600
});

module.exports = { securityHeaders, corsPolicy };
