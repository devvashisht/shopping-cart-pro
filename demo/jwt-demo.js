
const jwt = require("jsonwebtoken");

const secret = "my-demo-secret-key";

// Create token
const token = jwt.sign(
    {
        userId: "12345",
        role: "customer"
    },
    secret,
    {
        expiresIn: "1h"
    }
);

console.log("Generated Token:");
console.log(token);

// Verify token
try {
    const decoded = jwt.verify(token, secret);

    console.log("Decoded Token:");
    console.log(decoded);
} catch (error) {
    console.log("Invalid Token");
}
