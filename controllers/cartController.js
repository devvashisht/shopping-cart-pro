
// Cart changes are single, conditional MongoDB updates, never "read the
// cart, change it in JavaScript, save it back". With read-modify-save, two
// requests at the same time both read the old cart and the second save
// overwrites the first (a lost update) or fails with a VersionError.
//
// MongoDB applies one update to one document atomically: the condition in
// the filter (e.g. "quantity is below stock") and the change ($inc, $push,
// $pull) happen together, with nothing in between. If the filter no longer
// matches, nothing changes and matchedCount is 0; we then read the cart
// only to pick the right error message.

const Cart = require("../models/Cart");
const Product = require("../models/Product");
const mongoose = require("mongoose");
const { getCartSummary } = require("../utils/cartSummary");

// A conditional update can miss because another request changed the cart
// between two of our steps; a few retries are plenty
const MAX_ATTEMPTS = 3;

// Push the latest cart to every open tab and device of this user
function emitCartUpdate(req, summary) {
    const io = req.app.get("io");

    if (io) {
        io.to(`user:${req.user._id}`).emit("cart:updated", summary);
    }
}

async function sendCart(req, res, message) {
    const summary = await getCartSummary(req.user._id);

    emitCartUpdate(req, summary);

    res.status(200).json({
        success: true,
        message,
        data: summary
    });
}

function fail(res, status, message) {
    return res.status(status).json({ success: false, message });
}

// Filter for "this user's cart, with this product in it (matching extra
// conditions such as a quantity range)". $elemMatch makes all conditions
// apply to the same item; "items.$" in the update then refers to that item.
function cartWithItem(userId, productId, conditions = {}) {
    return {
        user: userId,
        items: { $elemMatch: { product: productId, ...conditions } }
    };
}

// Create the user's empty cart unless it exists. An upsert on the unique
// "user" field is safe to run twice at once: if a parallel request inserts
// first, MongoDB reports a duplicate key, and the cart exists either way.
async function ensureCart(userId) {
    try {
        await Cart.updateOne(
            { user: userId },
            { $setOnInsert: { items: [] } },
            { upsert: true }
        );
    } catch (error) {
        if (error.code !== 11000) {
            throw error;
        }
    }
}

// Add `quantity` of a product without going over `stock`. Returns false
// when the product is already in the cart and adding would exceed stock.
async function addItem(userId, productId, quantity, stock) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        // Already in the cart: increase it, if the result stays within stock
        const increased = await Cart.updateOne(
            cartWithItem(userId, productId, { quantity: { $lte: stock - quantity } }),
            { $inc: { "items.$.quantity": quantity } }
        );

        if (increased.matchedCount === 1) {
            return true;
        }

        // Not in the cart: append it, if it's still not there
        const appended = await Cart.updateOne(
            { user: userId, "items.product": { $ne: productId } },
            { $push: { items: { product: productId, quantity } } }
        );

        if (appended.matchedCount === 1) {
            return true;
        }

        // Neither matched: the item is in the cart and adding would exceed
        // stock, or a parallel request appended it between our two updates.
        // The next attempt tells them apart.
    }

    return false;
}

// Decrease by one; at quantity 1 remove the item instead. Returns false if
// the item isn't in the cart.
async function decreaseItem(userId, productId) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const decreased = await Cart.updateOne(
            cartWithItem(userId, productId, { quantity: { $gt: 1 } }),
            { $inc: { "items.$.quantity": -1 } }
        );

        if (decreased.matchedCount === 1) {
            return true;
        }

        // Only remove it if the quantity is still exactly 1
        const removed = await Cart.updateOne(
            cartWithItem(userId, productId, { quantity: 1 }),
            { $pull: { items: { product: productId } } }
        );

        if (removed.matchedCount === 1) {
            return true;
        }

        // Neither matched: the item is gone, or its quantity changed
        // between our two updates (then try again)
        if (!(await Cart.exists({ user: userId, "items.product": productId }))) {
            return false;
        }
    }

    return false;
}

// After an update matched nothing: say why, with the same messages and
// order of checks as before
async function cartItemProblem(userId, productId) {
    const cart = await Cart.findOne({ user: userId }).lean();

    if (!cart) {
        return "Cart not found";
    }

    if (!cart.items.some(item => item.product.equals(productId))) {
        return "Product not found in cart";
    }

    return null;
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
            return fail(res, 400, "Quantity must be a positive whole number");
        }

        if (
            typeof productId !== "string" ||
            !/^[a-fA-F0-9]{24}$/.test(productId)
        ) {
            return fail(res, 400, "Invalid product ID");
        }

        const product = await Product.findById(productId).select("stock").lean();

        if (!product) {
            return fail(res, 404, "Product not found");
        }

        if (product.stock < quantity) {
            return fail(res, 400, "Insufficient product stock");
        }

        await ensureCart(req.user._id);

        const added = await addItem(req.user._id, product._id, quantity, product.stock);

        if (!added) {
            return fail(res, 400, "Requested quantity exceeds available stock");
        }

        await sendCart(req, res, "Product added to cart");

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
            return fail(res, 400, "Action must be increase or decrease");
        }

        if (!mongoose.isValidObjectId(productId)) {
            return fail(res, 400, "Invalid product ID");
        }

        const objectId = new mongoose.Types.ObjectId(productId);
        let product = null;
        let changed;

        if (action === "increase") {
            product = await Product.findById(objectId).select("stock").lean();

            // Only while the quantity is below stock
            changed = product !== null && (await Cart.updateOne(
                cartWithItem(req.user._id, objectId, { quantity: { $lt: product.stock } }),
                { $inc: { "items.$.quantity": 1 } }
            )).matchedCount === 1;
        } else {
            changed = await decreaseItem(req.user._id, objectId);
        }

        if (!changed) {
            const problem = await cartItemProblem(req.user._id, objectId);

            if (problem) {
                return fail(res, 404, problem);
            }

            // The item is there, but other requests kept changing it
            // during every attempt (very rare)
            if (action === "decrease") {
                return fail(res, 409, "The cart changed at the same time. Please try again.");
            }

            if (!product) {
                return fail(res, 404, "Product no longer exists");
            }

            return fail(res, 400, "Maximum available stock reached");
        }

        await sendCart(req, res, "Cart quantity updated");

    } catch (error) {
        next(error);
    }
}

async function removeFromCart(req, res, next) {
    try {
        const { productId } = req.params;

        if (!mongoose.isValidObjectId(productId)) {
            return fail(res, 400, "Invalid product ID");
        }

        const objectId = new mongoose.Types.ObjectId(productId);

        const removed = await Cart.updateOne(
            cartWithItem(req.user._id, objectId),
            { $pull: { items: { product: objectId } } }
        );

        if (removed.matchedCount === 0) {
            return fail(res, 404, await cartItemProblem(req.user._id, objectId));
        }

        await sendCart(req, res, "Product removed from cart");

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
