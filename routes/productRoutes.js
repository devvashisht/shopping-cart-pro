
const express = require("express");

const router = express.Router();

const {
    getProducts,
    getProduct
} = require("../controllers/productController");

// GET all products
router.get("/", getProducts);

// GET one product
router.get("/:id", getProduct);

module.exports = router;
