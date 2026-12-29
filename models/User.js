const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        password: {
            type: String,
            required: true,
            select: false
        },

        role: {
            type: String,
            enum: ["customer", "admin"],
            default: "customer"
        },

        // Missing until the user has used the link we emailed. Users from
        // before week 4 have none either.
        emailVerifiedAt: Date,

        // When we last sent that link, to limit how often
        verificationSentAt: Date,

        // The same for the link to choose a new password
        resetSentAt: Date
    },
    {
        timestamps: true
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;
