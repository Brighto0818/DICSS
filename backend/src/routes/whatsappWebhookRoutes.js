
const express = require("express");

const router = express.Router();

const VERIFY_TOKEN = process.env.VERIFY_TOKEN;

// ==========================================
// 1. VERIFY WHATSAPP WEBHOOK
// ==========================================

const verifyWebhook = (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && VERIFY_TOKEN && token === VERIFY_TOKEN) {
        console.log("WhatsApp webhook verified.");
        return res.status(200).type("text/plain").send(challenge);
    }

    console.warn("WhatsApp webhook verification failed.");

    return res.status(403).type("text/plain").send("Verification failed");
};

// ==========================================
// 2. SEND WHATSAPP IMAGE WITH CAPTION
// ==========================================

const sendWhatsAppImage = async (phoneNumber, imageUrl, caption) => {
    try {
        const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
        const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const apiVersion = process.env.WHATSAPP_API_VERSION;

        if (!accessToken || !phoneNumberId || !apiVersion) {
            throw new Error("Missing WhatsApp API environment variables.");
        }

        if (!phoneNumber || !imageUrl) {
            throw new Error("Phone number and image URL are required.");
        }

        if (!/^https:\/\//i.test(imageUrl)) {
            throw new Error("WhatsApp image URL must use HTTPS.");
        }

        const response = await fetch(
            `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    messaging_product: "whatsapp",
                    recipient_type: "individual",
                    to: phoneNumber,
                    type: "image",
                    image: {
                        link: imageUrl,
                        caption: caption
                    }
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            console.error("WhatsApp image sending failed:", result);
            throw new Error(
                result.error?.message || "Failed to send WhatsApp image."
            );
        }

        console.log("WhatsApp image sent successfully:", result.messages?.[0]?.id);

        return result;

    } catch (error) {
        console.error("WhatsApp image error:", error.message);
        throw error;
    }
};

// ==========================================
// 3. RECEIVE WHATSAPP MESSAGES
// ==========================================

const receiveWebhook = (req, res) => {
    const body = req.body;

    if (body?.object !== "whatsapp_business_account") {
        return res.sendStatus(404);
    }

    for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
            if (change.field !== "messages") continue;

            const value = change.value || {};

            for (const message of value.messages || []) {
                console.log("WhatsApp message received", {
                    from: message.from,
                    messageId: message.id,
                    type: message.type,
                    text: message.type === "text"
                        ? message.text?.body
                        : undefined,
                    receivedAt: new Date().toISOString()
                });

                // Your chatbot message-processing logic
                // will be connected here.
            }
        }
    }

    return res.sendStatus(200);
};

// ==========================================
// 4. REGISTER ROUTES
// ==========================================

router.get("/webhook", verifyWebhook);
router.post("/webhook", receiveWebhook);

// Expose sending function to other project files.
router.sendWhatsAppImage = sendWhatsAppImage;

module.exports = router;
