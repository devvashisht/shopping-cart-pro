const mongoose = require("mongoose");

const User = require("../models/User");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const config = require("../config");
const { createSession, refreshSession, endSession } = require("../utils/sessions");
const {
    setAuthCookie,
    setRefreshCookie,
    clearAuthCookies,
    readRefreshCookie
} = require("../utils/authCookie");

function signAccessToken(userId) {
    return jwt.sign({}, config.jwt.secret, {
        subject: userId.toString(),
        expiresIn: config.jwt.expiresIn,
        algorithm: "HS256"
    });
}

// REGISTER USER
async function registerUser(req, res, next) {
    try {
        const { name, email, password } = req.valid.body;

        // Check if user already exists. sanitizeFilter is a backstop: if the
        // route's schema were ever removed, an operator object would become
        // a plain value ({ $eq: ... }) instead of matching other users.
        const existingUser = await User.findOne(mongoose.sanitizeFilter({ email }));

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        // Create user
        const user = await User.create({
            name,
            email,
            password: hashedPassword
        });

        res.status(201).json({
            success: true,
            message: "Registration successful",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        next(error);
    }
}

async function loginUser(req, res, next) {
    try {
        const { email, password } = req.valid.body;

        // Find user and explicitly include password. The schema makes email a
        // string; sanitizeFilter is the backstop (see registerUser)
        const user = await User.findOne(mongoose.sanitizeFilter({ email })).select("+password");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        // Compare password
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const session = await createSession(user._id);

        // In cookies, not in the body: page scripts must never see the tokens
        setAuthCookie(res, signAccessToken(user._id));
        setRefreshCookie(res, session.refreshToken, session.expiresAt);

        res.status(200).json({
            success: true,
            message: "Login successful",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        next(error);
    }
}

// Swaps the refresh token for a new pair. Pages call this by themselves when
// the access token has expired (public/js/session.js).
async function refreshLogin(req, res, next) {
    try {
        const session = await refreshSession(readRefreshCookie(req.headers.cookie));
        const user = session && (await User.exists({ _id: session.userId }));

        if (!user) {
            // A deleted user's session has no use any more
            await endSession(session?.refreshToken);
            clearAuthCookies(res);

            return res.status(401).json({
                success: false,
                message: "Your session has ended. Please log in again."
            });
        }

        setAuthCookie(res, signAccessToken(user._id));

        // Missing when another tab refreshed at the same moment: that tab's
        // answer sets the cookie
        if (session.refreshToken) {
            setRefreshCookie(res, session.refreshToken, session.expiresAt);
        }

        res.status(200).json({
            success: true,
            message: "Login renewed"
        });
    } catch (error) {
        next(error);
    }
}

// Ends the session and deletes the cookies; a script can't delete them,
// because they are httpOnly. Needs no login: an expired session must be able
// to log out too. A copied access token still works until it expires.
async function logoutUser(req, res, next) {
    try {
        await endSession(readRefreshCookie(req.headers.cookie));
        clearAuthCookies(res);

        res.status(200).json({
            success: true,
            message: "Logged out"
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    registerUser,
    loginUser,
    refreshLogin,
    logoutUser
};
