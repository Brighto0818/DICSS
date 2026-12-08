const express = require("express");

const router = express.Router();

// Health check endpoint
router.get("/", (req, res) => {
    res.json({
        system: "D.light Intelligent Customer Support System",
        status: "Healthy",
        message: "All systems are operational"
    });
});

module.exports = router;