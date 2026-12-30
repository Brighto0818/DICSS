
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

// ==================================================
// 1. ROUTES
// ==================================================

const healthRoutes = require("./routes/healthRoutes");
const chatRoutes = require("./routes/chatRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const twilioWebhookRoutes = require("./routes/twilioWebhookRoutes");

// ==================================================
// 2. CREATE EXPRESS APPLICATION
// ==================================================

const app = express();

// ==================================================
// 3. SERVER CONFIGURATION
// ==================================================

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || "0.0.0.0";

// Validate required environment variables.
if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from the .env file.");
}

// ==================================================
// 4. SECURITY MIDDLEWARE
// ==================================================

app.use(helmet());

// ==================================================
// 5. CORS CONFIGURATION
// ==================================================

const configuredFrontendOrigins = (
    process.env.FRONTEND_URL || "http://127.0.0.1:5500"
)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const allowedFrontendOrigins = new Set([
    ...configuredFrontendOrigins,
    "http://localhost:5500",
    "http://127.0.0.1:5500"
]);

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedFrontendOrigins.has(origin)) {
            return callback(null, true);
        }

        return callback(
            new Error("Frontend origin is not allowed by CORS.")
        );
    },
    credentials: true
}));

// ==================================================
// 6. BODY PARSING MIDDLEWARE
// ==================================================

// Twilio sends incoming WhatsApp webhook data as
// application/x-www-form-urlencoded.

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ==================================================
// 7. COOKIE MIDDLEWARE
// ==================================================

app.use(cookieParser());

// ==================================================
// 8. REGISTER API ROUTES
// ==================================================

// Health monitoring
app.use("/api/health", healthRoutes);

// Customer chatbot
app.use("/api/chat", chatRoutes);

// Agent dashboard
app.use("/api/dashboard", dashboardRoutes);

// Authentication
app.use("/api/auth", authRoutes);

// Administration
app.use("/api/admin", adminRoutes);

// Twilio WhatsApp integration
app.use("/api/whatsapp", twilioWebhookRoutes);

// ==================================================
// 9. WELCOME ROUTE
// ==================================================

app.get("/", (req, res) => {
    res.status(200).json({
        message: "D.light Intelligent Customer Support System",
        status: "Running successfully",
        version: "1.0.0"
    });
});

// ==================================================
// 10. HANDLE UNKNOWN ROUTES
// ==================================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

// ==================================================
// 11. GLOBAL ERROR HANDLER
// ==================================================

app.use((err, req, res, next) => {
    console.error("DICSS server error:", err.message);

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        success: false,
        message: err.message || "Internal server error."
    });
});

// ==================================================
// 12. MONITOR PROCESS LIFECYCLE
// ==================================================

process.on("exit", (code) => {
    console.log("DICSS process exiting with code:", code);
});

process.on("beforeExit", (code) => {
    console.log("DICSS process beforeExit:", code);
});

// ==================================================
// 13. START SERVER
// ==================================================

const server = app.listen(PORT, HOST, () => {
    console.log("----------------------------------------");
    console.log("DICSS BACKEND STARTED SUCCESSFULLY");
    console.log("----------------------------------------");

    console.log(`Host: ${HOST}`);
    console.log(`Port: ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`AI Mode: ${process.env.AI_MODE || "mock"}`);

    console.log("----------------------------------------");
    console.log("REGISTERED API ROUTES");
    console.log("----------------------------------------");

    console.log("GET  /");
    console.log("/api/health");
    console.log("/api/chat");
    console.log("/api/dashboard");
    console.log("/api/auth");
    console.log("/api/admin");
    console.log("/api/whatsapp/twilio");

    console.log("----------------------------------------");
});

// ==================================================
// 14. HANDLE SERVER STARTUP ERRORS
// ==================================================

server.on("error", (error) => {
    console.error("DICSS server startup error:", error);

    if (error.code === "EADDRINUSE") {
        console.error(`Port ${PORT} is already in use.`);
    }

    process.exitCode = 1;
});

// ==================================================
// 15. GRACEFUL SHUTDOWN
// ==================================================

const shutdown = (signal) => {
    console.log(`\n${signal} received. Shutting down DICSS...`);

    server.close((error) => {
        if (error) {
            console.error("Error during server shutdown:", error);
            process.exitCode = 1;
            return;
        }

        console.log("DICSS server closed successfully.");
    });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// ==================================================
// 16. EXPORT APPLICATION
// ==================================================

module.exports = { app, server };
