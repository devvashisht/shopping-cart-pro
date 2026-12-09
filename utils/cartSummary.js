
const Cart = require("../models/Cart");
const Product = require("../models/Product");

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
    // lean(): plain objects, read-only. Nothing here is saved back, so a
    // request changing the cart at the same time can't be overwritten.
    const cart = await Cart.findOne({ user: userId }).lean();

    if (!cart) {
        return buildCartSummary(null);
    }

    const products = await Product.find({
        _id: { $in: cart.items.map(item => item.product) }
    }).lean();

    const productsById = new Map(products.map(product => [product._id.toString(), product]));

    // Remove references to deleted products. $pull removes just those
    // entries inside MongoDB; saving the whole array would also erase any
    // item added since we read it.
    const deletedIds = cart.items
        .map(item => item.product)
        .filter(id => !productsById.has(id.toString()));

    if (deletedIds.length > 0) {
        await Cart.updateOne(
            { user: userId },
            { $pull: { items: { product: { $in: deletedIds } } } }
        );
    }

    return buildCartSummary({
        items: cart.items.map(item => ({
            product: productsById.get(item.product.toString()) || null,
            quantity: item.quantity
        }))
    });
}

module.exports = {
    buildCartSummary,
    getCartSummary
};
