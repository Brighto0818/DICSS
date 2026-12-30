const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { Resend } = require("resend");
const pool = require("../config/database");

const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const REQUEST_COOLDOWN_MS = 60 * 1000;

const GENERIC_MESSAGE =
    "If that account exists, a 6-digit reset code has been sent to its registered email.";

let schemaPromise;

const ensureResetTable = async () => {
    if (!schemaPromise) {
        schemaPromise = pool.query(`
            CREATE TABLE IF NOT EXISTS password_reset_codes (
                id SERIAL PRIMARY KEY,
                account_type TEXT NOT NULL CHECK (account_type IN ('admin', 'agent')),
                account_id INTEGER NOT NULL,
                code_hash TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
                created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `).catch(error => {
            schemaPromise = null;
            throw error;
        });
    }

    await schemaPromise;
};

// username -> last request time (basic abuse protection)
const lastRequestAt = new Map();

const findAccount = async username => {
    const admin = await pool.query(
        "SELECT id, username FROM admin_users WHERE username = $1",
        [username]
    );

    if (admin.rows[0]) {
        return {
            type: "admin",
            id: admin.rows[0].id,
            email: process.env.ADMIN_RESET_EMAIL || process.env.ESCALATION_EMAIL || null
        };
    }

    const agent = await pool.query(
        "SELECT id, email, is_active FROM agent_users WHERE username = $1",
        [username]
    );

    if (agent.rows[0] && agent.rows[0].is_active) {
        return {
            type: "agent",
            id: agent.rows[0].id,
            email: agent.rows[0].email || null
        };
    }

    return null;
};

const sendCodeEmail = async (to, code) => {
    if (!process.env.RESEND_API_KEY) {
        throw new Error("RESEND_API_KEY is not configured.");
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const result = await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev",
        to,
        subject: "DICSS password reset code",
        html: `
            <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222">
                <h2>DICSS password reset</h2>
                <p>Use this code to reset your password:</p>
                <p style="font-size:28px;letter-spacing:6px;font-weight:bold">${code}</p>
                <p>It expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, ignore this email.</p>
            </div>`
    });

    if (result?.error) {
        throw new Error(result.error.message || "Email provider rejected the message.");
    }
};

// POST /api/auth/forgot-password  { username }
const requestPasswordReset = async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";

    if (!username) {
        return res.status(400).json({ success: false, message: "Username is required." });
    }

    try {
        const key = username.toLowerCase();
        const last = lastRequestAt.get(key) || 0;

        if (Date.now() - last < REQUEST_COOLDOWN_MS) {
            return res.status(429).json({
                success: false,
                message: "Please wait a minute before requesting another code."
            });
        }

        lastRequestAt.set(key, Date.now());

        await ensureResetTable();

        const account = await findAccount(username);

        if (account && account.email) {
            const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
            const codeHash = await bcrypt.hash(code, 8);

            await pool.query(
                "DELETE FROM password_reset_codes WHERE account_type = $1 AND account_id = $2",
                [account.type, account.id]
            );

            await pool.query(
                `INSERT INTO password_reset_codes (account_type, account_id, code_hash, expires_at)
                 VALUES ($1, $2, $3, CURRENT_TIMESTAMP + ($4 || ' minutes')::INTERVAL)`,
                [account.type, account.id, codeHash, String(CODE_TTL_MINUTES)]
            );

            try {
                await sendCodeEmail(account.email, code);
            } catch (emailError) {
                console.error("Password reset email failed:", emailError.message);

                if (process.env.NODE_ENV !== "production") {
                    console.log(`[DEV ONLY] Reset code for ${username}: ${code}`);
                }
            }
        } else if (account) {
            console.warn(`Password reset requested for ${username} but no email is on file.`);
        }

        // Same response whether or not the account exists.
        return res.json({ success: true, message: GENERIC_MESSAGE });

    } catch (error) {
        console.error("Forgot password error:", error);
        return res.status(500).json({ success: false, message: "Unable to process the request." });
    }
};

// POST /api/auth/reset-password  { username, code, newPassword }
const resetPassword = async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const newPassword = req.body?.newPassword;

    if (!username || !code || typeof newPassword !== "string") {
        return res.status(400).json({
            success: false,
            message: "Username, reset code and new password are required."
        });
    }

    if (newPassword.length < 8) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least 8 characters."
        });
    }

    const invalid = () => res.status(400).json({
        success: false,
        message: "Invalid or expired reset code."
    });

    try {
        await ensureResetTable();

        const account = await findAccount(username);
        if (!account) return invalid();

        const result = await pool.query(
            `SELECT id, code_hash, attempts
             FROM password_reset_codes
             WHERE account_type = $1 AND account_id = $2 AND expires_at > CURRENT_TIMESTAMP
             ORDER BY id DESC LIMIT 1`,
            [account.type, account.id]
        );

        const record = result.rows[0];
        if (!record || record.attempts >= MAX_ATTEMPTS) return invalid();

        if (!(await bcrypt.compare(code, record.code_hash))) {
            await pool.query(
                "UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = $1",
                [record.id]
            );
            return invalid();
        }

        const passwordHash = await bcrypt.hash(newPassword, 10);

        if (account.type === "admin") {
            await pool.query("UPDATE admin_users SET password_hash = $1 WHERE id = $2", [passwordHash, account.id]);
        } else {
            await pool.query(
                "UPDATE agent_users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
                [passwordHash, account.id]
            );
        }

        await pool.query(
            "DELETE FROM password_reset_codes WHERE account_type = $1 AND account_id = $2",
            [account.type, account.id]
        );

        return res.json({
            success: true,
            message: "Password reset successfully. You can now sign in."
        });

    } catch (error) {
        console.error("Reset password error:", error);
        return res.status(500).json({ success: false, message: "Unable to reset the password." });
    }
};

module.exports = { requestPasswordReset, resetPassword };
