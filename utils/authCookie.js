// The cookie that carries the login token (JWT). The browser stores it and
// sends it with every request to this server by itself; page scripts never
// see it. One place for its name and attributes, because a cookie is only
// deleted when the attributes match those it was set with.

const cookie = require("cookie");
const jwt = require("jsonwebtoken");

const config = require("../config");

const COOKIE_NAME = "access_token";

const COOKIE_OPTIONS = {
    // Hidden from document.cookie, so injected code can't steal the token
    httpOnly: true,
    // Never sent with requests that another site starts
    sameSite: "strict",
    // HTTPS only. Off in development, which runs on plain http
    secure: config.isProduction,
    path: "/"
};

function setAuthCookie(res, token) {
    // The browser drops the cookie at the moment the token expires
    const { exp } = jwt.decode(token);

    res.cookie(COOKIE_NAME, token, { ...COOKIE_OPTIONS, expires: new Date(exp * 1000) });
}

function clearAuthCookie(res) {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
}

// Takes the raw Cookie header, so it works for Express requests and for
// Socket.IO handshakes. Returns undefined when the cookie isn't there.
function readAuthCookie(cookieHeader) {
    return cookie.parse(cookieHeader || "")[COOKIE_NAME];
}

module.exports = { setAuthCookie, clearAuthCookie, readAuthCookie };
