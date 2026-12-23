const jwt = require("jsonwebtoken");

const config = require("../config");
const User = require("../models/User");
const { readAuthCookie } = require("../utils/authCookie");

// Browsers send the cookie; other clients send "Authorization: Bearer <token>".
// If the header is there, only the header counts: a client that names a user
// must never act as whoever is in the cookie instead.
function getToken(req) {
    const authHeader = req.headers.authorization;

    if (authHeader !== undefined) {
        return authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : undefined;
    }

    return readAuthCookie(req.headers.cookie);
}

async function authenticateUser(req, res, next) {
    try {
        const token = getToken(req);

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token required"
            });
        }

        // Verify JWT
        const decoded = jwt.verify(token, config.jwt.secret, {
            algorithms: ["HS256"]
        });

        // Find current user
        const user = await User.findById(decoded.sub).select("_id name email role");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User no longer exists"
            });
        }

        // Attach authenticated user to request
        req.user = user;

        next();
    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired token"
            });
        }

        next(error);
    }
}

function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to access this resource"
            });
        }

        next();
    };
}

module.exports = {
    authenticateUser,
    authorizeRoles
};
