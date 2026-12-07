
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const mongoose = require("mongoose");
const { getCartSummary } = require("../utils/cartSummary");

// Push the latest cart to every open tab and device of this user
function emitCartUpdate(req, summary) {
    const io = req.app.get("io");

    if (io) {
        io.to(`user:${req.user._id}`).emit("cart:updated", summary);
    }
}

// ADD PRODUCT TO CART
async function addToCart(req, res, next) {
    try {
        // Express 5 leaves req.body undefined when no JSON body is sent
        const { productId, quantity: requestedQuantity } = req.body || {};

        const quantity = requestedQuantity === undefined
            ? 1
            : requestedQuantity;

        if (
            typeof quantity !== "number" ||
            !Number.isInteger(quantity) ||
            quantity < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Quantity must be a positive whole number"
            });
        }

        if (
            typeof productId !== "string" ||
            !/^[a-fA-F0-9]{24}$/.test(productId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            });
        }

        // Find product
        const product = await Product.findById(productId);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        // Check stock
        if (product.stock < quantity) {
            return res.status(400).json({
                success: false,
                message: "Insufficient product stock"
            });
        }

        // Find user's cart or create one
        let cart = await Cart.findOne({
            user: req.user._id
        });

        if (!cart) {
            cart = new Cart({
                user: req.user._id,
                items: []
            });
        }

        // Check if product already exists
        const existingItem = cart.items.find(
            item => item.product.toString() === productId
        );

        if (existingItem) {
            if (existingItem.quantity + quantity > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: "Requested quantity exceeds available stock"
                });
            }

            existingItem.quantity += quantity;

        } else {
            cart.items.push({
                product: product._id,
                quantity
            });
        }

        await cart.save();

        const summary = await getCartSummary(req.user._id);

        emitCartUpdate(req, summary);

        res.status(200).json({
            success: true,
            message: "Product added to cart",
            data: summary
        });

    } catch (error) {
        next(error);
    }
}




// INCREASE / DECREASE QUANTITY
async function updateCartQuantity(req, res, next) {
    try {
        const { action } = req.body || {};
        const { productId } = req.params;

        if (!["increase", "decrease"].includes(action)) {
            return res.status(400).json({
                success: false,
                message: "Action must be increase or decrease"
            });
        }

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            });
        }

        const cart = await Cart.findOne({
            user: req.user._id
        });

        if (!cart) {
            return res.status(404).json({
                success: false,
                message: "Cart not found"
            });
        }

        const item = cart.items.find(
            item => item.product.toString() === productId
        );

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Product not found in cart"
            });
        }

        if (action === "increase") {
            const product = await Product.findById(productId);

            if (!product) {
                return res.status(404).json({
                    success: false,
                    message: "Product no longer exists"
                });
            }

            if (item.quantity + 1 > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: "Maximum available stock reached"
                });
            }

            item.quantity += 1;

        } else {
            item.quantity -= 1;

            if (item.quantity === 0) {
                cart.items = cart.items.filter(
                    cartItem =>
                        cartItem.product.toString() !== productId
                );
            }
        }

        await cart.save();

        const summary = await getCartSummary(req.user._id);

        emitCartUpdate(req, summary);

        res.status(200).json({
            success: true,
            message: "Cart quantity updated",
            data: summary
        });

    } catch (error) {
        next(error);
    }
}


async function removeFromCart(req, res, next) {
    try {
        const { productId } = req.params;

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            });
        }

        const cart = await Cart.findOne({
            user: req.user._id
        });

        if (!cart) {
            return res.status(404).json({
                success: false,
                message: "Cart not found"
            });
        }

        const itemExists = cart.items.some(
            item => item.product.toString() === productId
        );

        if (!itemExists) {
            return res.status(404).json({
                success: false,
                message: "Product not found in cart"
            });
        }

        cart.items = cart.items.filter(
            item => item.product.toString() !== productId
        );

        await cart.save();

        const summary = await getCartSummary(req.user._id);

        emitCartUpdate(req, summary);

        res.status(200).json({
            success: true,
            message: "Product removed from cart",
            data: summary
        });

    } catch (error) {
        next(error);
    }
}

async function getCart(req, res, next) {
    try {
        const summary = await getCartSummary(req.user._id);

        res.status(200).json({
            success: true,
            data: summary
        });

    } catch (error) {
        next(error);
    }
}



module.exports = {
    addToCart,
    updateCartQuantity,
    removeFromCart,
    getCart
};

