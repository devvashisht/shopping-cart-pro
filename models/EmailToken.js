// A link we emailed to a user. utils/emailTokens.js is the only code that
// uses it.

const mongoose = require("mongoose");

const emailTokenSchema = new mongoose.Schema(
    {
        // A hash of the token: reading the database must not be enough to
        // use someone's link
        _id: {
            type: String,
            required: true
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        // What the link may be used for, and nothing else
        purpose: {
            type: String,
            enum: ["verify_email", "reset_password"],
            required: true
        },

        // A TTL index: MongoDB deletes the document once this time has
        // passed. It looks about once a minute, so code must check it too.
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

const EmailToken = mongoose.model("EmailToken", emailTokenSchema);

module.exports = EmailToken;
