const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.use(requireAdmin);
router.post("/password", adminController.changeAdminPassword);
router.patch("/agents/:id/status", adminController.setAgentStatus);
router.get("/logs", adminController.getAdminLogs);
router.get("/reports/:type", adminController.downloadReport);

module.exports = router;
