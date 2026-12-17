
const pool = require("../config/database");

const { identifyProduct } = require("../services/productService");

const { getOrCreateCustomer } = require("../services/customerService");
const { getOrCreateConversation } = require("../services/conversationService");

const {
    saveMessage,
    updateMessageClassification,
    updateMessageProduct,
    getTroubleshootingHistory
} = require("../services/messageService");

const { createEscalationCase } = require("../services/escalationService");
const { isAIPausedAfterAgentReply } = require("../services/aiPauseService");
const { getActiveTroubleshootingContext } = require("../services/activeTroubleshootingContextService");

const {
    getProductKnowledge,
    searchFAQs
} = require("../services/knowledgeBaseService");

const { getProducts } = require("../services/catalogueService");

const {
    generateAIUnderstanding,
    isUrgentSafetyIssue,
    hasCompletedDiagnostics
} = require("../services/ai/aiService");


// ==================================================
// 1. PRODUCT HELPERS
// ==================================================

const getProductId = (product) => {
    if (!product || typeof product !== "object") {
        return null;
    }

    if (Number.isInteger(product.id)) {
        return product.id;
    }

    if (Number.isInteger(product.productId)) {
        return product.productId;
    }

    return null;
};


const getProductDescription = (product) => {
    if (!product || product === "unknown") {
        return "unknown";
    }

    if (typeof product === "string") {
        return product;
    }

    const name =
        product.product_name ||
        product.productName ||
        product.category_name ||
        product.categoryName;

    const model =
        product.model_number ||
        product.modelNumber;

    if (
        name &&
        model &&
        name.toLowerCase() === model.toLowerCase()
    ) {
        return name;
    }

    return [name, model]
        .filter(Boolean)
        .join(" - ") || "unknown";
};


const getProductType = (product) => {
    if (!product || product === "unknown") {
        return "unknown";
    }

    if (product.type === "category") {
        return "category";
    }

    if (
        product.type === "product" ||
        Number.isInteger(product.id) ||
        Number.isInteger(product.productId)
    ) {
        return "product";
    }

    return "unknown";
};


// Store a short identifier in the VARCHAR(150) column.
const getProductStorageValue = (product) => {
    if (!product || product === "unknown") {
        return "unknown";
    }

    if (typeof product === "string") {
        return product.slice(0, 150);
    }

    if (product.type === "category") {
        return (
            product.categoryName ||
            product.category_name ||
            "unknown"
        ).slice(0, 150);
    }

    const model =
        product.model_number ||
        product.modelNumber;

    const name =
        product.product_name ||
        product.productName;

    return (model || name || "unknown").slice(0, 150);
};


// ==================================================
// 2. CONVERSATION HELPERS
// ==================================================

const getLatestMessage = (history, senderType) => {
    return [...history]
        .reverse()
        .find(item => item.sender_type === senderType);
};


const isTroubleshootingFollowUp = (message, history) =>
    getActiveTroubleshootingContext(message, history).isFollowUp;


const hasPreviousSafetyEscalation = (history) => {
    return history.some(item =>
        item.sender_type === "bot" &&
        /stop using and charging|escalating this to a d\.light support specialist urgently/i
            .test(item.message_text || "")
    );
};


const hasPreviousTroubleshootingEscalation = (history) => {
    return history.some(item =>
        item.sender_type === "bot" &&
        /completed the available checks.*escalating this to a d\.light support specialist/i
            .test(item.message_text || "")
    );
};


// ==================================================
// 3. LANGUAGE HELPERS
// ==================================================

const normalizeLanguage = (language) => {
    if (typeof language !== "string") {
        return null;
    }

    const value = language.toLowerCase().trim();

    const languages = {
        en: "en",
        english: "en",
        sw: "sw",
        swahili: "sw",
        kiswahili: "sw",
        sheng: "sheng",
        mixed: "mixed"
    };

    return languages[value] || null;
};


// ==================================================
// 4. GEMINI RESULT VALIDATION
// ==================================================

const validateUnderstanding = (result) => {
    if (!result || typeof result !== "object") {
        throw new Error(
            "Gemini returned an invalid understanding result."
        );
    }

    if (
        typeof result.intent !== "string" ||
        !result.intent.trim()
    ) {
        throw new Error("Gemini did not return a valid intent.");
    }

    if (typeof result.humanAgentRequested !== "boolean") {
        throw new Error(
            "Gemini returned an invalid human-agent classification."
        );
    }

    if (typeof result.salesEnquiry !== "boolean") {
        throw new Error(
            "Gemini returned an invalid sales classification."
        );
    }

    if (
        typeof result.reply !== "string" ||
        !result.reply.trim()
    ) {
        throw new Error("Gemini returned an empty customer response.");
    }

    return result;
};


// ==================================================
// 5. ESCALATION CONFIRMATION
// ==================================================

const addEscalationConfirmation = (response, urgent) => {
    const confirmation = urgent
        ? "Your safety concern has been flagged for urgent support follow-up."
        : "Your request has been recorded for follow-up by our support team.";

    return `${response}\n\n${confirmation}`;
};


// ==================================================
// 6. MAIN MESSAGE PROCESSING
// ==================================================

const processIncomingMessage = async ({
    whatsappNumber,
    customerId,
    message
}) => {

    // ----------------------------------------------
    // 6.1 VALIDATE INPUT
    // ----------------------------------------------

    if (
        typeof message !== "string" ||
        !message.trim()
    ) {
        const error = new Error(
            "Please provide a valid customer message."
        );

        error.statusCode = 400;
        throw error;
    }

    const customerNumber = whatsappNumber || customerId;

    if (
        typeof customerNumber !== "string" ||
        !customerNumber.trim()
    ) {
        const error = new Error(
            "A valid WhatsApp number is required."
        );

        error.statusCode = 400;
        throw error;
    }

    const cleanMessage = message.trim();
    const cleanNumber = customerNumber.trim();


    // ----------------------------------------------
    // 6.2 REGISTER CUSTOMER
    // ----------------------------------------------

    const customer = await getOrCreateCustomer(cleanNumber);


    // ----------------------------------------------
    // 6.3 CREATE OR RETRIEVE CONVERSATION
    // ----------------------------------------------

    const conversation = await getOrCreateConversation(
        customer.id,
        "whatsapp"
    );


    // ----------------------------------------------
    // 6.4 LOAD PREVIOUS HISTORY
    // ----------------------------------------------

    const conversationHistory =
        await getTroubleshootingHistory(conversation.id) || [];

    const savedLanguage =
        normalizeLanguage(customer.preferred_language) || "en";


    // ----------------------------------------------
    // 6.5 CHECK HUMAN-AGENT TAKEOVER
    // ----------------------------------------------

    const latestAgentReply = getLatestMessage(
        conversationHistory,
        "agent"
    );

    const aiPaused = Boolean(
        latestAgentReply &&
        isAIPausedAfterAgentReply({
            latestAgentReplyAt: latestAgentReply.sent_at,
            customerMessageAt: new Date()
        })
    );

    if (aiPaused) {
        await saveMessage(
            conversation.id,
            "customer",
            cleanMessage,
            savedLanguage,
            "pending",
            "unknown"
        );

        return {
            success: true,
            customerId: customer.id,
            whatsappNumber: customer.whatsapp_number,
            conversationId: conversation.id,
            receivedMessage: cleanMessage,
            detectedLanguage: savedLanguage,
            responseLanguage: savedLanguage,
            detectedIntent: "pending",
            identifiedProduct: "unknown",
            identifiedProductType: "unknown",
            approvedKnowledgeCount: 0,
            aiResponse:
                "Your message has been added to the conversation for a support agent. An agent will reply to you shortly.",
            aiPaused: true,
            escalation: {
                escalated: false,
                caseId: null,
                priority: null
            },
            status: "Message saved for human agent follow-up"
        };
    }


    // ----------------------------------------------
    // 6.6 SAVE CUSTOMER MESSAGE
    // ----------------------------------------------

    // Retain the message even if Gemini is unavailable.
    // Its classification will be updated after processing.

    const customerMessageRecord = await saveMessage(
        conversation.id,
        "customer",
        cleanMessage,
        savedLanguage,
        "pending",
        "unknown"
    );


    // ----------------------------------------------
    // 6.7 IDENTIFY PRODUCT
    // ----------------------------------------------

    let identifiedProduct = await identifyProduct(cleanMessage);

    let productDescription = getProductDescription(
        identifiedProduct
    );

    let identifiedProductType = getProductType(
        identifiedProduct
    );

    let productId = getProductId(identifiedProduct);

    const activeTroubleshooting = getActiveTroubleshootingContext(
        cleanMessage,
        conversationHistory
    );

    const genuineTroubleshootingFollowUp =
        productDescription === "unknown" &&
        activeTroubleshooting.isFollowUp;

    const historicalProduct = activeTroubleshooting.product;

    // Recover a previous product only for a genuine
    // troubleshooting follow-up, not a new greeting
    // or unrelated customer enquiry.

    if (
        genuineTroubleshootingFollowUp &&
        historicalProduct
    ) {
        const recoveredProduct = await identifyProduct(
            historicalProduct
        );

        if (recoveredProduct !== "unknown") {
            identifiedProduct = recoveredProduct;

            productDescription = getProductDescription(
                recoveredProduct
            );

            identifiedProductType = getProductType(
                recoveredProduct
            );

            productId = getProductId(recoveredProduct);
        }
    }


    // ----------------------------------------------
    const identifiedProductStorageValue = getProductStorageValue(identifiedProduct);
    if (identifiedProductStorageValue !== "unknown" && identifiedProductStorageValue !== "pending") {
        await updateMessageProduct(
            customerMessageRecord.id,
            identifiedProductStorageValue
        );
    }

    // 6.8 LOAD APPROVED PRODUCT KNOWLEDGE
    // ----------------------------------------------

    const approvedKnowledge = [];

    if (productId !== null) {
        const productKnowledge = await getProductKnowledge(
            productId
        );

        if (productKnowledge) {
            approvedKnowledge.push({
                type: "product_knowledge",
                data: productKnowledge
            });
        }
    }


    // ----------------------------------------------
    // 6.9 LOAD APPROVED FAQs
    // ----------------------------------------------

    const faqResults = await searchFAQs(cleanMessage);

    if (faqResults && faqResults.length > 0) {
        approvedKnowledge.push({
            type: "approved_faqs",
            data: faqResults
        });
    }


    // ----------------------------------------------
    // 6.10 LOAD APPROVED CATALOGUE
    // ----------------------------------------------

    const approvedCatalog = await getProducts();


    // ----------------------------------------------
    // 6.11 PREPARE GEMINI CONTEXT
    // ----------------------------------------------

    const safetyEscalated = hasPreviousSafetyEscalation(
        conversationHistory
    );

    const previousExhaustedEscalation =
        hasPreviousTroubleshootingEscalation(
            conversationHistory
        );

    const urgentSafetyIssue = isUrgentSafetyIssue(
        cleanMessage
    );

    const priorTechnicalIssue = genuineTroubleshootingFollowUp
        ? activeTroubleshooting.previousIssue
        : null;

    const responseContext = {
        language: savedLanguage,
        savedLanguage,
        responseLanguage: savedLanguage,

        intent: "unknown",

        product: productDescription,
        productType: identifiedProductType,
        identifiedProductType,

        approvedKnowledge,
        approvedCatalog,

        conversationHistory,

        currentIssue: genuineTroubleshootingFollowUp
            ? priorTechnicalIssue?.message_text || null
            : null,

        urgentSafetyIssue,
        safetyEscalatedPreviously: safetyEscalated,

        troubleshootingComplete: previousExhaustedEscalation,

        escalationInitiated: false
    };


    // ----------------------------------------------
    // 6.12 PROCESS MESSAGE USING GEMINI
    // ----------------------------------------------

    console.log("=================================");
    console.log("DICSS MESSAGE PROCESSING");
    console.log("CUSTOMER:", customer.id);
    console.log("CONVERSATION:", conversation.id);
    console.log("AI MODE:", process.env.AI_MODE || "gemini");
    console.log("AI MODEL:", process.env.GEMINI_MODEL || "gemini-3.8-flash");
    console.log("SAVED LANGUAGE:", savedLanguage);
    console.log("PRODUCT:", productDescription);
    console.log("PRODUCT RECOVERED:", genuineTroubleshootingFollowUp);
    console.log("APPROVED KNOWLEDGE:", approvedKnowledge.length);
    console.log("URGENT SAFETY:", urgentSafetyIssue);
    console.log("=================================");

    if (typeof generateAIUnderstanding !== "function") {
        throw new Error(
            "generateAIUnderstanding is not available in aiService."
        );
    }

    const understanding = validateUnderstanding(
        await generateAIUnderstanding(
            cleanMessage,
            responseContext
        )
    );


    // ----------------------------------------------
    // 6.13 EXTRACT GEMINI CLASSIFICATION
    // ----------------------------------------------

    const detectedIntent = understanding.intent
        .toLowerCase()
        .trim();

    const responseLanguage =
        normalizeLanguage(understanding.language) ||
        savedLanguage;

    const humanAgentRequested =
        understanding.humanAgentRequested;

    const salesEnquiry =
        understanding.salesEnquiry;

    const finalIntent = detectedIntent;


    // ----------------------------------------------
    // 6.14 UPDATE LANGUAGE PREFERENCE
    // ----------------------------------------------

    if (
        detectedIntent === "language_selection" &&
        normalizeLanguage(understanding.language)
    ) {
        await pool.query(
            `UPDATE customers
             SET preferred_language = $1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [responseLanguage, customer.id]
        );
    }


    // ----------------------------------------------
    // 6.15 UPDATE CUSTOMER MESSAGE CLASSIFICATION
    // ----------------------------------------------

    const productStorageValue = getProductStorageValue(
        identifiedProduct
    );

    await updateMessageClassification(
        customerMessageRecord.id,
        responseLanguage,
        finalIntent,
        productStorageValue
    );


    // ----------------------------------------------
    // 6.16 CHECK ESCALATION STATUS
    // ----------------------------------------------

    const diagnosticsComplete =
        finalIntent === "technical_support" &&
        hasCompletedDiagnostics(conversationHistory);

    const currentIsNewSafetyEscalation =
        urgentSafetyIssue && !safetyEscalated;

    const currentIsNewUnresolvedEscalation =
        diagnosticsComplete &&
        !previousExhaustedEscalation &&
        !safetyEscalated;


    // ----------------------------------------------
    // 6.17 CREATE ESCALATION RECORDS
    // ----------------------------------------------

    let escalationCase = null;
    let escalationPriority = null;

    if (currentIsNewSafetyEscalation) {
        escalationPriority = "urgent";

        escalationCase = await createEscalationCase(
            conversation.id,
            "URGENT safety concern reported. Stop routine troubleshooting and contact the customer urgently.",
            "urgent",
            `Product: ${productDescription}. Latest customer message: ${cleanMessage}`
        );

    } else if (currentIsNewUnresolvedEscalation) {
        escalationPriority = "normal";

        escalationCase = await createEscalationCase(
            conversation.id,
            "Approved troubleshooting questions were completed but the customer issue remains unresolved.",
            "normal",
            `Product: ${productDescription}. Latest customer message: ${cleanMessage}`
        );

    } else if (humanAgentRequested) {
        escalationPriority = "normal";

        escalationCase = await createEscalationCase(
            conversation.id,
            "Customer explicitly requested a human support agent.",
            "normal",
            `Customer message: ${cleanMessage}`
        );
    }


    // ----------------------------------------------
    // 6.18 PREPARE CUSTOMER RESPONSE
    // ----------------------------------------------

    let aiResponse = understanding.reply.trim();

    if (escalationCase) {
        aiResponse = addEscalationConfirmation(
            aiResponse,
            escalationPriority === "urgent"
        );
    }


    // ----------------------------------------------
    // 6.19 SAVE BOT RESPONSE
    // ----------------------------------------------

    await saveMessage(
        conversation.id,
        "bot",
        aiResponse,
        responseLanguage,
        finalIntent,
        productStorageValue
    );


    // ----------------------------------------------
    // 6.20 PROCESSING LOGS
    // ----------------------------------------------

    console.log("=================================");
    console.log("DICSS GEMINI RESULT");
    console.log("INTENT:", finalIntent);
    console.log("LANGUAGE:", responseLanguage);
    console.log("SALES ENQUIRY:", salesEnquiry);
    console.log("HUMAN AGENT REQUEST:", humanAgentRequested);
    console.log("PRODUCT:", productDescription);
    console.log("PRODUCT STORED:", productStorageValue);
    console.log("KNOWLEDGE ITEMS:", approvedKnowledge.length);
    console.log("URGENT SAFETY:", urgentSafetyIssue);
    console.log("ESCALATION CREATED:", Boolean(escalationCase));
    console.log("=================================");


    // ----------------------------------------------
    // 6.21 RETURN RESULT
    // ----------------------------------------------

    return {
        success: true,

        customerId: customer.id,
        whatsappNumber: customer.whatsapp_number,
        conversationId: conversation.id,

        receivedMessage: cleanMessage,

        detectedLanguage: responseLanguage,
        responseLanguage,

        detectedIntent: finalIntent,

        identifiedProduct,
        identifiedProductType,

        salesEnquiry,
        humanAgentRequested,

        approvedKnowledgeCount: approvedKnowledge.length,

        aiResponse,

        aiPaused: false,

        escalation: {
            escalated: Boolean(escalationCase),

            caseId: escalationCase
                ? escalationCase.id
                : null,

            priority: escalationPriority
        },

        status: "Message processed successfully"
    };
};


// ==================================================
// 7. WEBSITE CHATBOT CONTROLLER
// ==================================================

const receiveMessage = async (req, res) => {
    try {
        const result = await processIncomingMessage(
            req.body || {}
        );

        return res.status(200).json(result);

    } catch (error) {
        console.error(
            "[DICSS] Chat Controller Error:",
            error.message
        );

        if (error.stack) {
            console.error(error.stack);
        }

        const statusCode = error.statusCode || 500;

        return res.status(statusCode).json({
            success: false,

            message: statusCode === 400
                ? error.message
                : "An internal server error occurred.",

            errorCode: error.code || null
        });
    }
};


// ==================================================
// 8. EXPORT CONTROLLER
// ==================================================

module.exports = {
    receiveMessage,
    processIncomingMessage
};
