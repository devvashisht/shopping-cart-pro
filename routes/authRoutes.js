const express = require("express");

const router = express.Router();

const {
    registerUser,
    loginUser,
    refreshLogin,
    logoutUser,
    logoutEverywhere
} = require("../controllers/authController");
const { verifyEmail, resendVerification } = require("../controllers/emailController");
const { authenticateUser } = require("../middleware/authMiddleware");
const { validate } = require("../middleware/validate");
const { registerBody, loginBody, verifyEmailBody } = require("../schemas/authSchemas");

// Registration
router.post("/register", validate({ body: registerBody }), registerUser);

// Login
router.post("/login", validate({ body: loginBody }), loginUser);

// Confirming the email address: the link's token, and a new link
router.post("/verify-email", validate({ body: verifyEmailBody }), verifyEmail);
router.post("/verify-email/resend", authenticateUser, resendVerification);

// New access token, with the refresh_token cookie
router.post("/refresh", refreshLogin);

// Logout
router.post("/logout", logoutUser);
router.post("/logout-all", authenticateUser, logoutEverywhere);

module.exports = router;
