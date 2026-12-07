
const express = require("express");

const router = express.Router();

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

const {
    addToCart,
    updateCartQuantity,
    removeFromCart,
    getCart
} = require("../controllers/cartController");

// All cart routes require authentication
router.use(authenticateUser);

// Get logged-in user's cart
router.get("/", getCart);

// Add product to cart
router.post("/add", addToCart);

// Increase / decrease quantity
router.patch("/items/:productId", updateCartQuantity);

// Remove product from cart
router.delete("/items/:productId", removeFromCart);

module.exports = router;
