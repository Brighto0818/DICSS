
const express = require("express");
const router = express.Router();

const {
    processIncomingMessage
} = require("../controllers/chatController");

const {
    getProductKnowledge
} = require("../services/knowledgeBaseService");

const {
    sendWhatsAppMessage
} = require("../services/twilioMessagingService");

// ==================================================
// 1. HELPERS
// ==================================================

const isValidImageUrl = (url) => {
    if (typeof url !== "string" || !url.trim()) {
        return false;
    }

    try {
        const parsed = new URL(url.trim());

        return (
            parsed.protocol === "https:" &&
            Boolean(parsed.hostname)
        );
    } catch {
        return false;
    }
};

const getProductId = (product) => {
    const id = Number(
        product?.id ?? product?.productId
    );

    return Number.isInteger(id) && id > 0
        ? id
        : null;
};

const isImageRequest = (message) => {
    return /\b(pic|pics|picture|pictures|photo|photos|image|images|show me|send me|can i see|let me see)\b/i
        .test(message);
};

const isProductEnquiry = (message, result) => {
    if (result?.salesEnquiry === true) {
        return true;
    }

    const product = result?.identifiedProduct;

    if (getProductId(product)) {
        return true;
    }

    return /\b(price|prices|cost|features|specifications|specs|details|product|model|buy|purchase|deposit|payment plan|installment|instalment)\b/i
        .test(message);
};

// ==================================================
// 2. PRODUCT CAPTION
// ==================================================

const buildProductCaption = (knowledge) => {
    const product = knowledge?.product;

    if (!product) {
        return null;
    }

    const specifications = Array.isArray(
        knowledge.specifications
    )
        ? [...knowledge.specifications]
        : [];

    const lines = [
        `*${product.product_name || product.productName || "D.light Product"}*`
    ];

    const model =
        product.model_number || product.modelNumber;

    if (model) {
        lines.push(`Model: ${model}`);
    }

    specifications.sort((a, b) => {
        const priority =
            /price|cost|deposit|payment|daily|installment|instalment/i;

        return (
            Number(priority.test(b.specification_name || "")) -
            Number(priority.test(a.specification_name || ""))
        );
    });

    if (specifications.length) {
        lines.push("");
        lines.push("*Product details:*");

        for (const item of specifications) {
            if (
                item.specification_name &&
                item.specification_value !== null &&
                item.specification_value !== undefined
            ) {
                lines.push(
                    `${item.specification_name}: ${item.specification_value}`
                );
            }
        }
    }

    lines.push("");
    lines.push(
        "Would you like to know more or speak to our sales team?"
    );

    return lines.join("\n").slice(0, 1024);
};

// ==================================================
// 3. TWILIO WEBHOOK
// ==================================================

router.post("/twilio", async (req, res) => {
    const incomingMessage = req.body?.Body;
    const sender = req.body?.From;
    const messageSid = req.body?.MessageSid;

    console.log("=================================");
    console.log("[TWILIO] Incoming WhatsApp message");
    console.log("Message SID:", messageSid);
    console.log("Sender:", sender);
    console.log("Message:", incomingMessage);
    console.log("=================================");

    // Always acknowledge Twilio webhook requests.
    // Customer replies are sent separately using the
    // Twilio REST API.

    if (
        typeof incomingMessage !== "string" ||
        !incomingMessage.trim() ||
        typeof sender !== "string" ||
        !sender.startsWith("whatsapp:")
    ) {
        return res.sendStatus(200);
    }

    const whatsappNumber = sender.replace(
        /^whatsapp:/,
        ""
    );

    try {
        const result = await processIncomingMessage({
            whatsappNumber,
            message: incomingMessage.trim()
        });

        if (!result || result.aiPaused) {
            return res.sendStatus(200);
        }

        const product = result.identifiedProduct;
        const productId = getProductId(product);

        const productEnquiry = isProductEnquiry(
            incomingMessage,
            result
        );

        const imageRequest = isImageRequest(
            incomingMessage
        );

        let responseText = null;
        let imageUrl = null;

        // ------------------------------------------
        // PRODUCT INFORMATION
        // ------------------------------------------

        if (productId && (productEnquiry || imageRequest)) {
            const knowledge = await getProductKnowledge(
                productId
            );

            if (knowledge?.product) {
                responseText = buildProductCaption(knowledge);

                const candidateImage =
                    knowledge.product.image_url;

                if (isValidImageUrl(candidateImage)) {
                    imageUrl = candidateImage.trim();
                }
            }
        }

        // ------------------------------------------
        // GENERAL AI RESPONSE
        // ------------------------------------------

        if (!responseText) {
            const aiResponse = result.aiResponse;

            if (
                typeof aiResponse === "string" &&
                aiResponse.trim() &&
                !/^(ok|okay|done|null|undefined)$/i.test(
                    aiResponse.trim()
                )
            ) {
                responseText = aiResponse.trim();
            }
        }

        if (!responseText) {
            responseText = productEnquiry || imageRequest
                ? "I'm sorry, I couldn't retrieve the approved product information right now. Please try again shortly."
                : "Hello! Welcome to D.light support. How can I help you today?";
        }

        // ------------------------------------------
        // SEND THROUGH TWILIO
        // ------------------------------------------

        const delivery = await sendWhatsAppMessage({
            to: whatsappNumber,
            body: responseText,
            mediaUrl: imageUrl
        });

        console.log("[TWILIO] Reply submitted successfully.");
        console.log("Message SID:", delivery.sid);
        console.log("Status:", delivery.status);
        console.log("Media attached:", delivery.mediaAttached);

    } catch (error) {
        console.error(
            "[TWILIO] Webhook processing error:",
            error.message
        );

        try {
            await sendWhatsAppMessage({
                to: whatsappNumber,
                body: "We're temporarily unable to process your request. Please try again shortly."
            });
        } catch (sendError) {
            console.error(
                "[TWILIO] Fallback message failed:",
                sendError.message
            );
        }
    }

    return res.sendStatus(200);
});

// ==================================================
// 4. EXPORT
// ==================================================

module.exports = router;
