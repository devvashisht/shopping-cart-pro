// Getting back in after forgetting the password, with a link sent by email

const mongoose = require("mongoose");

const User = require("../models/User");
const config = require("../config");
const { recordEvent } = require("../utils/audit");
const { runInBackground } = require("../utils/background");
const { closeSockets } = require("../utils/closeSockets");
const { createEmailToken, takeEmailToken, deleteEmailTokens } = require("../utils/emailTokens");
const { clearAttempts } = require("../utils/loginAttempts");
const { sendMail } = require("../utils/mailer");
const { hashPassword } = require("../utils/passwords");
const { endAllSessions } = require("../utils/sessions");
const { confirmAddress } = require("./emailController");

const PURPOSE = "reset_password";

// Shorter than for confirming an address: this link opens the account
const LINK_MS = 30 * 60 * 1000;

// Between two emails to the same user. Anyone can ask for a link for anyone,
// and must not be able to flood that inbox.
const RESEND_MS = 5 * 60 * 1000;

// Answers before looking for the user. Finding one and sending an email takes
// time, so waiting for it would tell who has an account; so would an error
// message when the email can't be sent.
function forgotPassword(req, res) {
    const { email } = req.valid.body;

    res.status(200).json({
        success: true,
        message:
            "If there is an account with this email, you'll get a link in a few minutes. Please look in your spam folder too."
    });

    runInBackground(req.log, "password reset email", () => sendResetLink(req, email));
}

async function sendResetLink(req, email) {
    // Check and set in one step: of several requests at the same moment,
    // exactly one matches. sanitizeFilter is a backstop, as in login.
    const now = Date.now();
    const user = await User.findOneAndUpdate(
        {
            ...mongoose.sanitizeFilter({ email }),
            $or: [{ resetSentAt: null }, { resetSentAt: { $lte: new Date(now - RESEND_MS) } }]
        },
        { $set: { resetSentAt: new Date(now) } }
    );

    // Nobody has this email, or they got a link in the last 5 minutes
    if (!user) {
        return;
    }

    try {
        const token = await createEmailToken(user._id, PURPOSE, LINK_MS);

        // As in emailController.js: the host comes from our settings, the
        // token is after the #, and nothing in the text was typed by a user
        const link = `${config.appUrl}/reset-password#token=${token}`;

        await sendMail({
            to: user.email,
            subject: "Choose a new password",
            text: `Someone asked for a new password for your account at My Shopping Store.

If it was you, open this link to choose one:

${link}

The link works once, for 30 minutes. If it wasn't you, ignore this email: your password stays the same.`
        });
    } catch (err) {
        // So the user can ask for another one at once
        await User.updateOne({ _id: user._id }, { $unset: { resetSentAt: 1 } });
        throw err;
    }

    await recordEvent(req, "password_reset_requested", user._id);
}

// The form on /reset-password. The token proves that the user can read the
// account's email, so no login or old password is needed.
async function resetPassword(req, res, next) {
    try {
        const { token, password } = req.valid.body;

        // Before the slow hashing, so a wrong token costs the server little
        const userId = await takeEmailToken(token, PURPOSE);
        const user =
            userId &&
            (await User.findByIdAndUpdate(userId, {
                $set: { password: await hashPassword(password) },
                $unset: { resetSentAt: 1 }
            }));

        if (!user) {
            return res.status(400).json({
                success: false,
                message: "This link is invalid, expired or already used."
            });
        }

        // After the new password is saved: loginUser relies on that order.
        // Whoever knew the old password may be logged in.
        await endAllSessions(userId);
        closeSockets(req, `user:${userId}`);

        await recordEvent(req, "password_reset", userId);
        await deleteEmailTokens(userId, PURPOSE);
        await clearAttempts(user.email);

        // The link was in the user's inbox, which is all that confirming proves
        if (!user.emailVerifiedAt) {
            await confirmAddress(req, userId);
        }

        res.status(200).json({
            success: true,
            message: "Your password is changed. Please log in with it.",
            user: { id: userId }
        });
    } catch (error) {
        next(error);
    }
}

module.exports = { forgotPassword, resetPassword };
