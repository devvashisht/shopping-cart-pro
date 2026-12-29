// Tokens for links in emails. Whoever has the token can read the user's
// email, which is what the link proves. Each works once.

const crypto = require("node:crypto");

const EmailToken = require("../models/EmailToken");

// A fast hash is enough: nobody can guess 32 random bytes
const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");

async function createEmailToken(userId, purpose, lifetimeMs) {
    const token = crypto.randomBytes(32).toString("base64url");

    await EmailToken.create({
        _id: hash(token),
        user: userId,
        purpose,
        expiresAt: new Date(Date.now() + lifetimeMs)
    });

    return token;
}

// Returns the user's ID, or undefined if the token is wrong, expired or
// already used. Finds and deletes in one step, so of several requests with
// the same token exactly one gets the ID.
async function takeEmailToken(token, purpose) {
    const taken = await EmailToken.findOneAndDelete({
        _id: hash(token),
        purpose,
        expiresAt: { $gt: new Date() }
    }).lean();

    return taken?.user;
}

async function deleteEmailTokens(userId, purpose) {
    await EmailToken.deleteMany({ user: userId, purpose });
}

module.exports = { createEmailToken, takeEmailToken, deleteEmailTokens };
