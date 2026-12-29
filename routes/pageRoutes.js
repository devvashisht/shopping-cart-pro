const express = require("express");
const router = express.Router();

const Product = require("../models/Product");

// Product listing page
router.get("/products", async (req, res, next) => {
    try {
        const products = await Product.find().sort({ createdAt: -1 });

        res.render("products/index", {
            title: "Our Products",
            products
        });
    } catch (error) {
        next(error);
    }
});
// SHOPPING CART PAGE
router.get("/cart", (req, res) => {
    res.render("cart/index", {
        title: "My Shopping Cart"
    });
});
// LOGIN PAGE
router.get("/login", (req, res) => {
    res.render("login", {
        title: "Login"
    });
});

// REGISTRATION PAGE
router.get("/register", (req, res) => {
    res.render("register", {
        title: "Create Account"
    });
});

// The link in the email that asks to confirm the address
router.get("/verify-email", (req, res) => {
    res.render("verify-email", {
        title: "Confirm Your Email"
    });
});

// FORGOTTEN PASSWORD: asking for a link
router.get("/forgot-password", (req, res) => {
    res.render("forgot-password", {
        title: "Forgot Your Password?"
    });
});

// The link in the email that lets the user choose a new password
router.get("/reset-password", (req, res) => {
    res.render("reset-password", {
        title: "Choose a New Password"
    });
});

// ADMIN: MANAGE PRODUCTS. Anyone can open it, so it contains no data; the API
// checks the role on every change.
router.get("/admin/products", (req, res) => {
    res.render("admin/products", {
        title: "Manage Products"
    });
});

module.exports = router;
