const bcrypt = require("bcryptjs");
const pool = require("../config/database");

const writeAudit = async (req, action, details = {}) => {
    await pool.query(
        `INSERT INTO admin_audit_logs (actor_username, action, details)
         VALUES ($1, $2, $3::jsonb)`,
        [req.user.username, action, JSON.stringify(details)]
    );
};

const changeAdminPassword = async (req, res) => {
    try {
        const { current_password: currentPassword, new_password: newPassword } = req.body;
        if (!currentPassword || typeof newPassword !== "string" || newPassword.length < 8) {
            return res.status(400).json({ success: false, message: "Enter your current password and a new password of at least 8 characters." });
        }
        const admin = await pool.query("SELECT password_hash FROM admin_users WHERE id = $1", [req.user.id]);
        if (!admin.rowCount || !(await bcrypt.compare(currentPassword, admin.rows[0].password_hash))) {
            return res.status(400).json({ success: false, message: "Current password is incorrect." });
        }
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await pool.query("UPDATE admin_users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [passwordHash, req.user.id]);
        await writeAudit(req, "admin.password_changed");
        return res.json({ success: true, message: "Administrator password changed." });
    } catch (error) {
        console.error("Admin Password Change Error:", error);
        return res.status(500).json({ success: false, message: "Unable to change administrator password." });
    }
};

const setAgentStatus = async (req, res) => {
    try {
        const agentId = Number(req.params.id);
        const isActive = req.body.is_active;
        if (!Number.isInteger(agentId) || agentId < 1 || typeof isActive !== "boolean") {
            return res.status(400).json({ success: false, message: "A valid agent and enabled/disabled state are required." });
        }
        const result = await pool.query(
            `UPDATE agent_users
             SET is_active = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2
             RETURNING id, username, first_name, last_name, is_active`,
            [isActive, agentId]
        );
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Agent account not found." });
        await writeAudit(req, isActive ? "agent.enabled" : "agent.disabled", { agent_id: agentId, username: result.rows[0].username });
        return res.json({ success: true, message: `Agent ${isActive ? "enabled" : "disabled"}.`, agent: result.rows[0] });
    } catch (error) {
        console.error("Agent Status Error:", error);
        return res.status(500).json({ success: false, message: "Unable to update agent status." });
    }
};

const getAdminLogs = async (req, res) => {
    try {
        const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
        const result = await pool.query(
            `SELECT id, actor_username, action, details, created_at
             FROM admin_audit_logs ORDER BY created_at DESC, id DESC LIMIT $1`,
            [limit]
        );
        return res.json({ success: true, count: result.rowCount, logs: result.rows });
    } catch (error) {
        console.error("Admin Logs Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve administrator logs." });
    }
};

const getTroubleshootingGuides = async (req, res) => {
    try {
        const productId = Number(req.query.product_id);
        if (!Number.isInteger(productId) || productId < 1) {
            return res.status(400).json({ success: false, message: "Choose a valid product." });
        }
        const result = await pool.query(`
            SELECT id, product_id, issue_title, issue_description, troubleshooting_steps,
                   approval_status, created_at, updated_at
            FROM troubleshooting_guides
            WHERE product_id = $1
            ORDER BY issue_title, id
        `, [productId]);
        return res.json({ success: true, count: result.rowCount, guides: result.rows });
    } catch (error) {
        console.error("Troubleshooting Guide List Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve troubleshooting guides." });
    }
};

const saveTroubleshootingGuide = async (req, res) => {
    try {
        const guideId = req.params.id ? Number(req.params.id) : null;
        const productId = Number(req.body.product_id);
        const issueTitle = typeof req.body.issue_title === "string" ? req.body.issue_title.trim() : "";
        const issueDescription = typeof req.body.issue_description === "string" ? req.body.issue_description.trim() : "";
        const steps = typeof req.body.troubleshooting_steps === "string" ? req.body.troubleshooting_steps.trim() : "";
        const approvalStatus = req.body.approval_status === "approved" ? "approved" : "pending";

        if (guideId !== null && (!Number.isInteger(guideId) || guideId < 1)) {
            return res.status(400).json({ success: false, message: "Invalid guide ID." });
        }
        if (!Number.isInteger(productId) || productId < 1 || !issueTitle || !steps) {
            return res.status(400).json({ success: false, message: "Product, issue title, and troubleshooting steps are required." });
        }
        if (issueTitle.length > 200) {
            return res.status(400).json({ success: false, message: "Issue title must be 200 characters or fewer." });
        }

        const product = await pool.query("SELECT id FROM products WHERE id = $1", [productId]);
        if (!product.rowCount) return res.status(400).json({ success: false, message: "Selected product was not found." });

        const result = guideId === null
            ? await pool.query(`
                INSERT INTO troubleshooting_guides
                    (product_id, issue_title, issue_description, troubleshooting_steps, approval_status)
                VALUES ($1, $2, $3, $4, $5)
                RETURNING id, product_id, issue_title, issue_description, troubleshooting_steps, approval_status, created_at, updated_at
            `, [productId, issueTitle, issueDescription || null, steps, approvalStatus])
            : await pool.query(`
                UPDATE troubleshooting_guides
                SET product_id = $1, issue_title = $2, issue_description = $3,
                    troubleshooting_steps = $4, approval_status = $5, updated_at = CURRENT_TIMESTAMP
                WHERE id = $6
                RETURNING id, product_id, issue_title, issue_description, troubleshooting_steps, approval_status, created_at, updated_at
            `, [productId, issueTitle, issueDescription || null, steps, approvalStatus, guideId]);

        if (!result.rowCount) return res.status(404).json({ success: false, message: "Troubleshooting guide was not found." });
        await writeAudit(req, guideId === null ? "troubleshooting_guide.created" : "troubleshooting_guide.updated", { guide_id: result.rows[0].id, product_id: productId, approval_status: approvalStatus });
        return res.status(guideId === null ? 201 : 200).json({ success: true, message: `Troubleshooting guide ${guideId === null ? "created" : "updated"}.`, guide: result.rows[0] });
    } catch (error) {
        console.error("Troubleshooting Guide Save Error:", error);
        return res.status(500).json({ success: false, message: "Unable to save troubleshooting guide." });
    }
};

const deleteTroubleshootingGuide = async (req, res) => {
    try {
        const guideId = Number(req.params.id);
        if (!Number.isInteger(guideId) || guideId < 1) return res.status(400).json({ success: false, message: "Invalid guide ID." });
        const result = await pool.query("DELETE FROM troubleshooting_guides WHERE id = $1 RETURNING id, product_id, issue_title", [guideId]);
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Troubleshooting guide was not found." });
        await writeAudit(req, "troubleshooting_guide.deleted", { guide_id: guideId, product_id: result.rows[0].product_id });
        return res.json({ success: true, message: "Troubleshooting guide deleted." });
    } catch (error) {
        console.error("Troubleshooting Guide Delete Error:", error);
        return res.status(500).json({ success: false, message: "Unable to delete troubleshooting guide." });
    }
};

const reportQueries = {
    conversations: `SELECT c.id AS conversation_id, cu.customer_name, cu.whatsapp_number, c.conversation_status, c.assigned_agent, c.channel, c.started_at, c.closed_at FROM conversations c LEFT JOIN customers cu ON cu.id = c.customer_id ORDER BY c.started_at DESC`,
    escalations: `SELECT e.id AS escalation_id, e.conversation_id, cu.customer_name, cu.whatsapp_number, e.escalation_reason, e.priority, e.case_status, e.ai_summary, e.assigned_agent, e.created_at, e.resolved_at FROM escalation_cases e LEFT JOIN conversations c ON c.id=e.conversation_id LEFT JOIN customers cu ON cu.id=c.customer_id ORDER BY e.created_at DESC`,
    customers: `SELECT cu.id AS customer_id, cu.customer_name, cu.whatsapp_number, cu.preferred_language, cu.created_at, cu.updated_at, COUNT(DISTINCT c.id)::INTEGER AS conversation_count FROM customers cu LEFT JOIN conversations c ON c.customer_id=cu.id GROUP BY cu.id ORDER BY cu.created_at DESC`,
    products: `SELECT p.id AS product_id, pc.category_name, p.product_name, p.model_number, p.product_series, p.description, p.approval_status, p.created_at FROM products p LEFT JOIN product_categories pc ON pc.id=p.category_id ORDER BY p.product_name`,
    agents: `SELECT id AS agent_id, first_name, last_name, email, username, is_active, availability_status, last_login_at, created_at FROM agent_users ORDER BY last_name, first_name, username`
};

const csvCell = value => {
    let text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
};

const downloadReport = async (req, res) => {
    const type = String(req.params.type || "").toLowerCase();
    const query = reportQueries[type];
    if (!query) return res.status(400).json({ success: false, message: "Unknown report type." });
    try {
        const result = await pool.query(query);
        const headers = result.fields.map(field => field.name);
        const lines = [headers.map(csvCell).join(","), ...result.rows.map(row => headers.map(header => csvCell(row[header])).join(","))];
        await writeAudit(req, "report.downloaded", { report_type: type, row_count: result.rowCount });
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="dicss-${type}-report.csv"`);
        return res.send(`\uFEFF${lines.join("\r\n")}`);
    } catch (error) {
        console.error("Report Download Error:", error);
        return res.status(500).json({ success: false, message: "Unable to generate report." });
    }
};

module.exports = { changeAdminPassword, setAgentStatus, getAdminLogs, downloadReport, getTroubleshootingGuides, saveTroubleshootingGuide, deleteTroubleshootingGuide };
