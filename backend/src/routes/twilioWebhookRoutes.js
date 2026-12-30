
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
// 1. GENERAL HELPERS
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
// 2. MESSAGE CLASSIFICATION
// ==================================================

const isImageRequest = (message) => {
    return /\b(pic|pics|picture|pictures|photo|photos|image|images|img|show me|send me|can i see|let me see|how does it look|look like)\b/i
        .test(String(message || ""));
};

const isProductEnquiry = (message, result) => {
    if (result?.salesEnquiry === true) {
        return true;
    }

    const normalizedMessage = String(message || "")
        .toLowerCase()
        .trim();

    const product = result?.identifiedProduct;

    const productName = String(
        product?.product_name ||
        product?.productName ||
        ""
    ).toLowerCase();

    const modelNumber = String(
        product?.model_number ||
        product?.modelNumber ||
        ""
    ).toLowerCase();

    if (
        (productName &&
            normalizedMessage.includes(productName)) ||
        (modelNumber &&
            normalizedMessage.includes(modelNumber))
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
// 3. CATEGORY PRODUCT LOOKUP
// ==================================================

const findCategoryProductWithImage = async (
    identifiedProduct
) => {
    const categoryId = Number(
        identifiedProduct?.categoryId ??
        identifiedProduct?.category_id
    );

    if (
        !Number.isInteger(categoryId) ||
        categoryId <= 0
    ) {
        return null;
    }

    const result = await pool.query(
        `SELECT id
         FROM products
         WHERE category_id = $1
           AND approval_status = 'approved'
           AND image_url IS NOT NULL
           AND TRIM(image_url) <> ''
         ORDER BY id ASC
         LIMIT 1`,
        [categoryId]
    );

    return result.rows[0]?.id || null;
};

// ==================================================
// 4. APPROVED PRODUCT CAPTION
// ==================================================

const buildProductCaption = (knowledge) => {
    const product = knowledge?.product;

    if (!product) {
        return null;
    }

    const specifications = Array.isArray(
        knowledge.specifications
    )
        ? knowledge.specifications
        : [];

    const productName =
        product.product_name ||
        product.productName ||
        "D.light Product";

    const modelNumber =
        product.model_number ||
        product.modelNumber;

    const lines = [];

    lines.push(`*${productName}*`);

    if (modelNumber) {
        lines.push(`Model: ${modelNumber}`);
    }

    // Never append Gemini's generated product description.
    // Product information must come from approved records.

    const validSpecifications = specifications.filter(
        specification =>
            specification.specification_name &&
            specification.specification_value !== null &&
            specification.specification_value !== undefined &&
            String(specification.specification_value).trim() !== ""
    );

    // Put price and payment information first.
    const priorityPattern =
        /price|cost|deposit|daily|payment|installment|instalment/i;

    validSpecifications.sort((a, b) => {
        const aPriority = priorityPattern.test(
            a.specification_name
        );

        const bPriority = priorityPattern.test(
            b.specification_name
        );

        return Number(bPriority) - Number(aPriority);
    });

    if (validSpecifications.length > 0) {
        lines.push("");
        lines.push("*Product details:*");

        for (const specification of validSpecifications) {
            lines.push(
                `${specification.specification_name}: ${specification.specification_value}`
            );
        }
    }

    lines.push("");
    lines.push(
        "Would you like to know more about this product or how to purchase it?"
    );

    // WhatsApp media captions support up to 1024 characters.
    return lines.join("\n").slice(0, 1024);
};

// ==================================================
// 5. RESPONSE VALIDATION
// ==================================================

const isUsableResponse = (response) => {
    if (
        typeof response !== "string" ||
        !response.trim()
    ) {
        return false;
    }

    const normalized = response.trim().toLowerCase();

    // Prevent technical acknowledgements from reaching customers.
    const unwantedResponses = [
        "ok",
        "okay",
        "done",
        "null",
        "undefined"
    ];

    return !unwantedResponses.includes(normalized);
};

// ==================================================
// 6. SEND WHATSAPP MESSAGE
// ==================================================

const deliverWhatsAppMessage = async ({
    whatsappNumber,
    message,
    imageUrl = null
}) => {
    if (
        typeof message !== "string" ||
        !message.trim()
    ) {
        throw new Error(
            "Cannot send an empty WhatsApp message."
        );
    }

    return sendWhatsAppMessage({
        to: whatsappNumber,
        body: message.trim(),
        mediaUrl: isValidImageUrl(imageUrl)
            ? imageUrl.trim()
            : null
    });
};

// ==================================================
// 7. TWILIO INCOMING WEBHOOK
// ==================================================

// Empty TwiML: acknowledges the webhook WITHOUT sending any text.
// (res.sendStatus(200) sends the body "OK", which Twilio delivers to the customer.)
const acknowledgeTwilio = (res) => {
    if (res.headersSent) {
        return;
    }

    return res.status(200).type("text/xml").send("<Response></Response>");
};

// Remember recent MessageSids so Twilio retries are not processed twice.
const recentMessageSids = new Set();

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
        // 7.1 VALIDATE INCOMING REQUEST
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

            return acknowledgeTwilio(res);
        }

        const cleanMessage = incomingMessage.trim();

        whatsappNumber = sender.replace(
            /^whatsapp:/,
            ""
        );

        // Acknowledge Twilio IMMEDIATELY. Twilio only waits ~15 seconds, and
        // after a long idle period the database/server may need longer to
        // wake up. The reply is delivered afterwards through the REST API.
        const messageSid = req.body?.MessageSid;

        if (messageSid) {
            if (recentMessageSids.has(messageSid)) {
                return acknowledgeTwilio(res);
            }

            recentMessageSids.add(messageSid);

            if (recentMessageSids.size > 500) {
                recentMessageSids.delete(recentMessageSids.values().next().value);
            }
        }

        acknowledgeTwilio(res);

        console.log("[TWILIO] Customer:", whatsappNumber);
        console.log("[TWILIO] Message:", cleanMessage);

        // ------------------------------------------
        // 7.2 PROCESS THROUGH DICSS
        // ------------------------------------------

        let result;

        try {
            result = await processIncomingMessage({
                whatsappNumber,
                message: cleanMessage
            });

        } catch (processingError) {
            console.error(
                "[DICSS] Processing failed:",
                processingError.message
            );

            await deliverWhatsAppMessage({
                whatsappNumber,
                message:
                    "We are temporarily unable to process your message. Please try again shortly."
            }).catch(error => {
                console.error(
                    "[TWILIO] Fallback delivery failed:",
                    error.message
                );
            });

            return acknowledgeTwilio(res);
        }

        if (!result) {
            console.error(
                "[DICSS] No processing result returned."
            );

            return acknowledgeTwilio(res);
        }

        // ------------------------------------------
        // 7.3 CHECK AGENT HANDOVER
        // ------------------------------------------

        if (result.aiPaused) {
            console.log(
                "[DICSS] AI paused. Human agent handling conversation."
            );

            // Do not send an automatic AI response while
            // the conversation is under human-agent control.
            return acknowledgeTwilio(res);
        }

        // ------------------------------------------
        // 7.4 IDENTIFY PRODUCT
        // ------------------------------------------

        const identifiedProduct =
            result.identifiedProduct;

        const productId = getProductId(
            identifiedProduct
        );

        const productType = getProductType(
            identifiedProduct
        );

        let imageProductId =
            productType === "product"
                ? productId
                : null;

        const productEnquiry = isProductEnquiry(
            cleanMessage,
            result
        );

        const imageRequest = isImageRequest(
            cleanMessage
        );

        console.log("=================================");
        console.log(
            "[DICSS] Identified product:",
            identifiedProduct?.productName ||
            identifiedProduct?.product_name ||
            identifiedProduct?.modelNumber ||
            identifiedProduct?.model_number ||
            "None"
        );

        console.log(
            "[DICSS] Product enquiry:",
            productEnquiry
        );

        console.log(
            "[DICSS] Image request:",
            imageRequest
        );

        // ------------------------------------------
        // 7.5 CATEGORY FALLBACK
        // ------------------------------------------

        if (
            !imageProductId &&
            productType === "category" &&
            (productEnquiry || imageRequest)
        ) {
            try {
                imageProductId =
                    await findCategoryProductWithImage(
                        identifiedProduct
                    );

                if (imageProductId) {
                    console.log(
                        "[DICSS] Category product selected:",
                        imageProductId
                    );
                }

            } catch (error) {
                console.error(
                    "[DICSS] Category lookup failed:",
                    error.message
                );
            }
        }

        // ------------------------------------------
        // 7.6 RETRIEVE APPROVED PRODUCT KNOWLEDGE
        // ------------------------------------------

        let finalResponse = null;
        let imageUrl = null;
        let productKnowledgeLoaded = false;

        const shouldLoadProduct =
            Boolean(imageProductId) &&
            (productEnquiry || imageRequest);

        if (shouldLoadProduct) {
            try {
                console.log(
                    "[DICSS] Retrieving approved product knowledge."
                );

                const knowledge =
                    await getProductKnowledge(
                        imageProductId
                    );

                if (knowledge?.product) {
                    productKnowledgeLoaded = true;

                    const productImage =
                        knowledge.product.image_url;

                    if (isValidImageUrl(productImage)) {
                        imageUrl = productImage.trim();

                        console.log(
                            "[DICSS] Approved product image retrieved."
                        );
                    } else {
                        console.log(
                            "[DICSS] No valid approved product image found."
                        );
                    }

                    // Product responses are generated exclusively
                    // from approved database information.
                    finalResponse = buildProductCaption(
                        knowledge
                    );

                    console.log(
                        "[DICSS] Approved product caption generated."
                    );

                } else {
                    console.log(
                        "[DICSS] Approved product knowledge unavailable."
                    );
                }

            } catch (error) {
                console.error(
                    "[DICSS] Product knowledge retrieval failed:",
                    error.message
                );
            }
        }

        // ------------------------------------------
        // 7.7 NON-PRODUCT RESPONSE
        // ------------------------------------------

        if (!finalResponse) {
            const aiResponse = result.aiResponse;

            if (isUsableResponse(aiResponse)) {
                finalResponse = aiResponse.trim();
            } else {
                console.warn(
                    "[DICSS] AI returned an empty or technical acknowledgement."
                );

                // Do not send "OK" to the customer.
                // Use a safe fallback only for non-product enquiries.
                if (!productEnquiry && !imageRequest) {
                    finalResponse =
                        "Hello! Welcome to D.light support. How can I help you today?";
                }
            }
        }

        // If the customer asked for a product picture but
        // no approved product record could be retrieved,
        // avoid sending a false or misleading AI response.
        if (
            !finalResponse &&
            (productEnquiry || imageRequest)
        ) {
            finalResponse =
                "I'm sorry, I couldn't retrieve the approved product information right now. Please try again shortly.";
        }

        if (!finalResponse) {
            console.log(
                "[DICSS] No customer response required."
            );

            return acknowledgeTwilio(res);
        }

        // ------------------------------------------
        // 7.8 SEND WHATSAPP RESPONSE
        // ------------------------------------------

        console.log("=================================");
        console.log(
            "[TWILIO] Preparing outbound message"
        );
        console.log("Customer:", whatsappNumber);
        console.log(
            "Product knowledge loaded:",
            productKnowledgeLoaded
        );
        console.log(
            "Image attached:",
            Boolean(imageUrl)
        );
        console.log(
            "Caption length:",
            finalResponse.length
        );
        console.log("[TWILIO] ACTUAL OUTBOUND MESSAGE:", JSON.stringify(finalResponse));
        console.log("=================================");

        try {
            const deliveryResult =
                await deliverWhatsAppMessage({
                    whatsappNumber,
                    message: finalResponse,
                    imageUrl
                });

            console.log("=================================");
            console.log(
                "[TWILIO] Outbound message submitted"
            );
            console.log(
                "Message SID:",
                deliveryResult.sid
            );
            console.log(
                "Delivery status:",
                deliveryResult.status
            );
            console.log(
                "Media attached:",
                deliveryResult.mediaAttached
            );
            console.log("=================================");

        } catch (deliveryError) {
            console.error("=================================");
            console.error(
                "[TWILIO] Outbound delivery failed"
            );
            console.error(
                "Error:",
                deliveryError.message
            );
            console.error(
                "Twilio code:",
                deliveryError.twilioCode
            );
            console.error("=================================");
        }

        // ------------------------------------------
        // 7.9 ACKNOWLEDGE TWILIO
        // ------------------------------------------

        return acknowledgeTwilio(res);

    } catch (error) {
        console.error("=================================");
        console.error(
            "[TWILIO] Webhook processing failed"
        );
        console.error("Error:", error.message);
        console.error("Stack:", error.stack);
        console.error("=================================");

        return acknowledgeTwilio(res);
    }
});

// ==================================================
// 8. EXPORT ROUTER
// ==================================================

module.exports = router;
