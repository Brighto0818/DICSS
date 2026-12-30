const express = require("express");

const pool = require("../config/database");

const router = express.Router();

// Health check endpoint.
// It also touches the database so a scheduled ping keeps BOTH the
// server and the Neon database awake.
router.get("/", async (req, res) => {
    let database = "ok";

    try {
        await pool.query("SELECT 1");
    } catch (error) {
        database = "unavailable";
    }

    res.json({
        system: "D.light Intelligent Customer Support System",
        status: "Healthy",
        database,
        message: "All systems are operational"
    });
});

module.exports = router;