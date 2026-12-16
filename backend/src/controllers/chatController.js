
const pool = require("../config/database");

const {
    detectLanguage,
    detectRequestedLanguage
} = require("../services/languageService");

const { detectIntent } = require("../services/intentService");
const { identifyProduct } = require("../services/productService");

const { getOrCreateCustomer } = require("../services/customerService");
const { getOrCreateConversation } = require("../services/conversationService");

const {
    saveMessage,
    getTroubleshootingHistory
} = require("../services/messageService");

const { createEscalationCase } = require("../services/escalationService");
const { isAIPausedAfterAgentReply } = require("../services/aiPauseService");

const {
    getProductKnowledge,
    searchFAQs
} = require("../services/knowledgeBaseService");

const { getProducts } = require("../services/catalogueService");

const {
    generateAIResponse,
    isUrgentSafetyIssue,
    hasCompletedDiagnostics
} = require("../services/ai/aiService");


// 1. Extract the product ID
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


// 2. Generate a readable product description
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


// 3. Identify product type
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


// 4. Shared DICSS message-processing function
// Used by website and WhatsApp integrations.
const processIncomingMessage = async ({
    whatsappNumber,
    customerId,
    message
}) => {

    // Validate incoming message
    if (
        typeof message !== "string" ||
        message.trim() === ""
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
        customerNumber.trim() === ""
    ) {
        const error = new Error(
            "A valid WhatsApp number is required."
        );

        error.statusCode = 400;
        throw error;
    }

    const cleanMessage = message.trim();
    const cleanNumber = customerNumber.trim();


    // 5. Register or retrieve customer
    const customer = await getOrCreateCustomer(cleanNumber);


    // 6. Detect language and intent
    const detectedLanguage = detectLanguage(cleanMessage);
    const detectedIntent = detectIntent(cleanMessage);
    const requestedLanguage = detectRequestedLanguage(cleanMessage);

    let responseLanguage = requestedLanguage || detectedLanguage;


    // Save customer's preferred language
    if (
        detectedIntent === "language_selection" &&
        requestedLanguage
    ) {
        await pool.query(
            `UPDATE customers
             SET preferred_language = $1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [requestedLanguage, customer.id]
        );
    }


    // 7. Identify product or category
    const identifiedProduct = await identifyProduct(cleanMessage);

    const productId = getProductId(identifiedProduct);

    const isSalesEnquiry =
        detectedIntent === "sales_enquiry" ||
        (
            detectedIntent === "product_information" &&
            /\b(buy|buying|purchase|purchasing|sell|selling|products? do you (sell|have)|available products)\b/i.test(cleanMessage)
        );

    const approvedCatalog = isSalesEnquiry
        ? await getProducts()
        : null;

    const productDescription = getProductDescription(identifiedProduct);
    const identifiedProductType = getProductType(identifiedProduct);


    // 8. Retrieve or create conversation
    const conversation = await getOrCreateConversation(
        customer.id,
        "whatsapp"
    );


    // 9. Save incoming customer message
    await saveMessage(
        conversation.id,
        "customer",
        cleanMessage,
        detectedLanguage,
        detectedIntent,
        productDescription
    );


    // 10. Check whether AI should remain paused after an agent reply
    const priorThreadForPause = await getTroubleshootingHistory(
        conversation.id,
        50
    );

    const latestAgentReply = [...priorThreadForPause]
        .reverse()
        .find(item => item.sender_type === "agent");

    const aiPaused = Boolean(
        latestAgentReply &&
        isAIPausedAfterAgentReply({
            latestAgentReplyAt: latestAgentReply.sent_at,
            customerMessageAt: new Date()
        })
    );

    if (aiPaused) {
        return {
            success: true,
            customerId: customer.id,
            whatsappNumber: customer.whatsapp_number,
            conversationId: conversation.id,
            receivedMessage: cleanMessage,
            detectedLanguage,
            detectedIntent,
            identifiedProduct,
            identifiedProductType,
            approvedKnowledgeCount: 0,
            aiResponse:
                "Your message has been added to the conversation for a support agent. An agent will reply to you shortly.",
            aiPaused: true,
            escalation: {
                escalated: false,
                caseId: null
            },
            status: "Message saved for human agent follow-up"
        };
    }


    // 11. Retrieve conversation history
    // This now runs in BOTH MOCK and GEMINI modes.
    const conversationHistory =
        await getTroubleshootingHistory(conversation.id) || [];

    const reversedHistory = [...conversationHistory].reverse();

    const lastBotTurn = reversedHistory.find(
        item => item.sender_type === "bot"
    );


    // 12. Preserve the customer's preferred language
    const priorLanguageRequestMessage = reversedHistory.find(
        item =>
            item.sender_type === "customer" &&
            detectRequestedLanguage(item.message_text)
    );

    responseLanguage =
        requestedLanguage ||
        (
            priorLanguageRequestMessage
                ? detectRequestedLanguage(
                    priorLanguageRequestMessage.message_text
                )
                : detectedLanguage
        );


    // 13. Retrieve approved product knowledge
    const approvedKnowledge = [];

    if (productId !== null) {
        const productKnowledge = await getProductKnowledge(productId);

        if (productKnowledge) {
            approvedKnowledge.push({
                type: "product_knowledge",
                data: productKnowledge
            });
        }
    }


    // 14. Search approved FAQs
    const faqResults = await searchFAQs(cleanMessage);

    if (faqResults.length > 0) {
        approvedKnowledge.push({
            type: "approved_faqs",
            data: faqResults
        });
    }


    // 15. Prepare shared AI context
    const responseContext = {
        language: responseLanguage,
        responseLanguage,
        requestedLanguage,

        intent: isSalesEnquiry
            ? "sales_enquiry"
            : detectedIntent,

        product: productDescription,
        identifiedProductType,

        approvedKnowledge,
        approvedCatalog,

        conversationHistory
    };


    // 16. Preserve language-selection intent
    if (detectedIntent === "language_selection") {
        responseContext.intent = "language_selection";
    }


    // 17. Detect troubleshooting follow-ups
    // This now works in both MOCK and GEMINI modes.
    const priorTechnicalIssue = reversedHistory.find(
        item =>
            item.sender_type === "customer" &&
            item.detected_intent === "technical_support"
    );

    const previousBotAskedForProduct =
        /which .*product|what .*product|model (name|number)|product.*model/i.test(
            lastBotTurn?.message_text || ""
        );

    const followUp =
        detectedIntent === "unknown" &&
        priorTechnicalIssue &&
        lastBotTurn &&
        (
            lastBotTurn.detected_intent === "technical_support" ||
            previousBotAskedForProduct
        );

    if (followUp) {
        responseContext.intent = "technical_support";

        responseContext.currentIssue =
            priorTechnicalIssue.message_text;

        const historicalProduct = reversedHistory.find(
            item =>
                item.sender_type === "customer" &&
                item.identified_product &&
                item.identified_product !== "unknown"
        )?.identified_product;

        if (
            productDescription === "unknown" &&
            historicalProduct
        ) {
            responseContext.product = historicalProduct;
        }
    }


    // 18. Check previous safety escalations
    // These checks now apply to both AI modes.
    const safetyEscalated = conversationHistory.some(
        item =>
            item.sender_type === "bot" &&
            /stop using and charging|escalating this to a d.light support specialist urgently/i.test(
                item.message_text || ""
            )
    );

    responseContext.safetyEscalatedPreviously = safetyEscalated;


    // 19. Check previous exhausted troubleshooting cases
    const previousExhaustedEscalation = conversationHistory.some(
        item =>
            item.sender_type === "bot" &&
            /completed the available checks.*escalating this to a d.light support specialist/i.test(
                item.message_text || ""
            )
    );


    // 20. Detect urgent safety issues
    const urgentSafetyIssue = isUrgentSafetyIssue(cleanMessage);

    const diagnosticsComplete =
        responseContext.intent === "technical_support" &&
        hasCompletedDiagnostics(conversationHistory);

    const currentIsNewSafetyEscalation =
        urgentSafetyIssue && !safetyEscalated;

    const currentIsNewUnresolvedEscalation =
        diagnosticsComplete &&
        !previousExhaustedEscalation &&
        !safetyEscalated;

    responseContext.urgentSafetyIssue =
        currentIsNewSafetyEscalation || safetyEscalated;

    responseContext.troubleshootingComplete =
        diagnosticsComplete || previousExhaustedEscalation;


    // 21. Create escalation records when necessary
    let escalationCase = null;

    if (
        currentIsNewSafetyEscalation ||
        currentIsNewUnresolvedEscalation
    ) {
        const reason = currentIsNewSafetyEscalation
            ? "URGENT safety concern reported during troubleshooting. Stop routine checks and contact the customer urgently."
            : "Approved troubleshooting questions were completed but the customer issue remains unresolved.";

        escalationCase = await createEscalationCase(
            conversation.id,
            reason,
            currentIsNewSafetyEscalation ? "urgent" : "normal",
            `Product: ${responseContext.product || productDescription}. Latest customer message: ${cleanMessage}`
        );
    }


    // 22. Handle explicit human-agent requests
    if (
        detectedIntent === "human_agent" &&
        !escalationCase
    ) {
        escalationCase = await createEscalationCase(
            conversation.id,
            "Customer explicitly requested a human support agent.",
            "normal",
            `Customer message: ${cleanMessage}`
        );
    }


    // 23. Log final processing information
    console.log("=================================");
    console.log("DICSS MESSAGE PROCESSING");
    console.log("AI MODE:", process.env.AI_MODE || "mock");
    console.log("CUSTOMER:", customer.id);
    console.log("CONVERSATION:", conversation.id);
    console.log("DETECTED LANGUAGE:", detectedLanguage);
    console.log("RESPONSE LANGUAGE:", responseLanguage);
    console.log("DETECTED INTENT:", detectedIntent);
    console.log("FINAL RESPONSE INTENT:", responseContext.intent);
    console.log("PRODUCT:", responseContext.product);
    console.log("APPROVED KNOWLEDGE ITEMS:", approvedKnowledge.length);
    console.log("TROUBLESHOOTING FOLLOW-UP:", Boolean(followUp));
    console.log("URGENT SAFETY ISSUE:", Boolean(responseContext.urgentSafetyIssue));
    console.log("=================================");


    // 24. Generate chatbot response
    // AI service decides whether to use Gemini or MOCK.
    const aiResponse = await generateAIResponse(
        cleanMessage,
        responseContext
    );

    if (
        typeof aiResponse !== "string" ||
        aiResponse.trim() === ""
    ) {
        throw new Error(
            "The AI service returned an empty response."
        );
    }

    const cleanAIResponse = aiResponse.trim();


    // 25. Save chatbot response
    await saveMessage(
        conversation.id,
        "bot",
        cleanAIResponse,
        detectedLanguage,
        responseContext.intent,
        productDescription
    );


    // 26. Return processed result
    return {
        success: true,
        customerId: customer.id,
        whatsappNumber: customer.whatsapp_number,
        conversationId: conversation.id,
        receivedMessage: cleanMessage,
        detectedLanguage,
        detectedIntent: responseContext.intent,
        identifiedProduct,
        identifiedProductType,
        approvedKnowledgeCount: approvedKnowledge.length,
        aiResponse: cleanAIResponse,

        escalation: {
            escalated: Boolean(escalationCase),
            caseId: escalationCase
                ? escalationCase.id
                : null
        },

        status: "Message processed successfully"
    };
};


// 27. Website chatbot controller
const receiveMessage = async (req, res) => {
    try {
        const result = await processIncomingMessage(
            req.body || {}
        );

        return res.status(200).json(result);

    } catch (error) {
        console.error("Chat Controller Error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode === 400
                ? error.message
                : "An internal server error occurred."
        });
    }
};


// 28. Export functions
module.exports = {
    receiveMessage,
    processIncomingMessage
};
