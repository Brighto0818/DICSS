const express = require("express");

const router = express.Router();
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;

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
                    text: message.type === "text" ? message.text?.body : undefined,
                    receivedAt: new Date().toISOString()
                });
            }
        }
    }

    return res.sendStatus(200);
};

router.get("/webhook", verifyWebhook);
router.post("/webhook", receiveWebhook);

module.exports = router;
