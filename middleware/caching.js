// Cache-Control: who may store a response, and for how long.
//
// - no-cache   store it, but ask the server before each use. If the ETag
//              still matches, the answer is a 304 with no body.
// - no-store   never write it down.
// - immutable  don't ask again, even on reload, until max-age runs out.

const express = require("express");

const { PUBLIC_DIR, fileVersion } = require("../utils/assets");

// The default, for pages and errors. A page must be checked every time: it
// holds the versioned asset URLs, so an old page would load old scripts.
function revalidate(req, res, next) {
    res.set("Cache-Control", "no-cache");
    next();
}

// For /api: carts and profiles are personal, and login returns a token
function neverStore(req, res, next) {
    res.set("Cache-Control", "no-store");
    next();
}

// The files in public/. Only a URL carrying the current content's version is
// cached for a year. During a deploy, a new page's request can reach a server
// still running the old release: its file doesn't match the version asked
// for, and caching that for a year would pin old code under the new URL.
const staticFiles = express.static(PUBLIC_DIR, {
    cacheControl: false,
    setHeaders(res, filePath) {
        if (res.req.query.v === fileVersion(filePath)) {
            res.set("Cache-Control", "public, max-age=31536000, immutable");
        }
    }
});

module.exports = { revalidate, neverStore, staticFiles };
