const mongoose = require("mongoose");

const User = require("../models/User");
const bcrypt = require("bcrypt");
const { signAccessToken, verifyAccessToken, readAccessToken } = require("../utils/accessToken");
const {
    createSession,
    refreshSession,
    endSession,
    endSessionById,
    endAllSessions
} = require("../utils/sessions");
const {
    setAuthCookie,
    setRefreshCookie,
    clearAuthCookies,
    readRefreshCookie
} = require("../utils/authCookie");
const { recordEvent } = require("../utils/audit");
const { sendVerificationEmail } = require("./emailController");
const { startAttempt, clearAttempts } = require("../utils/loginAttempts");

// How slow a password check is. One more doubles the time.
const BCRYPT_ROUNDS = 12;

// Checked when nobody has the email, so the answer takes as long as for a
// wrong password and doesn't reveal who has an account. It is the hash of a
// random value nobody knows, with the same number of rounds.
const NOBODYS_HASH = "$2b$12$j7yxh7NsDjsSGku.w.kEoOGRz/O.om7SVm4THsbfGfXlrUNKOrEj6";

// What pages may know about the user. They keep it in localStorage.
const describeUser = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt)
});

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
        const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

        // Create user
        const user = await User.create({
            name,
            email,
            password: hashedPassword,
            verificationSentAt: new Date()
        });

        await recordEvent(req, "register", user._id);
        await sendVerificationEmail(req, user);

        res.status(201).json({
            success: true,
            message: "Registration successful",
            user: describeUser(user)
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

        const attempt = await startAttempt(email);

        // The same for emails that nobody has, like every answer here
        if (!attempt.allowed) {
            const minutes = Math.ceil(attempt.retryAfterSeconds / 60);

            return res
                .status(429)
                .set("Retry-After", String(attempt.retryAfterSeconds))
                .json({
                    success: false,
                    message: `Too many failed logins for this email. Please try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
                });
        }

        // Find user and explicitly include password. The schema makes email a
        // string; sanitizeFilter is the backstop (see registerUser)
        const user = await User.findOne(mongoose.sanitizeFilter({ email })).select("+password");

        // Compare password
        const isPasswordValid = await bcrypt.compare(password, user?.password ?? NOBODYS_HASH);

        if (!user || !isPasswordValid) {
            // Without a user, the typed email isn't recorded either: people
            // sometimes type their password there
            await recordEvent(req, "login_failed", user?._id);

            if (attempt.last && user) {
                await recordEvent(req, "account_locked", user._id);
            }

            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        await clearAttempts(email);
        const session = await createSession(user._id);

        // In cookies, not in the body: page scripts must never see the tokens
        setAuthCookie(res, signAccessToken(user._id, session.sessionId));
        setRefreshCookie(res, session.refreshToken, session.expiresAt);

        await recordEvent(req, "login", user._id);

        res.status(200).json({
            success: true,
            message: "Login successful",
            user: describeUser(user)
        });
    } catch (error) {
        next(error);
    }
}

// Closes the live connections that belong to an ended login: one session's,
// or all of a user's. The rooms are joined in socket.js.
function closeSockets(req, room) {
    req.app.get("io")?.in(room).disconnectSockets(true);
}

// Swaps the refresh token for a new pair. Pages call this by themselves when
// the access token has expired (public/js/session.js).
async function refreshLogin(req, res, next) {
    try {
        const session = await refreshSession(readRefreshCookie(req.headers.cookie));
        const user = session?.userId && (await User.exists({ _id: session.userId }));

        if (!user) {
            // A used token came back: the thief's connections must close too
            if (session?.ended) {
                closeSockets(req, `session:${session.ended.sessionId}`);
                await recordEvent(req, "token_reuse", session.ended.userId);
            }

            // A deleted user's session has no use any more
            await endSession(session?.refreshToken);
            clearAuthCookies(res);

            return res.status(401).json({
                success: false,
                message: "Your session has ended. Please log in again."
            });
        }

        setAuthCookie(res, signAccessToken(user._id, session.sessionId));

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

// The session named by the request's access token, if that is valid
function sessionIdFrom(req) {
    try {
        return verifyAccessToken(readAccessToken(req)).sessionId;
    } catch {
        return undefined;
    }
}

// Ends the session, which cancels its access tokens too, and deletes the
// cookies; a script can't delete them, because they are httpOnly. Needs no
// login: an expired session must be able to log out too. Either token will
// do: the access token may have expired, and API clients have no other.
async function logoutUser(req, res, next) {
    try {
        // Usually both tokens name the same session, and the second call finds
        // nothing left to end
        const ended = [
            await endSession(readRefreshCookie(req.headers.cookie)),
            await endSessionById(sessionIdFrom(req))
        ];

        for (const session of ended.filter(Boolean)) {
            closeSockets(req, `session:${session.sessionId}`);
            await recordEvent(req, "logout", session.userId);
        }

        clearAuthCookies(res);

        res.status(200).json({
            success: true,
            message: "Logged out"
        });
    } catch (error) {
        next(error);
    }
}

// Every device of the user, this one included. For a lost phone, or a login
// left open on someone else's computer.
async function logoutEverywhere(req, res, next) {
    try {
        await endAllSessions(req.user._id);
        closeSockets(req, `user:${req.user._id}`);
        await recordEvent(req, "logout_all", req.user._id);
        clearAuthCookies(res);

        res.status(200).json({
            success: true,
            message: "Logged out on all devices"
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    registerUser,
    loginUser,
    refreshLogin,
    logoutUser,
    logoutEverywhere
};
