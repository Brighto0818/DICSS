const { Pool } = require("pg");
require("dotenv").config();

let databaseHost = "unknown";

try {
    const databaseUrl = process.env.DATABASE_URL;

    if (databaseUrl) {
        databaseHost = new URL(databaseUrl).hostname;
    }
} catch (error) {
    console.error("DATABASE_URL format is invalid.");
}

console.log("DICSS database host:", databaseHost);

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

pool.on("connect", () => {
    console.log("Connected to Neon PostgreSQL database");
});

pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error:", error.message);
});

module.exports = pool;