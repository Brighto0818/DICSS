const express = require("express");
const router = express.Router();

const {
    uploadProductImage
} = require("../middleware/productUploadMiddleware");

const dashboardController = require("../controllers/dashboardController");
const agentConversationController = require("../controllers/agentConversationController");
const seriesController = require("../controllers/seriesController");
const { requireAdmin, requireUser, requireAvailableAgent } = require("../middleware/authMiddleware");

// Every dashboard endpoint requires a signed-in admin or agent.
router.use(requireUser, requireAvailableAgent);

// Dashboard statistics
router.get("/stats", dashboardController.getDashboardStats);

// Conversations
router.get("/conversations", dashboardController.getConversations);
router.post("/conversations/:id/read", dashboardController.markConversationAsRead);
router.get("/conversations/:id/thread", agentConversationController.getConversationThread);
router.post("/conversations/:id/replies", agentConversationController.replyToConversation);
router.get(
    "/conversations/:id/messages",
    dashboardController.getConversationMessages
);

// Escalations and customers
router.get("/escalations", dashboardController.getEscalations);
router.post("/escalations/:id/assign", requireAdmin, dashboardController.assignEscalation);
router.get("/assignments", dashboardController.getAssignedTickets);
router.get("/assignments/all", requireAdmin, dashboardController.getAllAssignments);
router.get("/customers", requireAdmin, dashboardController.getCustomers);

// Product catalogue
router.get("/product-categories", requireAdmin, dashboardController.getProductCategories);
router.get("/products", requireAdmin, dashboardController.getProducts);

// Confirm the admin password before a NEW product series is created
router.post(
    "/product-series/verify-admin",
    requireAdmin,
    seriesController.verifyAdminForSeries
);

router.post(
    "/products",
    requireAdmin,
    uploadProductImage,
    seriesController.requireAuthForNewSeries,
    dashboardController.addProduct
);

router.put(
    "/products/:id",
    requireAdmin,
    uploadProductImage,
    seriesController.requireAuthForNewSeries,
    dashboardController.updateProduct
);

module.exports = router;
