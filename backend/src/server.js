
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

// Routes
const healthRoutes = require("./routes/healthRoutes");
const chatRoutes = require("./routes/chatRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const whatsappWebhookRoutes = require("./routes/whatsappWebhookRoutes");
const twilioWebhookRoutes = require("./routes/twilioWebhookRoutes");

// Create Express application
const app = express();

// Server configuration
const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || "0.0.0.0";

// Validate required environment variables
if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from the .env file.");
}

// Security middleware
app.use(helmet());

// CORS configuration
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

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Cookie middleware
app.use(cookieParser());

// Health routes
app.use("/api/health", healthRoutes);

// Chat routes
app.use("/api/chat", chatRoutes);

// Dashboard routes
app.use("/api/dashboard", dashboardRoutes);

// Authentication routes
app.use("/api/auth", authRoutes);

// Admin routes
app.use("/api/admin", adminRoutes);

// Twilio WhatsApp webhook
app.use("/api/whatsapp", twilioWebhookRoutes);

// Meta WhatsApp webhook
app.use("/api/whatsapp", whatsappWebhookRoutes);

// Welcome route
app.get("/", (req, res) => {
    res.status(200).json({
        message: "D.light Intelligent Customer Support System",
        status: "Running successfully",
        version: "1.0.0"
    });
});

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

// Global error handler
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

// Monitor process lifecycle
process.on("exit", (code) => {
    console.log("DICSS process exiting with code:", code);
});

process.on("beforeExit", (code) => {
    console.log("DICSS process beforeExit:", code);
});

// Start server
const server = app.listen(PORT, HOST, () => {
    console.log("----------------------------------------");
    console.log("DICSS BACKEND STARTED SUCCESSFULLY");
    console.log("----------------------------------------");
    console.log(`Host: ${HOST}`);
    console.log(`Port: ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`AI Mode: ${process.env.AI_MODE || "mock"}`);
    console.log("----------------------------------------");
    console.log("Registered API routes:");
    console.log("GET  /");
    console.log("/api/health");
    console.log("/api/chat");
    console.log("/api/dashboard");
    console.log("/api/auth");
    console.log("/api/admin");
    console.log("/api/whatsapp");
    console.log("----------------------------------------");
});

// Handle server startup errors
server.on("error", (error) => {
    console.error("DICSS server startup error:", error);

    if (error.code === "EADDRINUSE") {
        console.error(`Port ${PORT} is already in use.`);
    }

    process.exitCode = 1;
});

// Graceful shutdown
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

module.exports = { app, server };
