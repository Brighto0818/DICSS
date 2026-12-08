
const express = require("express");
const router = express.Router();

const chatController = require("../controllers/chatController");

// Receive customer messages
router.post("/message", chatController.receiveMessage);

module.exports = router;
