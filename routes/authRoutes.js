const express = require("express");

const router = express.Router();

const {
    registerUser,
    loginUser,
    refreshLogin,
    logoutUser
} = require("../controllers/authController");
const { validate } = require("../middleware/validate");
const { registerBody, loginBody } = require("../schemas/authSchemas");

// Registration
router.post("/register", validate({ body: registerBody }), registerUser);

// Login
router.post("/login", validate({ body: loginBody }), loginUser);

// New access token, with the refresh_token cookie
router.post("/refresh", refreshLogin);

// Logout
router.post("/logout", logoutUser);

module.exports = router;
