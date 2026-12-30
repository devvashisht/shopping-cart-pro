// In production, nothing but the health checks is served without encryption.
//
// The app itself speaks only http. A proxy in front of it (Nginx, the hosting
// platform) handles https and says in X-Forwarded-Proto how the visitor
// connected. Express puts that in req.secure, but only if TRUST_PROXY is set,
// so config/env.js requires it in production.

const config = require("../config");

function requireHttps(req, res, next) {
    if (!config.isProduction || req.secure) {
        return next();
    }

    const isPage = ["GET", "HEAD"].includes(req.method) && !req.originalUrl.startsWith("/api/");

    // Passwords or tokens in this request have already travelled unencrypted.
    // A redirect would make it work, and nobody would notice the mistake.
    if (!isPage) {
        return res.status(403).json({ success: false, message: "Please use https" });
    }

    // The host comes from our settings, never from the request. A request can
    // also name a full address instead of a path; that goes to the start page.
    const path = req.originalUrl.startsWith("/") ? req.originalUrl : "/";

    res.redirect(301, config.appUrl + path);
}

module.exports = { requireHttps };
