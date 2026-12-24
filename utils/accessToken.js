// The access token: a JWT that says who the user is (sub) and which login it
// belongs to (sid). The signature alone isn't enough: the session must still
// exist (isSessionActive in utils/sessions.js), or a logout couldn't cancel
// the token.

const jwt = require("jsonwebtoken");

const config = require("../config");
const { readAuthCookie } = require("./authCookie");

function signAccessToken(userId, sessionId) {
    return jwt.sign({ sid: sessionId }, config.jwt.secret, {
        subject: userId.toString(),
        expiresIn: config.jwt.expiresIn,
        algorithm: "HS256"
    });
}

// Throws one of jsonwebtoken's errors when the token is forged or expired
function verifyAccessToken(token) {
    const { sub, sid, exp } = jwt.verify(token, config.jwt.secret, { algorithms: ["HS256"] });

    return { userId: sub, sessionId: sid, expiresAt: new Date(exp * 1000) };
}

// Browsers send the cookie; other clients send "Authorization: Bearer <token>".
// If the header is there, only the header counts: a client that names a user
// must never act as whoever is in the cookie instead.
function readAccessToken(req) {
    const authHeader = req.headers.authorization;

    if (authHeader !== undefined) {
        return authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : undefined;
    }

    return readAuthCookie(req.headers.cookie);
}

module.exports = { signAccessToken, verifyAccessToken, readAccessToken };
