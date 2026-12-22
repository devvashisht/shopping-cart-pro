const express = require("express");

const router = express.Router();

const { authenticateUser } = require("../middleware/authMiddleware");
const { validate } = require("../middleware/validate");
const { addToCartBody, cartItemParams, updateCartBody } = require("../schemas/cartSchemas");

const {
    addToCart,
    updateCartQuantity,
    removeFromCart,
    getCart
} = require("../controllers/cartController");

// All cart routes require authentication, checked before validation
router.use(authenticateUser);

// Get logged-in user's cart
router.get("/", getCart);

// Add product to cart
router.post("/add", validate({ body: addToCartBody }), addToCart);

// Increase / decrease quantity
router.patch(
    "/items/:productId",
    validate({ params: cartItemParams, body: updateCartBody }),
    updateCartQuantity
);

// Remove product from cart
router.delete("/items/:productId", validate({ params: cartItemParams }), removeFromCart);

module.exports = router;
