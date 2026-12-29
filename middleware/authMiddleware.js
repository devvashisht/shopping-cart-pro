const User = require("../models/User");
const { verifyAccessToken, readAccessToken } = require("../utils/accessToken");
const { isSessionActive } = require("../utils/sessions");

async function authenticateUser(req, res, next) {
    try {
        const token = readAccessToken(req);

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token required"
            });
        }

        const { userId, sessionId } = verifyAccessToken(token);

        // Together, so the extra check adds next to no waiting time
        const [active, user] = await Promise.all([
            isSessionActive(sessionId, userId),
            User.findById(userId).select("_id name email role emailVerifiedAt")
        ]);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User no longer exists"
            });
        }

        // Logged out, here or on another device
        if (!active) {
            return res.status(401).json({
                success: false,
                message: "Your session has ended. Please log in again."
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
