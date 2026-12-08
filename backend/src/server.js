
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
const HOST = "0.0.0.0";

// Ensure authentication secret exists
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

// API routes
app.use("/api/health", healthRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);

// Existing Meta WhatsApp webhook routes
app.use("/api/whatsapp", whatsappWebhookRoutes);
app.use(whatsappWebhookRoutes);

// New Twilio WhatsApp webhook route
app.use("/api/whatsapp", twilioWebhookRoutes);

// Welcome route
app.get("/", (req, res) => {
    res.json({
        message: "D.light Intelligent Customer Support System",
        status: "Running successfully",
        version: "1.0.0"
    });
});

// Start server
app.listen(PORT, HOST, () => {
    console.log(
        `D.light chatbot server listening on http://${HOST}:${PORT}`
    );
});