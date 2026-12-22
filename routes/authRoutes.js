const express = require("express");

const router = express.Router();

const { registerUser, loginUser } = require("../controllers/authController");
const { validate } = require("../middleware/validate");
const { registerBody, loginBody } = require("../schemas/authSchemas");

// Registration
router.post("/register", validate({ body: registerBody }), registerUser);

// Login
router.post("/login", validate({ body: loginBody }), loginUser);

module.exports = router;
