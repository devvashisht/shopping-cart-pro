const crypto = require("node:crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const User = require("../../models/User");
const Product = require("../../models/Product");
const Session = require("../../models/Session");

const PASSWORD = "password123";

let counter = 0;

// Sign a token the same way utils/accessToken.js does. The server refuses it
// without the ID of a session that exists.
function signToken(userId, options = {}) {
    return jwt.sign({ sid: options.sessionId }, options.secret || process.env.JWT_SECRET, {
        subject: userId.toString(),
        expiresIn: options.expiresIn || "1h",
        algorithm: "HS256"
    });
}

// Create a user directly in the database, logged in on one device, and return
// it with a valid token
async function createUser(overrides = {}) {
    counter += 1;

    const user = await User.create({
        name: `Test User ${counter}`,
        email: `user${counter}@example.com`,
        // Low cost factor keeps tests fast; the app itself uses 12
        password: await bcrypt.hash(PASSWORD, 4),
        ...overrides
    });

    const session = await Session.create({
        _id: crypto.randomUUID(),
        user: user._id,
        tokenHash: "no refresh token has this hash",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    return {
        user,
        token: signToken(user._id, { sessionId: session._id })
    };
}

async function createProduct(overrides = {}) {
    counter += 1;

    return Product.create({
        name: `Product ${counter}`,
        image: "https://placehold.co/300x200",
        price: 100,
        stock: 10,
        description: "Test product",
        ...overrides
    });
}

module.exports = {
    PASSWORD,
    signToken,
    createUser,
    createProduct
};
