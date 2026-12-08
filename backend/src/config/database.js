
const { Pool } = require("pg");
require("dotenv").config();

// Create a connection pool
const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT
});

// Check database connection
pool.on("connect", () => {
    console.log("Connected to PostgreSQL database");
});

// Handle database errors
pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error:", error);
});

module.exports = pool;
