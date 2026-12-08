require("dotenv").config();
const pool = require("../src/config/database");

(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS agent_users (
                id SERIAL PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                first_name VARCHAR(100) NOT NULL,
                last_name VARCHAR(100) NOT NULL,
                password_hash TEXT NOT NULL,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS admin_users_username_lower_unique
            ON admin_users (LOWER(username))
        `);
        await pool.query(`
            ALTER TABLE agent_users ALTER COLUMN username TYPE TEXT
        `);
        await pool.query(`
            ALTER TABLE admin_users ALTER COLUMN username TYPE TEXT
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS display_name VARCHAR(100)
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS first_name VARCHAR(100)
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS last_name VARCHAR(100)
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS email VARCHAR(254)
        `);
        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS agent_users_email_unique_idx ON agent_users (LOWER(email)) WHERE email IS NOT NULL
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITHOUT TIME ZONE
        `);
        await pool.query(`
            ALTER TABLE agent_users ADD COLUMN IF NOT EXISTS availability_status VARCHAR(20) NOT NULL DEFAULT 'offline'
        `);
        await pool.query(`
            UPDATE agent_users
            SET first_name = COALESCE(NULLIF(first_name, ''), split_part(COALESCE(display_name, username), ' ', 1)),
                last_name = COALESCE(NULLIF(last_name, ''), NULLIF(substr(COALESCE(display_name, username), length(split_part(COALESCE(display_name, username), ' ', 1)) + 2), ''), split_part(COALESCE(display_name, username), ' ', 1))
            WHERE first_name IS NULL OR last_name IS NULL
        `);
        await pool.query(`
            ALTER TABLE agent_users ALTER COLUMN first_name SET NOT NULL
        `);
        await pool.query(`
            ALTER TABLE agent_users ALTER COLUMN last_name SET NOT NULL
        `);
        await pool.query(`DROP INDEX IF EXISTS agent_users_username_lower_unique`);
        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS agent_users_username_unique
            ON agent_users (username)
        `);
        console.log("Agent account table and username indexes are ready.");
    } catch (error) {
        console.error("Agent account setup failed:", error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
})();
