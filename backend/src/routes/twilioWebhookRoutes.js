
const express = require("express");
const router = express.Router();

const {
    processIncomingMessage
} = require("../controllers/chatController");


// Escape special XML characters before returning TwiML
const escapeXML = (text) => {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
};


// Receive incoming WhatsApp messages from Twilio
router.post("/twilio", async (req, res) => {

    try {

        const incomingMessage = req.body.Body;
        const sender = req.body.From;

        console.log("Incoming Twilio WhatsApp message:", {
            sender,
            receivedAt: new Date().toISOString()
        });

        // Validate incoming Twilio data
        if (
            typeof incomingMessage !== "string" ||
            typeof sender !== "string" ||
            !sender.startsWith("whatsapp:")
        ) {
            throw new Error("Invalid Twilio WhatsApp message.");
        }

        // Remove Twilio WhatsApp prefix
        const whatsappNumber = sender.replace(/^whatsapp:/, "");

        // Process message using the shared DICSS engine
        const result = await processIncomingMessage({
            whatsappNumber,
            message: incomingMessage
        });

        // Return the actual DICSS response to WhatsApp
        const reply = escapeXML(result.aiResponse);

        res.type("text/xml").send(`
            <?xml version="1.0" encoding="UTF-8"?>
            <Response>
                <Message>${reply}</Message>
            </Response>
        `);

    } catch (error) {

        console.error("Twilio WhatsApp Webhook Error:", error);

        const reply = escapeXML(
            "We are temporarily unable to process your message because our AI service is unavailable. Please try again shortly."
        );

        res.type("text/xml").status(200).send(`
            <?xml version="1.0" encoding="UTF-8"?>
            <Response>
                <Message>${reply}</Message>
            </Response>
        `);
    }

});

module.exports = router;
