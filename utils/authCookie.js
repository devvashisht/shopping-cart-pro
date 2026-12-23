// The two login cookies. The browser stores them and sends them by itself;
// page scripts never see them. One place for their names and attributes,
// because a cookie is only deleted when the path matches the one it was set
// with.
//  - access_token: a JWT, sent with every request to this server
//  - refresh_token: gets a new access token, sent only to /api/auth

const cookie = require("cookie");
const jwt = require("jsonwebtoken");

const config = require("../config");

const COMMON_OPTIONS = {
    // Hidden from document.cookie, so injected code can't steal the tokens
    httpOnly: true,
    // Never sent with requests that another site starts
    sameSite: "strict",
    // HTTPS only. Off in development, which runs on plain http
    secure: config.isProduction
};

const ACCESS = { name: "access_token", options: { ...COMMON_OPTIONS, path: "/" } };

// The stronger token travels as little as possible
const REFRESH = { name: "refresh_token", options: { ...COMMON_OPTIONS, path: "/api/auth" } };

function setAuthCookie(res, token) {
    // The browser drops the cookie at the moment the token expires
    const { exp } = jwt.decode(token);

    res.cookie(ACCESS.name, token, { ...ACCESS.options, expires: new Date(exp * 1000) });
}

function setRefreshCookie(res, token, expiresAt) {
    res.cookie(REFRESH.name, token, { ...REFRESH.options, expires: expiresAt });
}

function clearAuthCookies(res) {
    res.clearCookie(ACCESS.name, ACCESS.options);
    res.clearCookie(REFRESH.name, REFRESH.options);
}

// Takes the raw Cookie header, so it works for Express requests and for
// Socket.IO handshakes. Returns undefined when the cookie isn't there.
function readAuthCookie(cookieHeader) {
    return cookie.parse(cookieHeader || "")[ACCESS.name];
}

function readRefreshCookie(cookieHeader) {
    return cookie.parse(cookieHeader || "")[REFRESH.name];
}

module.exports = {
    setAuthCookie,
    setRefreshCookie,
    clearAuthCookies,
    readAuthCookie,
    readRefreshCookie
};
