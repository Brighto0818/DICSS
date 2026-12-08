require("dotenv").config();
const pool = require("../src/config/database");

(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS admin_audit_logs (
                id BIGSERIAL PRIMARY KEY,
                actor_username TEXT NOT NULL,
                action VARCHAR(120) NOT NULL,
                details JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await pool.query(`CREATE INDEX IF NOT EXISTS admin_audit_logs_created_at_idx ON admin_audit_logs (created_at DESC)`);
        console.log("Admin audit log table is ready.");
    } catch (error) {
        console.error("Admin tools schema setup failed:", error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
})();
