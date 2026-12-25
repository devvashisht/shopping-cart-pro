// How often someone tried to log in with one email since the last successful
// login. utils/loginAttempts.js is the only code that uses it.

const mongoose = require("mongoose");

const loginAttemptsSchema = new mongoose.Schema(
    {
        // A keyed hash of the email. Emails that nobody has are counted too,
        // and what people type there is sometimes their password
        _id: {
            type: String,
            required: true
        },

        count: {
            type: Number,
            required: true
        },

        // Until then the count goes on; with too many attempts, this is when
        // the lock ends. A TTL index: MongoDB deletes the document afterwards.
        // It looks about once a minute, so code must check the time too.
        expiresAt: {
            type: Date,
            required: true,
            expires: 0
        }
    },
    {
        versionKey: false
    }
);

const LoginAttempts = mongoose.model("LoginAttempts", loginAttemptsSchema);

module.exports = LoginAttempts;
