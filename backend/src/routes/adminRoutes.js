const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const { requireAdmin } = require("../middleware/authMiddleware");
const { getTicketReport } = require("../controllers/ticketReportController");

router.use(requireAdmin);
router.post("/password", adminController.changeAdminPassword);
router.patch("/agents/:id/status", adminController.setAgentStatus);
router.get("/logs", adminController.getAdminLogs);
router.get("/troubleshooting-guides", adminController.getTroubleshootingGuides);
router.post("/troubleshooting-guides", adminController.saveTroubleshootingGuide);
router.put("/troubleshooting-guides/:id", adminController.saveTroubleshootingGuide);
router.delete("/troubleshooting-guides/:id", adminController.deleteTroubleshootingGuide);
router.get("/reports/tickets", getTicketReport);
router.get("/reports/:type", adminController.downloadReport);

module.exports = router;
