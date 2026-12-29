const express = require("express");

const router = express.Router();

const {
    getProducts,
    getProduct,
    createProduct,
    updateProduct,
    deleteProduct
} = require("../controllers/productController");
const { authenticateUser, authorizeRoles } = require("../middleware/authMiddleware");
const { validate } = require("../middleware/validate");
const {
    productParams,
    createProductBody,
    updateProductBody
} = require("../schemas/productSchemas");

// Who is it (401), may they (403), and only then: is the input right (400)
const adminOnly = [authenticateUser, authorizeRoles("admin")];

// GET all products
router.get("/", getProducts);

// GET one product
router.get("/:id", validate({ params: productParams }), getProduct);

router.post("/", adminOnly, validate({ body: createProductBody }), createProduct);

router.patch(
    "/:id",
    adminOnly,
    validate({ params: productParams, body: updateProductBody }),
    updateProduct
);

router.delete("/:id", adminOnly, validate({ params: productParams }), deleteProduct);

module.exports = router;
