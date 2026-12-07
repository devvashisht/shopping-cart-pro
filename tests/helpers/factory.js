
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const User = require("../../models/User");
const Product = require("../../models/Product");

const PASSWORD = "password123";

let counter = 0;

// Sign a token the same way authController.loginUser does
function signToken(userId, options = {}) {
    return jwt.sign(
        {},
        options.secret || process.env.JWT_SECRET,
        {
            subject: userId.toString(),
            expiresIn: options.expiresIn || "1h",
            algorithm: "HS256"
        }
    );
}

// Create a user directly in the database and return it with a valid token
async function createUser(overrides = {}) {
    counter += 1;

    const user = await User.create({
        name: `Test User ${counter}`,
        email: `user${counter}@example.com`,
        // Low cost factor keeps tests fast; the app itself uses 12
        password: await bcrypt.hash(PASSWORD, 4),
        ...overrides
    });

    return {
        user,
        token: signToken(user._id)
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
