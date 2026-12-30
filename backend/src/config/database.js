
require("dotenv").config();

const { Pool } = require("pg");

// ==========================================
// 1. VALIDATE DATABASE CONFIGURATION
// ==========================================

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error(
        "DATABASE_URL is missing. Configure your Neon PostgreSQL connection string."
    );
}

let databaseHost;

try {
    const parsedUrl = new URL(databaseUrl);

    if (!parsedUrl.hostname) {
        throw new Error("Database hostname is missing.");
    }

    databaseHost = parsedUrl.hostname;

} catch (error) {
    throw new Error(
        "DATABASE_URL is invalid. Check your Neon connection string."
    );
}

console.log("DICSS database host:", databaseHost);

// ==========================================
// 2. CREATE NEON CONNECTION POOL
// ==========================================

const pool = new Pool({
    connectionString: databaseUrl,

    ssl: {
        rejectUnauthorized: false
    },

    max: 10,

    // Drop idle connections BEFORE Neon suspends/kills them, so we never
    // reuse a dead socket after a long quiet period.
    idleTimeoutMillis: 10000,

    // Allow time for Neon to wake up from scale-to-zero (cold start).
    connectionTimeoutMillis: 30000,

    keepAlive: true,
    keepAliveInitialDelayMillis: 5000
});

// Retry once on connection-level failures (stale socket / waking database)
// so the first message after a long idle period still gets processed.
const originalQuery = pool.query.bind(pool);

const isConnectionError = (error) =>
    /terminated|ECONNRESET|ETIMEDOUT|EPIPE|timeout|Connection|ENOTFOUND|57P01/i
        .test(`${error?.code || ""} ${error?.message || ""}`);

pool.query = async (...args) => {
    const attempts = 3;

    for (let attempt = 1; ; attempt++) {
        try {
            return await originalQuery(...args);
        } catch (error) {
            if (attempt >= attempts || !isConnectionError(error)) {
                throw error;
            }

            console.warn(
                `[DATABASE] Query failed (${error.message}). Retry ${attempt}/${attempts - 1}...`
            );

            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
    }
};

// ==========================================
// 3. MONITOR DATABASE CONNECTIONS
// ==========================================

pool.on("connect", () => {
    console.log(
        "[DATABASE] Connected to Neon PostgreSQL."
    );
});

pool.on("error", (error) => {
    console.error(
        "[DATABASE] Unexpected PostgreSQL error:",
        error.message
    );
});

// ==========================================
// 4. VERIFY DATABASE CONNECTIVITY
// ==========================================

const verifyDatabaseConnection = async () => {
    let client;

    try {
        client = await pool.connect();

        await client.query("SELECT 1");

        console.log(
            "[DATABASE] Neon connection verified successfully."
        );

    } catch (error) {
        console.error(
            "[DATABASE] Connection verification failed:",
            error.message
        );

        throw error;

    } finally {
        if (client) {
            client.release();
        }
    }
};

// ==========================================
// 5. EXPORT DATABASE POOL
// ==========================================

module.exports = pool;
module.exports.verifyDatabaseConnection = verifyDatabaseConnection;
