
const { Pool } = require("pg");
require("dotenv").config();

// Connect to Neon PostgreSQL
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Check database connection
pool.on("connect", () => {
    console.log("Connected to Neon PostgreSQL database");
});

// Handle database errors
pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error:", error);
});

module.exports = pool;
