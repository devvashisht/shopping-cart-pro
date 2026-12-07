
const express = require("express");

const router = express.Router();

const {
    authenticateUser,
    authorizeRoles
} = require("../middleware/authMiddleware");

// Protected profile route
router.get("/profile", authenticateUser, (req, res) => {

    res.status(200).json({
        success: true,
        message: "Profile fetched successfully",
        user: req.user
    });

});
router.get(
    "/admin",
    authenticateUser,
    authorizeRoles("admin"),
    (req, res) => {
        res.json({
            message: "Welcome Admin"
        });
    }
);
module.exports = router;
