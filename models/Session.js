// One login on one device. utils/sessions.js is the only code that uses it.

const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema(
    {
        // A random UUID, not an ObjectId: those can be guessed, and it is
        // part of the refresh token
        _id: {
            type: String,
            required: true
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            // To find all of a user's sessions when they log out everywhere
            index: true
        },

        // Hashes only: reading the database must not be enough to log in
        tokenHash: {
            type: String,
            required: true
        },

        // The token that tokenHash replaced, and when
        previousTokenHash: String,
        rotatedAt: Date,

        // A TTL index: MongoDB deletes the document once this time has
        // passed. It looks about once a minute, so code must check it too.
        expiresAt: {
            type: Date,
            required: true,
            expires: 0
        }
    },
    {
        timestamps: true
    }
);

const Session = mongoose.model("Session", sessionSchema);

module.exports = Session;
