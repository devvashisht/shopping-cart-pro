const express = require("express");

const router = express.Router();

const { getProducts, getProduct } = require("../controllers/productController");
const { validate } = require("../middleware/validate");
const { productParams } = require("../schemas/productSchemas");

// GET all products
router.get("/", getProducts);

// GET one product
router.get("/:id", validate({ params: productParams }), getProduct);

module.exports = router;
