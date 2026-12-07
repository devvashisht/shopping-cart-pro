
const Cart = require("../models/Cart");

// Shape returned by every cart endpoint and sent in the "cart:updated" socket event
function buildCartSummary(cart) {
    const items = (cart ? cart.items : [])
        .filter(item => item.product)
        .map(item => ({
            product: item.product,
            quantity: item.quantity,
            subtotal: item.product.price * item.quantity
        }));

    const totalItems = items.reduce(
        (total, item) => total + item.quantity,
        0
    );

    const totalPrice = items.reduce(
        (total, item) => total + item.subtotal,
        0
    );

    return {
        items,
        totalItems,
        totalPrice
    };
}

// Load a user's cart with product details and build its summary
async function getCartSummary(userId) {
    const cart = await Cart.findOne({
        user: userId
    }).populate("items.product");

    if (!cart) {
        return buildCartSummary(null);
    }

    // Remove references to deleted products
    const validItems = cart.items.filter(
        item => item.product !== null
    );

    if (validItems.length !== cart.items.length) {
        cart.items = validItems;
        await cart.save();
    }

    return buildCartSummary(cart);
}

module.exports = {
    buildCartSummary,
    getCartSummary
};
