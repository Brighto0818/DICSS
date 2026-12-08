
const express = require("express");

const router = express.Router();

// Receive incoming WhatsApp messages from Twilio
router.post("/twilio", (req, res) => {
    const incomingMessage = req.body.Body;
    const sender = req.body.From;

    console.log("Incoming Twilio WhatsApp message:", {
        sender,
        message: incomingMessage,
        receivedAt: new Date().toISOString()
    });

    // Temporary test response
    const reply = "Hello! Welcome to DICSS. Your message has been received successfully.";

    res.type("text/xml").send(`
        <?xml version="1.0" encoding="UTF-8"?>
        <Response>
            <Message>${reply}</Message>
        </Response>
    `);
});

module.exports = router;
