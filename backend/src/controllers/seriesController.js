const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/database");

const TOKEN_PURPOSE = "create-product-series";
const TOKEN_TTL = "10m";

// POST /api/dashboard/product-series/verify-admin
// Confirms the signed-in administrator's password before a NEW series
// may be created. Returns a short-lived token the product save requires.
const verifyAdminForSeries = async (req, res) => {
    try {
        const password = req.body?.password;

        if (typeof password !== "string" || !password) {
            return res.status(400).json({
                success: false,
                message: "Admin password is required."
            });
        }

        const result = await pool.query(
            "SELECT id, password_hash FROM admin_users WHERE id = $1",
            [req.user.id]
        );

        const admin = result.rows[0];

        if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
            return res.status(401).json({
                success: false,
                message: "Incorrect admin password."
            });
        }

        const token = jwt.sign(
            { id: admin.id, purpose: TOKEN_PURPOSE },
            process.env.JWT_SECRET,
            { expiresIn: TOKEN_TTL }
        );

        return res.json({ success: true, token });

    } catch (error) {
        console.error("Series admin verification error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to verify the admin password."
        });
    }
};

// Runs after the multipart body is parsed. A series that does not exist
// yet can only be saved with a valid token from verifyAdminForSeries.
const requireAuthForNewSeries = async (req, res, next) => {
    try {
        const series = String(req.body?.product_series || "").trim();

        if (!series) {
            return next();
        }

        const existing = await pool.query(
            `SELECT 1 FROM products
             WHERE LOWER(TRIM(product_series)) = LOWER($1)
             LIMIT 1`,
            [series]
        );

        if (existing.rowCount > 0) {
            return next();
        }

        try {
            const decoded = jwt.verify(
                String(req.body?.series_auth_token || ""),
                process.env.JWT_SECRET
            );

            if (
                decoded.purpose === TOKEN_PURPOSE &&
                decoded.id === req.user.id
            ) {
                return next();
            }
        } catch {
            // fall through to rejection
        }

        return res.status(403).json({
            success: false,
            message: "Admin password confirmation is required to create a new product series."
        });

    } catch (error) {
        console.error("New series check error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to validate the product series."
        });
    }
};

module.exports = { verifyAdminForSeries, requireAuthForNewSeries };
