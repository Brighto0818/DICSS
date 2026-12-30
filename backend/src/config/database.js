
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
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
});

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
