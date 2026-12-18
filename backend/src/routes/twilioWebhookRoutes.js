
const express = require("express");
const router = express.Router();

const {
    processIncomingMessage
} = require("../controllers/chatController");

// Escape XML characters to prevent malformed TwiML.
const escapeXML = (value) => {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
};

// Build a valid TwiML response.
const createTwiMLResponse = (message) => {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Message>${escapeXML(message)}</Message>
</Response>`;
};

// Receive incoming WhatsApp messages from Twilio.
router.post("/twilio", async (req, res) => {
    const receivedAt = new Date().toISOString();

    try {
        const incomingMessage = req.body?.Body;
        const sender = req.body?.From;

        console.log("=================================");
        console.log("[TWILIO] Incoming WhatsApp message");
        console.log("Sender:", sender);
        console.log("Received:", receivedAt);

        // Validate the incoming request data.
        if (
            typeof incomingMessage !== "string" ||
            !incomingMessage.trim() ||
            typeof sender !== "string" ||
            !sender.startsWith("whatsapp:")
        ) {
            console.error("[TWILIO] Invalid incoming WhatsApp payload.");

            return res
                .status(400)
                .type("text/xml")
                .send(createTwiMLResponse(
                    "We could not process your message. Please try again."
                ));
        }

        const cleanMessage = incomingMessage.trim();

        // Extract the customer's WhatsApp number.
        const whatsappNumber = sender.replace(/^whatsapp:/, "");

        console.log("[TWILIO] Processing customer message...");
        console.log("[TWILIO] Customer:", whatsappNumber);

        // Process the message using the existing DICSS engine.
        const result = await processIncomingMessage({
            whatsappNumber,
            message: cleanMessage
        });

        // Validate the AI processing result.
        if (
            !result ||
            typeof result.aiResponse !== "string" ||
            !result.aiResponse.trim()
        ) {
            console.error(
                "[TWILIO] DICSS returned an empty or invalid AI response."
            );

            return res
                .status(200)
                .type("text/xml")
                .send(createTwiMLResponse(
                    "We are unable to provide a response right now. Please try again shortly."
                ));
        }

        const aiResponse = result.aiResponse.trim();

        console.log("=================================");
        console.log("[DICSS] Message processing completed");
        console.log("Success:", result.success);
        console.log("Conversation ID:", result.conversation?.id);
        console.log("AI response length:", aiResponse.length);
        console.log("AI response:", aiResponse);
        console.log("=================================");

        // Return the AI response to Twilio.
        // Twilio delivers this message to the customer's WhatsApp.
        const twiml = createTwiMLResponse(aiResponse);

        console.log("[TWILIO] Returning TwiML response to Twilio.");

        return res
            .status(200)
            .type("text/xml")
            .send(twiml);

    } catch (error) {
        console.error("=================================");
        console.error("[TWILIO] WhatsApp webhook processing failed");
        console.error("Error:", error.message);
        console.error("Stack:", error.stack);
        console.error("=================================");

        const fallbackMessage =
            "We are temporarily unable to process your message. Please try again shortly.";

        return res
            .status(200)
            .type("text/xml")
            .send(createTwiMLResponse(fallbackMessage));
    }
});

module.exports = router;
