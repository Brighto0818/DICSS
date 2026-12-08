
require("dotenv").config();

const bcrypt = require("bcryptjs");
const readline = require("readline");
const pool = require("../src/config/database");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const ask = (question) => {
    return new Promise((resolve) => {
        rl.question(question, resolve);
    });
};

const main = async () => {
    try {
        const username = "admin";

        const existingAdmin = await pool.query(
            "SELECT id FROM admin_users WHERE username = $1",
            [username]
        );

        if (existingAdmin.rows.length > 0) {
            console.log("The admin account already exists.");
            return;
        }

        const password = await ask("Create your admin password: ");
        const confirmation = await ask("Confirm your admin password: ");

        if (password.length < 8) {
            console.log("Password must contain at least 8 characters.");
            return;
        }

        if (password !== confirmation) {
            console.log("Passwords do not match.");
            return;
        }

        const passwordHash = await bcrypt.hash(password, 8);

        await pool.query(
            `INSERT INTO admin_users (username, password_hash)
             VALUES ($1, $2)`,
            [username, passwordHash]
        );

        console.log("Admin account created successfully.");

    } catch (error) {
        console.error("Admin setup failed:", error.message);
    } finally {
        rl.close();
        await pool.end();
    }
};

main();
