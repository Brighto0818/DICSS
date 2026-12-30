
const express = require("express");
const router = express.Router();

const pool = require("../config/database");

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
// 1. VALIDATE PRODUCT IMAGE URL
// ==================================================

const isValidImageUrl = (imageUrl) => {
    if (
        typeof imageUrl !== "string" ||
        !imageUrl.trim()
    ) {
        return false;
    }

    try {
        const parsedUrl = new URL(imageUrl.trim());

        return (
            parsedUrl.protocol === "https:" &&
            Boolean(parsedUrl.hostname)
        );
    } catch {
        return false;
    }
};

// ==================================================
// 2. PRODUCT HELPERS
// ==================================================

const getProductId = (product) => {
    if (!product || typeof product !== "object") {
        return null;
    }

    const id = Number(
        product.id ?? product.productId
    );

    return Number.isInteger(id) && id > 0
        ? id
        : null;
};

const getProductType = (product) => {
    if (!product || typeof product !== "object") {
        return "unknown";
    }

    if (product.type === "category") {
        return "category";
    }

    if (product.type === "product") {
        return "product";
    }

    return getProductId(product) !== null
        ? "product"
        : "unknown";
};

// ==================================================
// 3. DETECT PRODUCT ENQUIRIES
// ==================================================

const isProductEnquiry = (message, result) => {
    if (result?.salesEnquiry === true) {
        return true;
    }

    const normalizedMessage = String(message || "")
        .toLowerCase()
        .trim();

    const identifiedProduct = result?.identifiedProduct;

    const productName = (
        identifiedProduct?.product_name ||
        identifiedProduct?.productName ||
        ""
    ).toLowerCase();

    const modelNumber = (
        identifiedProduct?.model_number ||
        identifiedProduct?.modelNumber ||
        ""
    ).toLowerCase();

    // A message containing the identified product name
    // or model number is also treated as a product enquiry.
    if (
        (productName && normalizedMessage.includes(productName)) ||
        (modelNumber && normalizedMessage.includes(modelNumber))
    ) {
        return true;
    }

    const keywords = [
        "price",
        "prices",
        "cost",
        "how much",
        "features",
        "specifications",
        "specification",
        "specs",
        "details",
        "tell me about",
        "what is",
        "what are",
        "show me",
        "picture",
        "photo",
        "image",
        "available",
        "buy",
        "purchase",
        "deposit",
        "daily payment",
        "payment plan",
        "installment",
        "instalment",
        "model",
        "product",
        "solar system",
        "send me",
        "can i see",
        "let me see"
    ];

    return keywords.some(keyword =>
        normalizedMessage.includes(keyword)
    );
};

// ==================================================
// 3B. EXPLICIT IMAGE REQUESTS AND CATEGORY FALLBACK
// ==================================================

const isImageRequest = (message) =>
    /\b(pic|pics|picture|pictures|photo|photos|image|images|img|show me|send me|can i see|let me see|how does it look|look like)\b/i
        .test(String(message || ""));

// When the customer asks about a product category (for example
// "solar lights") pick the first approved product with an image.
const findCategoryProductWithImage = async (identifiedProduct) => {
    const categoryId = Number(
        identifiedProduct?.categoryId ??
        identifiedProduct?.category_id
    );

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return null;
    }

    const result = await pool.query(
        `SELECT id
         FROM products
         WHERE category_id = $1::INTEGER
         AND approval_status = 'approved'
         AND image_url IS NOT NULL
         AND image_url <> ''
         ORDER BY id ASC
         LIMIT 1`,
        [categoryId]
    );

    return result.rows[0]?.id || null;
};

// ==================================================
// 4. BUILD PRODUCT MESSAGE
// ==================================================

const buildProductCaption = (knowledge, aiResponse) => {
    const product = knowledge?.product;

    const specifications = Array.isArray(
        knowledge?.specifications
    )
        ? knowledge.specifications
        : [];

    if (!product) {
        return aiResponse;
    }

    const lines = [];

    const productName =
        product.product_name ||
        product.productName ||
        "D.light Product";

    lines.push(`*${productName}*`);

    const modelNumber =
        product.model_number ||
        product.modelNumber;

    if (modelNumber) {
        lines.push(`Model: ${modelNumber}`);
    }

    if (product.description) {
        lines.push(product.description);
    }

    // Prioritize approved prices and payment information.
    const priorityPattern =
        /price|cost|deposit|daily|payment|installment|instalment/i;

    const sortedSpecifications = [...specifications].sort(
        (a, b) => {
            const aPriority = priorityPattern.test(
                a.specification_name || ""
            );

            const bPriority = priorityPattern.test(
                b.specification_name || ""
            );

            return Number(bPriority) - Number(aPriority);
        }
    );

    if (sortedSpecifications.length > 0) {
        lines.push("");
        lines.push("*Product specifications:*");

        for (const specification of sortedSpecifications) {
            if (
                !specification.specification_name ||
                specification.specification_value === null ||
                specification.specification_value === undefined
            ) {
                continue;
            }

            lines.push(
                `${specification.specification_name}: ${specification.specification_value}`
            );
        }
    }

    let caption = lines.join("\n");

    // Include Gemini's response where space permits.
    if (aiResponse && caption.length < 800) {
        const remaining = 1024 - caption.length - 3;

        if (remaining > 50) {
            caption += `\n\n${aiResponse.slice(0, remaining)}`;
        }
    }

    // WhatsApp media captions have a character limit.
    return caption.slice(0, 1024);
};

// ==================================================
// 5. SEND OUTBOUND WHATSAPP MESSAGE
// ==================================================

const deliverWhatsAppMessage = async ({
    whatsappNumber,
    message,
    imageUrl = null
}) => {
    return sendWhatsAppMessage({
        to: whatsappNumber,
        body: message,
        mediaUrl: isValidImageUrl(imageUrl)
            ? imageUrl
            : null
    });
};

// ==================================================
// 6. RECEIVE INCOMING TWILIO WHATSAPP MESSAGES
// ==================================================

router.post("/twilio", async (req, res) => {
    const receivedAt = new Date().toISOString();

    let whatsappNumber = null;

    console.log("=================================");
    console.log("[TWILIO] Incoming WhatsApp message");
    console.log("Received:", receivedAt);

    try {
        const incomingMessage = req.body?.Body;
        const sender = req.body?.From;

        // ------------------------------------------
        // 6.1 VALIDATE INCOMING MESSAGE
        // ------------------------------------------

        if (
            typeof incomingMessage !== "string" ||
            !incomingMessage.trim() ||
            typeof sender !== "string" ||
            !sender.startsWith("whatsapp:")
        ) {
            console.error(
                "[TWILIO] Invalid incoming WhatsApp payload."
            );

            // Acknowledge the webhook to avoid unnecessary retries.
            return res.sendStatus(200);
        }

        const cleanMessage = incomingMessage.trim();

        whatsappNumber = sender.replace(
            /^whatsapp:/,
            ""
        );

        console.log("[TWILIO] Customer:", whatsappNumber);
        console.log("[TWILIO] Message:", cleanMessage);

        // ------------------------------------------
        // 6.2 PROCESS MESSAGE THROUGH DICSS
        // ------------------------------------------

        let result;

        try {
            result = await processIncomingMessage({
                whatsappNumber,
                message: cleanMessage
            });

        } catch (processingError) {
            console.error(
                "[DICSS] Message processing failed:",
                processingError.message
            );

            // Send a fallback response directly to WhatsApp.
            try {
                await deliverWhatsAppMessage({
                    whatsappNumber,
                    message:
                        "We are temporarily unable to process your message. Please try again shortly."
                });

                console.log(
                    "[TWILIO] Fallback message delivered."
                );

            } catch (deliveryError) {
                console.error(
                    "[TWILIO] Fallback delivery failed:",
                    deliveryError.message
                );
            }

            return res.sendStatus(200);
        }

        // ------------------------------------------
        // 6.3 VALIDATE DICSS RESPONSE
        // ------------------------------------------

        if (
            !result ||
            typeof result.aiResponse !== "string" ||
            !result.aiResponse.trim()
        ) {
            console.error(
                "[DICSS] Invalid AI response."
            );

            try {
                await deliverWhatsAppMessage({
                    whatsappNumber,
                    message:
                        "We are unable to provide a response right now. Please try again shortly."
                });
            } catch (deliveryError) {
                console.error(
                    "[TWILIO] Fallback delivery failed:",
                    deliveryError.message
                );
            }

            return res.sendStatus(200);
        }

        let finalResponse = result.aiResponse.trim();
        let imageUrl = null;

        // ------------------------------------------
        // 6.4 IDENTIFY PRODUCT
        // ------------------------------------------

        const identifiedProduct = result.identifiedProduct;

        const productId = getProductId(
            identifiedProduct
        );

        const productType = getProductType(
            identifiedProduct
        );

        let imageProductId = productId !== null && productType === "product"
            ? productId
            : null;

        // Category-level enquiry: fall back to a product in that category.
        if (
            imageProductId === null &&
            productType === "category" &&
            !result.aiPaused
        ) {
            try {
                imageProductId = await findCategoryProductWithImage(
                    identifiedProduct
                );
            } catch (categoryError) {
                console.error(
                    "[DICSS] Category image lookup failed:",
                    categoryError.message
                );
            }
        }

        const validProduct = imageProductId !== null;

        console.log(
            "[DICSS] Identified product:",
            identifiedProduct?.productName ||
            identifiedProduct?.product_name ||
            identifiedProduct?.modelNumber ||
            identifiedProduct?.model_number ||
            productId ||
            "None"
        );

        // ------------------------------------------
        // 6.5 RETRIEVE APPROVED PRODUCT INFORMATION
        // ------------------------------------------

        if (
            validProduct &&
            !result.aiPaused &&
            (
                isImageRequest(cleanMessage) ||
                isProductEnquiry(cleanMessage, result)
            )
        ) {
            console.log(
                "[DICSS] Product enquiry detected."
            );

            try {
                const knowledge = await getProductKnowledge(
                    imageProductId
                );

                if (knowledge?.product) {
                    const productImage =
                        knowledge.product.image_url;

                    if (isValidImageUrl(productImage)) {
                        imageUrl = productImage;

                        finalResponse = buildProductCaption(
                            knowledge,
                            result.aiResponse.trim()
                        );

                        console.log(
                            "[DICSS] Approved product image retrieved."
                        );

                    } else {
                        console.log(
                            "[DICSS] Product has no valid image URL."
                        );
                    }

                } else {
                    console.log(
                        "[DICSS] Approved product knowledge unavailable."
                    );
                }

            } catch (productError) {
                // Image retrieval failure must not prevent
                // normal text delivery.

                console.error(
                    "[DICSS] Product retrieval failed:",
                    productError.message
                );
            }
        }

        // ------------------------------------------
        // 6.6 SEND MESSAGE DIRECTLY TO CUSTOMER
        // ------------------------------------------

        console.log("=================================");
        console.log("[TWILIO] Preparing outbound message");
        console.log("Customer:", whatsappNumber);
        console.log("Product identified:", validProduct);
        console.log("Image attached:", Boolean(imageUrl));
        console.log("AI paused:", Boolean(result.aiPaused));
        console.log("=================================");

        try {
            const deliveryResult = await deliverWhatsAppMessage({
                whatsappNumber,
                message: finalResponse,
                imageUrl
            });

            console.log("=================================");
            console.log("[TWILIO] Outbound message submitted");
            console.log("Message SID:", deliveryResult.sid);
            console.log("Delivery status:", deliveryResult.status);
            console.log("Media attached:", deliveryResult.mediaAttached);
            console.log("=================================");

        } catch (deliveryError) {
            console.error("=================================");
            console.error(
                "[TWILIO] Outbound message delivery failed"
            );
            console.error("Error:", deliveryError.message);
            console.error("Twilio code:", deliveryError.twilioCode);
            console.error("=================================");
        }

        // ------------------------------------------
        // 6.7 ACKNOWLEDGE TWILIO WEBHOOK
        // ------------------------------------------

        // The REST API has handled outbound delivery.
        // Do not return another customer-facing TwiML message.

        return res.sendStatus(200);

    } catch (error) {
        console.error("=================================");
        console.error(
            "[TWILIO] Webhook processing failed"
        );
        console.error("Error:", error.message);
        console.error("Stack:", error.stack);
        console.error("=================================");

        return res.sendStatus(200);
    }
});

// ==================================================
// 7. EXPORT ROUTER
// ==================================================

module.exports = router;
