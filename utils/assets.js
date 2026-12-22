// Versioned URLs for the files in public/. A page links to
// /css/style.css?v=<hash of the content>, so the browser can keep that URL
// for a year: when the file changes, the page links to a new URL instead.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PUBLIC_DIR = path.join(__dirname, "..", "public");

// file path -> { mtimeMs, size, version }
const cache = new Map();

// First 12 hex characters of the content's SHA-256. The content, not the
// modified time, so every server running the same release gives the same URL.
// The file is only read again when its time or size changes, which also
// picks up an edit without a restart.
function fileVersion(filePath) {
    const { mtimeMs, size } = fs.statSync(filePath);
    const known = cache.get(filePath);

    if (known && known.mtimeMs === mtimeMs && known.size === size) return known.version;

    const version = crypto
        .createHash("sha256")
        .update(fs.readFileSync(filePath))
        .digest("hex")
        .slice(0, 12);

    cache.set(filePath, { mtimeMs, size, version });
    return version;
}

// For views: asset("/css/style.css") -> "/css/style.css?v=1a2b3c4d5e6f".
// Throws if the file doesn't exist, so a typo in a view fails its test.
function asset(url) {
    return `${url}?v=${fileVersion(path.join(PUBLIC_DIR, url))}`;
}

module.exports = { PUBLIC_DIR, asset, fileVersion };
