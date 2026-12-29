// Login sessions and their refresh tokens.
//
// A refresh token is "<session id>.<secret>" and works once: using it
// replaces it with a new one (rotation). A stolen copy is then noticed. The
// thief and the user hold the same token, so whoever comes second presents
// one that was already used, and the session ends for both.

const crypto = require("node:crypto");

const Session = require("../models/Session");
const logger = require("./logger");

// Counted from the login, and not extended by a refresh
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Tabs share their cookies, so two can send the same token at the same
// moment. The second one isn't a thief if it comes this soon.
const GRACE_MS = 10 * 1000;

const newSecret = () => crypto.randomBytes(32).toString("base64url");

// A fast hash is enough here. bcrypt is slow to make guessing passwords
// expensive, and nobody can guess 32 random bytes.
const hash = (secret) => crypto.createHash("sha256").update(secret).digest("hex");

function parseToken(token) {
    const [id, secret] = (token || "").split(".");

    return id && secret ? { id, tokenHash: hash(secret) } : null;
}

async function createSession(userId) {
    const secret = newSecret();

    const session = await Session.create({
        _id: crypto.randomUUID(),
        user: userId,
        tokenHash: hash(secret),
        expiresAt: new Date(Date.now() + SESSION_MS)
    });

    return {
        sessionId: session._id,
        refreshToken: `${session._id}.${secret}`,
        expiresAt: session.expiresAt
    };
}

// Returns { sessionId, userId, refreshToken, expiresAt }, or null when the
// user has to log in again. refreshToken is missing when another tab just got
// it. If this call ended the session, returns only { ended: { sessionId,
// userId } }.
async function refreshSession(token) {
    const presented = parseToken(token);

    if (!presented) {
        return null;
    }

    const { id, tokenHash } = presented;
    const now = new Date();
    const secret = newSecret();

    // Check and replace in one step: of several requests with the same
    // token, exactly one matches
    const rotated = await Session.findOneAndUpdate(
        { _id: id, tokenHash, expiresAt: { $gt: now } },
        { $set: { tokenHash: hash(secret), previousTokenHash: tokenHash, rotatedAt: now } }
    ).lean();

    if (rotated) {
        return {
            sessionId: id,
            userId: rotated.user,
            refreshToken: `${id}.${secret}`,
            expiresAt: rotated.expiresAt
        };
    }

    const session = await Session.findOne({ _id: id, expiresAt: { $gt: now } }).lean();

    if (!session) {
        return null;
    }

    // Another tab was a moment faster. Its answer already put the new
    // refresh token in the cookie both tabs share.
    if (session.previousTokenHash === tokenHash && now - session.rotatedAt < GRACE_MS) {
        return { sessionId: id, userId: session.user };
    }

    // The session is real but the token was replaced before: there is a copy
    logger.warn({ userId: session.user }, "Used refresh token came back, session ended");

    return { ended: await deleteSession({ _id: id }) };
}

// Returns { sessionId, userId } of the session it deleted, or undefined. Of
// several requests that end the same session, exactly one gets it.
async function deleteSession(filter) {
    const session = await Session.findOneAndDelete(filter).lean();

    return session ? { sessionId: session._id, userId: session.user } : undefined;
}

// Checked on every request with an access token. Without a session ID (a
// token from before sessions) nothing matches, because _id is never missing.
async function isSessionActive(sessionId, userId) {
    const session = await Session.exists({
        _id: sessionId ?? null,
        user: userId,
        expiresAt: { $gt: new Date() }
    });

    return session !== null;
}

// Needs the current token or the one before it, because a logout can cross
// with another tab's refresh. Returns the same as deleteSession.
async function endSession(token) {
    const presented = parseToken(token);

    if (!presented) {
        return undefined;
    }

    const { id, tokenHash } = presented;

    return deleteSession({
        _id: id,
        $or: [{ tokenHash }, { previousTokenHash: tokenHash }]
    });
}

// For a session ID from a verified access token. Returns the same.
async function endSessionById(sessionId) {
    return deleteSession({ _id: sessionId ?? null });
}

async function endAllSessions(userId) {
    await Session.deleteMany({ user: userId });
}

module.exports = {
    createSession,
    refreshSession,
    isSessionActive,
    endSession,
    endSessionById,
    endAllSessions
};
