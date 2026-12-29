const Product = require("../models/Product");
const { recordEvent } = require("../utils/audit");

function notFound(res) {
    return res.status(404).json({
        success: false,
        message: "Product not found"
    });
}

// GET ALL PRODUCTS
async function getProducts(req, res, next) {
    try {
        const products = await Product.find().sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: products.length,
            data: products
        });
    } catch (error) {
        next(error);
    }
}

// GET SINGLE PRODUCT
async function getProduct(req, res, next) {
    try {
        const product = await Product.findById(req.valid.params.id);

        if (!product) {
            return notFound(res);
        }

        res.status(200).json({
            success: true,
            data: product
        });
    } catch (error) {
        next(error);
    }
}

// The next three are for admins only (routes/productRoutes.js). Their input
// was reduced to the known fields by the schema.

// ADD A PRODUCT
async function createProduct(req, res, next) {
    try {
        const product = await Product.create(req.valid.body);

        await recordEvent(req, "product_created", req.user._id, { product: product._id });

        res.status(201).json({
            success: true,
            message: "Product added",
            data: product
        });
    } catch (error) {
        next(error);
    }
}

// CHANGE SOME FIELDS OF A PRODUCT
async function updateProduct(req, res, next) {
    try {
        // One atomic update of only the fields that were sent. Loading the
        // product and saving it back could undo another admin's change.
        const product = await Product.findByIdAndUpdate(
            req.valid.params.id,
            { $set: req.valid.body },
            { returnDocument: "after", runValidators: true }
        );

        if (!product) {
            return notFound(res);
        }

        await recordEvent(req, "product_updated", req.user._id, { product: product._id });

        res.status(200).json({
            success: true,
            message: "Product saved",
            data: product
        });
    } catch (error) {
        next(error);
    }
}

// DELETE A PRODUCT. Carts that hold it drop it the next time they are read
// (utils/cartSummary.js).
async function deleteProduct(req, res, next) {
    try {
        const product = await Product.findByIdAndDelete(req.valid.params.id);

        if (!product) {
            return notFound(res);
        }

        await recordEvent(req, "product_deleted", req.user._id, { product: product._id });

        res.status(200).json({
            success: true,
            message: "Product deleted"
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    getProducts,
    getProduct,
    createProduct,
    updateProduct,
    deleteProduct
};
