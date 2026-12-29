const { z } = require("zod");

const { text } = require("./common");

// bcrypt reads only the first 72 bytes of a password and ignores the rest
const BCRYPT_MAX_BYTES = 72;

// Trimmed and lowercased first, so the rules see what will be stored
const email = text("Email").trim().toLowerCase().min(1, "Email is required");

// The rules for choosing a password. Never trimmed: spaces are a legitimate
// part of one.
const newPassword = text("Password")
    .min(8, "Password must contain at least 8 characters")
    .refine(
        (value) => Buffer.byteLength(value) <= BCRYPT_MAX_BYTES,
        `Password is too long (${BCRYPT_MAX_BYTES} bytes at most)`
    );

// From a link in an email
const token = text("Token").min(1, "Token is required").max(100, "Token is too long");

const registerBody = z.object({
    name: text("Name").trim().min(1, "Name is required"),

    email: email.regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email"),

    password: newPassword
});

// Only presence: the password rules apply when choosing one. If they change,
// people with an older password must still be able to log in.
const loginBody = z.object({
    email,
    password: text("Password").min(1, "Password is required")
});

const verifyEmailBody = z.object({ token });

const forgotPasswordBody = z.object({ email });

const resetPasswordBody = z.object({ token, password: newPassword });

module.exports = {
    registerBody,
    loginBody,
    verifyEmailBody,
    forgotPasswordBody,
    resetPasswordBody
};
