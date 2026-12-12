const jwt = require("jsonwebtoken");
const pool = require("../config/database");

const readSession = (req, res, next) => {
    try {
        const token = req.cookies?.dicss_session || req.cookies?.dicss_admin_token;
        if (!token) {
            return res.status(401).json({ success: false, message: "Authentication required. Please sign in." });
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = { ...decoded, role: decoded.role || "admin" };
        req.admin = req.user;
        return next();
    } catch {
        return res.status(401).json({ success: false, message: "Your session is invalid or expired. Please sign in again." });
    }
};

const requireAdmin = (req, res, next) => readSession(req, res, () => {
    if (req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Administrator access is required." });
    }
    return next();
});

const requireUser = readSession;

const requireAvailableAgent = async (req, res, next) => {
    if (req.user.role !== "agent") return next();
    try {
        const result = await pool.query(
            "SELECT is_active, availability_status, last_login_at FROM agent_users WHERE id = $1",
            [req.user.id]
        );
        if (!result.rowCount || !result.rows[0].is_active) {
            return res.status(401).json({ success: false, message: "This agent account is disabled." });
        }
        if (!["online", "on_break", "it_checks"].includes(result.rows[0].availability_status)) {
            return res.status(403).json({ success: false, message: "Confirm your availability before opening the agent dashboard." });
        }
        req.user.availability_status = result.rows[0].availability_status;
        req.user.last_login_at = result.rows[0].last_login_at;
        return next();
    } catch (error) {
        console.error("Agent Availability Check Error:", error);
        return res.status(500).json({ success: false, message: "Unable to verify agent availability." });
    }
};

module.exports = { requireAdmin, requireUser, requireAvailableAgent };
