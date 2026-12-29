// Confirming that an email address belongs to the user who registered it

const User = require("../models/User");
const config = require("../config");
const { recordEvent } = require("../utils/audit");
const { createEmailToken, takeEmailToken, deleteEmailTokens } = require("../utils/emailTokens");
const { sendMail } = require("../utils/mailer");

const PURPOSE = "verify_email";
const LINK_MS = 24 * 60 * 60 * 1000;

// Between two emails to the same user. Anyone can register someone else's
// address, and must not be able to flood that inbox.
const RESEND_MS = 5 * 60 * 1000;

// Returns whether it worked, and never throws: a user whose email couldn't
// be sent is registered all the same. The caller has set verificationSentAt.
async function sendVerificationEmail(req, user) {
    try {
        const token = await createEmailToken(user._id, PURPOSE, LINK_MS);

        // The address comes from our settings, never from the request's Host
        // header, which an attacker can set. The token is after the #:
        // browsers don't send that part, so it stays out of every server log.
        const link = `${config.appUrl}/verify-email#token=${token}`;

        // Without the user's name: whoever registers a stranger's address
        // could write that stranger a message in it
        await sendMail({
            to: user.email,
            subject: "Please confirm your email address",
            text: `Someone registered at My Shopping Store with this email address.

If it was you, open this link and press the button to confirm it:

${link}

The link works once, for 24 hours. If it wasn't you, ignore this email.`
        });

        return true;
    } catch (err) {
        req.log.error({ err, userId: user._id }, "Unable to send the verification email");
        // So the user can ask for another one at once
        await User.updateOne({ _id: user._id }, { $unset: { verificationSentAt: 1 } }).catch(
            (dbError) => req.log.error({ err: dbError }, "Unable to allow another email")
        );

        return false;
    }
}

// The user has used a link that we sent to their address
async function confirmAddress(req, userId) {
    await User.updateOne({ _id: userId }, { $set: { emailVerifiedAt: new Date() } });
    await deleteEmailTokens(userId, PURPOSE);
    await recordEvent(req, "email_verified", userId);
}

// The button on /verify-email. Needs no login: people often open the link on
// another device than the one they registered on.
async function verifyEmail(req, res, next) {
    try {
        const userId = await takeEmailToken(req.valid.body.token, PURPOSE);

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "This link is invalid, expired or already used."
            });
        }

        await confirmAddress(req, userId);

        res.status(200).json({
            success: true,
            message: "Your email address is confirmed",
            user: { id: userId }
        });
    } catch (error) {
        next(error);
    }
}

async function resendVerification(req, res, next) {
    try {
        if (req.user.emailVerifiedAt) {
            return res.status(200).json({
                success: true,
                message: "Your email address is already confirmed",
                user: { id: req.user._id, emailVerified: true }
            });
        }

        // Check and set in one step: of several requests at the same moment,
        // exactly one matches
        const now = Date.now();
        const user = await User.findOneAndUpdate(
            {
                _id: req.user._id,
                $or: [
                    { verificationSentAt: null },
                    { verificationSentAt: { $lte: new Date(now - RESEND_MS) } }
                ]
            },
            { $set: { verificationSentAt: new Date(now) } }
        );

        if (!user) {
            return res.status(429).json({
                success: false,
                message:
                    "We sent you an email in the last 5 minutes. Please look in your inbox and spam folder first."
            });
        }

        if (!(await sendVerificationEmail(req, user))) {
            return res.status(503).json({
                success: false,
                message: "Unable to send the email right now. Please try again later."
            });
        }

        res.status(200).json({
            success: true,
            message: "Email sent. Please look in your inbox.",
            user: { id: user._id, emailVerified: false }
        });
    } catch (error) {
        next(error);
    }
}

module.exports = { sendVerificationEmail, confirmAddress, verifyEmail, resendVerification };
