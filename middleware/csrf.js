// Refuses requests that another site's page sends in a user's name (CSRF,
// cross-site request forgery). The browser adds our login cookie to those
// requests by itself, so a valid login doesn't prove that the user, or our
// page, meant to send them. The Origin header does: browsers set it on every
// request that isn't GET or HEAD, and page scripts can't change it.
//
// The cookie's SameSite=Strict already stops most other sites, but not other
// ports or subdomains of our own domain: browsers count those as same-site.

const config = require("../config");
const { isOriginAllowed } = require("../utils/origin");

// These must never change anything, so another site gains nothing by them
const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

function refuseOtherSites(req, res, next) {
    if (SAFE_METHODS.includes(req.method)) {
        return next();
    }

    const origin = req.headers.origin;

    // req.host: the Host header, or X-Forwarded-Host behind a trusted proxy
    if (isOriginAllowed(origin, { host: req.host, allowlist: config.corsOrigins })) {
        return next();
    }

    req.log.warn({ origin }, "Request from another site refused");

    res.status(403).json({
        success: false,
        message: "Requests from other sites are not allowed"
    });
}

module.exports = { refuseOtherSites };
