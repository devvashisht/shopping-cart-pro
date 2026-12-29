// One sensitive action: who did what, when, and from where. Events are only
// ever added, by utils/audit.js. Never put a password, a token or anything
// the user typed in here.

const mongoose = require("mongoose");

const ACTIONS = [
    "register",
    // Used the link we sent to the address
    "email_verified",
    "login",
    "login_failed",
    // Too many wrong passwords in a row
    "account_locked",
    // Asked for a link to choose a new password, and used it
    "password_reset_requested",
    "password_reset",
    "logout",
    "logout_all",
    // A used refresh token came back: someone has a copy
    "token_reuse",
    // With makeAdmin.js on the server
    "admin_granted",
    "admin_removed",
    // By an admin
    "product_created",
    "product_updated",
    "product_deleted"
];

const KEEP_SECONDS = 90 * 24 * 60 * 60;

const auditEventSchema = new mongoose.Schema(
    {
        action: {
            type: String,
            enum: ACTIONS,
            required: true
        },

        // Whose account it is about, or which admin changed a product. Missing
        // when nobody has the email that was typed at login
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User"
        },

        // Only for the product_ actions. The product may be deleted since.
        product: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product"
        },

        ip: String,

        // The same ID as in the server log and the X-Request-Id header
        requestId: String,

        // A TTL index: MongoDB deletes the event after 90 days. IP addresses
        // are personal data, so they shouldn't be kept forever.
        createdAt: {
            type: Date,
            default: Date.now,
            expires: KEEP_SECONDS
        }
    },
    {
        versionKey: false
    }
);

// For "what happened on this account?", newest first
auditEventSchema.index({ user: 1, createdAt: -1 });

const AuditEvent = mongoose.model("AuditEvent", auditEventSchema);

module.exports = AuditEvent;
