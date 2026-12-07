
const Product = require("../models/Product");

// GET ALL PRODUCTS
async function getProducts(req, res, next) {
    try {
        const products = await Product.find()
            .sort({ createdAt: -1 });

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
        const product = await Product.findById(
            req.params.id
        );

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.status(200).json({
            success: true,
            data: product
        });

    } catch (error) {
        if (error.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            });
        }

        next(error);
    }
}

module.exports = {
    getProducts,
    getProduct
};
