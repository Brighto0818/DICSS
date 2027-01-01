const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const { requireAdmin, requireUser } = require("../middleware/authMiddleware");

const passwordResetController = require("../controllers/passwordResetController");

router.post("/login", authController.loginUser);
router.post("/forgot-password", passwordResetController.requestPasswordReset);
router.post("/reset-password", passwordResetController.resetPassword);
router.post("/logout", requireUser, authController.logoutUser);
router.get("/me", requireUser, authController.getUserSession);
router.post("/availability", requireUser, authController.confirmAvailability);
router.get("/agents", requireAdmin, authController.listAgents);
router.post("/agents", requireAdmin, authController.createAgent);
router.put("/agents/:id", requireAdmin, authController.updateAgent);
router.patch("/agents/:id/status", requireAdmin, authController.setAgentStatus);

// Backward-compatible admin session endpoints.
router.post("/admin/login", authController.loginUser);
router.post("/admin/logout", requireAdmin, authController.logoutUser);
router.get("/admin/me", requireAdmin, authController.getUserSession);

module.exports = router;
