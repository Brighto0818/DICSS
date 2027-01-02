const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/database.js");

const cookieOptions = req => ({
    httpOnly: true,
    secure: req.secure || req.get("x-forwarded-proto")?.split(",")[0].trim() === "https",
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000,
    path: "/"
});

const loginUser = async (req, res) => {
    try {
        const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
        const password = req.body.password;
        if (!username || typeof password !== "string" || !password) {
            return res.status(400).json({ success: false, message: "Username and password are required." });
        }

        const adminResult = await pool.query(
            "SELECT id, username, password_hash FROM admin_users WHERE username = $1",
            [username]
        );
        let user = adminResult.rows[0];
        let role = "admin";

        if (!user) {
            const agentResult = await pool.query(
                `SELECT id, username, first_name, last_name, email, display_name, password_hash, is_active
                 FROM agent_users WHERE username = $1`,
                [username]
            );
            user = agentResult.rows[0];
            role = "agent";
            if (user && !user.is_active) {
                return res.status(401).json({ success: false, message: "This agent account is disabled. Contact an administrator." });
            }
        }

        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({ success: false, message: "Invalid username or password." });
        }

        let availabilityStatus = null;
        if (role === "agent") {
            const updated = await pool.query(
                `UPDATE agent_users
                 SET last_login_at = CURRENT_TIMESTAMP, availability_status = 'pending', updated_at = CURRENT_TIMESTAMP
                 WHERE id = $1
                 RETURNING last_login_at, availability_status`,
                [user.id]
            );
            user.last_login_at = updated.rows[0].last_login_at;
            availabilityStatus = updated.rows[0].availability_status;
        }

        const token = jwt.sign(
            {
                id: user.id,
                username: user.username,
                role,
                first_name: user.first_name || null,
                last_name: user.last_name || null,
                display_name: user.display_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username,
                availability_status: availabilityStatus
            },
            process.env.JWT_SECRET,
            { expiresIn: "8h" }
        );
        res.cookie("dicss_session", token, cookieOptions(req));
        res.clearCookie("dicss_admin_token", { ...cookieOptions(req), maxAge: undefined });

        return res.json({
            success: true,
            message: "Sign in successful.",
            user: {
                id: user.id,
                username: user.username,
                first_name: user.first_name || null,
                last_name: user.last_name || null,
                display_name: user.display_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username,
                role,
                availability_status: availabilityStatus,
                last_login_at: user.last_login_at || null
            }
        });
    } catch (error) {
        console.error("User Login Error:", error);
        return res.status(500).json({ success: false, message: "Unable to process sign in." });
    }
};

const logoutUser = async (req, res) => {
    try {
        if (req.user.role === "agent") {
            await pool.query("UPDATE agent_users SET availability_status = 'offline', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [req.user.id]);
        }
        res.clearCookie("dicss_session", { ...cookieOptions(req), maxAge: undefined });
        res.clearCookie("dicss_admin_token", { ...cookieOptions(req), maxAge: undefined });
        return res.json({ success: true, message: "Signed out." });
    } catch (error) {
        console.error("User Logout Error:", error);
        return res.status(500).json({ success: false, message: "Unable to sign out." });
    }
};

const getUserSession = async (req, res) => {
    try {
        let availabilityStatus = req.user.availability_status || null;
        let lastLoginAt = null;
        if (req.user.role === "agent") {
            const result = await pool.query("SELECT availability_status, last_login_at FROM agent_users WHERE id = $1 AND is_active = TRUE", [req.user.id]);
            if (!result.rowCount) return res.status(401).json({ success: false, message: "This agent account is no longer active." });
            availabilityStatus = result.rows[0].availability_status;
            lastLoginAt = result.rows[0].last_login_at;
        }
        return res.json({
            success: true,
            authenticated: true,
            user: {
                id: req.user.id,
                username: req.user.username,
                first_name: req.user.first_name || null,
                last_name: req.user.last_name || null,
                display_name: req.user.display_name || [req.user.first_name, req.user.last_name].filter(Boolean).join(" ") || req.user.username,
                role: req.user.role,
                availability_status: availabilityStatus,
                last_login_at: lastLoginAt
            }
        });
    } catch (error) {
        console.error("Get Session Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve your session." });
    }
};

const confirmAvailability = async (req, res) => {
    try {
        const allowed = new Set(["online", "on_break", "it_checks"]);
        const status = req.body.status;
        if (!allowed.has(status)) return res.status(400).json({ success: false, message: "Choose Online, On break, or IT checks." });
        const result = await pool.query(
            `UPDATE agent_users SET availability_status = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2 AND is_active = TRUE
             RETURNING id, username, first_name, last_name, display_name, availability_status, last_login_at`,
            [status, req.user.id]
        );
        if (!result.rowCount) return res.status(401).json({ success: false, message: "This agent account is not active." });
        const agent = result.rows[0];
        const token = jwt.sign({
            id: agent.id,
            username: agent.username,
            role: "agent",
            first_name: agent.first_name,
            last_name: agent.last_name,
            display_name: agent.display_name || [agent.first_name, agent.last_name].filter(Boolean).join(" ") || agent.username,
            availability_status: status
        }, process.env.JWT_SECRET, { expiresIn: "8h" });
        res.cookie("dicss_session", token, cookieOptions(req));
        return res.json({ success: true, message: "Availability confirmed.", user: { ...agent, role: "agent" } });
    } catch (error) {
        console.error("Availability Confirmation Error:", error);
        return res.status(500).json({ success: false, message: "Unable to save your availability." });
    }
};

const listAgents = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, username, first_name, last_name, email, is_active, availability_status, last_login_at, created_at
            FROM agent_users
            ORDER BY last_name ASC, first_name ASC, username ASC
        `);
        return res.json({ success: true, count: result.rows.length, agents: result.rows });
    } catch (error) {
        console.error("List Agents Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve agents." });
    }
};

const setAgentStatus = async (req, res) => {
    try {
        const agentId = Number(req.params.id);
        if (!Number.isInteger(agentId) || agentId < 1 || typeof req.body.is_active !== "boolean") {
            return res.status(400).json({ success: false, message: "Provide a valid agent ID and enabled state." });
        }
        const result = await pool.query(
            `UPDATE agent_users SET is_active = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2
             RETURNING id, username, first_name, last_name, email, is_active, availability_status, last_login_at, created_at`,
            [req.body.is_active, agentId]
        );
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Agent account not found." });
        await pool.query(
            `INSERT INTO admin_audit_logs (actor_username, action, details)
             VALUES ($1, $2, $3::jsonb)`,
            [req.user.username, req.body.is_active ? "agent.enabled" : "agent.disabled", JSON.stringify({ agent_id: agentId, username: result.rows[0].username })]
        );
        return res.json({ success: true, message: `Agent ${req.body.is_active ? "enabled" : "disabled"}.`, agent: result.rows[0] });
    } catch (error) {
        console.error("Agent Status Error:", error);
        return res.status(500).json({ success: false, message: "Unable to update agent status." });
    }
};

const updateAgent = async (req, res) => {
    const agentId = Number(req.params.id);
    const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
    const firstName = typeof req.body.first_name === "string" ? req.body.first_name.trim() : "";
    const lastName = typeof req.body.last_name === "string" ? req.body.last_name.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";

    if (!Number.isInteger(agentId) || agentId < 1) {
        return res.status(400).json({ success: false, message: "Provide a valid agent ID." });
    }
    if (!username) return res.status(400).json({ success: false, message: "Username is required." });
    if (!firstName || !lastName) return res.status(400).json({ success: false, message: "First name and last name are required." });
    if (firstName.length > 100 || lastName.length > 100) return res.status(400).json({ success: false, message: "First and last names must be 100 characters or fewer." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, message: "Enter a valid agent email address." });

    const existing = await pool.query(
        `SELECT username FROM admin_users WHERE LOWER(username) = LOWER($1)
         UNION ALL
         SELECT username FROM agent_users
         WHERE id <> $2 AND (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($3))
         LIMIT 1`,
        [username, agentId, email]
    );
    if (existing.rowCount) return res.status(409).json({ success: false, message: "That username or email is already in use." });

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const previous = await client.query(
            "SELECT username FROM agent_users WHERE id = $1 FOR UPDATE",
            [agentId]
        );
        if (!previous.rowCount) {
            await client.query("ROLLBACK");
            return res.status(404).json({ success: false, message: "Agent account not found." });
        }
        const oldUsername = previous.rows[0].username;
        const result = await client.query(`
            UPDATE agent_users
            SET username = $1, first_name = $2, last_name = $3, email = $4,
                display_name = $5, updated_at = CURRENT_TIMESTAMP
            WHERE id = $6
            RETURNING id, username, first_name, last_name, email, is_active,
                      availability_status, last_login_at, created_at
        `, [username, firstName, lastName, email, `${firstName} ${lastName}`, agentId]);

        if (oldUsername.toLowerCase() !== username.toLowerCase()) {
            await client.query(
                "UPDATE conversations SET assigned_agent = $1 WHERE LOWER(assigned_agent) = LOWER($2)",
                [username, oldUsername]
            );
            await client.query(
                "UPDATE escalation_cases SET assigned_agent = $1 WHERE LOWER(assigned_agent) = LOWER($2)",
                [username, oldUsername]
            );
        }

        await client.query(
            `INSERT INTO admin_audit_logs (actor_username, action, details)
             VALUES ($1, 'agent.updated', $2::jsonb)`,
            [req.user.username, JSON.stringify({ agent_id: agentId, old_username: oldUsername, username })]
        );
        await client.query("COMMIT");
        return res.json({ success: true, message: "Agent details updated; assigned tickets were retained.", agent: result.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") return res.status(409).json({ success: false, message: "That username or email is already in use." });
        console.error("Update Agent Error:", error);
        return res.status(500).json({ success: false, message: "Unable to update agent details." });
    } finally {
        client.release();
    }
};

const createAgent = async (req, res) => {
    try {
        const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
        const firstName = typeof req.body.first_name === "string" ? req.body.first_name.trim() : "";
        const lastName = typeof req.body.last_name === "string" ? req.body.last_name.trim() : "";
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = req.body.password;
        if (!username) return res.status(400).json({ success: false, message: "Username is required." });
        if (!firstName || !lastName) return res.status(400).json({ success: false, message: "First name and last name are required." });
        if (firstName.length > 100 || lastName.length > 100) return res.status(400).json({ success: false, message: "First and last names must be 100 characters or fewer." });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, message: "Enter a valid agent email address." });
        if (typeof password !== "string" || password.length < 8) return res.status(400).json({ success: false, message: "Agent password must contain at least 8 characters." });

        const existing = await pool.query(
            `SELECT username FROM admin_users WHERE LOWER(username) = LOWER($1)
             UNION ALL SELECT username FROM agent_users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1`,
            [username, email]
        );
        if (existing.rowCount) return res.status(409).json({ success: false, message: "That username or email is already in use." });

        const passwordHash = await bcrypt.hash(password, 10);
        const result = await pool.query(`
            INSERT INTO agent_users (username, first_name, last_name, email, display_name, password_hash)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, username, first_name, last_name, email, is_active, availability_status, last_login_at, created_at
        `, [username, firstName, lastName, email, `${firstName} ${lastName}`, passwordHash]);
        await pool.query(
            `INSERT INTO admin_audit_logs (actor_username, action, details) VALUES ($1, 'agent.created', $2::jsonb)`,
            [req.user.username, JSON.stringify({ agent_id: result.rows[0].id, username })]
        );
        return res.status(201).json({ success: true, message: "Agent account created.", agent: result.rows[0] });
    } catch (error) {
        if (error.code === "23505") return res.status(409).json({ success: false, message: "That username is already in use." });
        console.error("Create Agent Error:", error);
        return res.status(500).json({ success: false, message: "Unable to create agent account." });
    }
};

module.exports = { loginUser, logoutUser, getUserSession, confirmAvailability, listAgents, createAgent, updateAgent, setAgentStatus };
