
const { detectLanguage, detectRequestedLanguage } = require("../services/languageService");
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
// Used by both the website and WhatsApp integrations.
const processIncomingMessage = async ({
    whatsappNumber,
    customerId,
    message
}) => {

    if (
        typeof message !== "string" ||
        message.trim() === ""
    ) {
        const error = new Error("Please provide a valid customer message.");
        error.statusCode = 400;
        throw error;
    }

    const customerNumber = whatsappNumber || customerId;

    if (
        typeof customerNumber !== "string" ||
        customerNumber.trim() === ""
    ) {
        const error = new Error("A valid WhatsApp number is required.");
        error.statusCode = 400;
        throw error;
    }

    const cleanMessage = message.trim();
    const cleanNumber = customerNumber.trim();

    // Register or retrieve customer
    const customer = await getOrCreateCustomer(cleanNumber);

    // Detect language and intent
    const detectedLanguage = detectLanguage(cleanMessage);
    const detectedIntent = detectIntent(cleanMessage);
    const requestedLanguage = detectRequestedLanguage(cleanMessage);
    const responseLanguage = requestedLanguage || detectedLanguage;
    if (detectedIntent === "language_selection" && requestedLanguage) {
        await pool.query("UPDATE customers SET preferred_language=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [requestedLanguage, customer.id]);
    }

    // Identify product or category
    const identifiedProduct = await identifyProduct(cleanMessage);

    const productId = getProductId(identifiedProduct);
    const isSalesEnquiry = detectedIntent === "sales_enquiry" || (detectedIntent === "product_information" && /\b(buy|buying|purchase|purchasing|sell|selling|products? do you (sell|have)|available products)\b/i.test(cleanMessage));
    const approvedCatalog = isSalesEnquiry ? await getProducts() : null;
    const productDescription = getProductDescription(identifiedProduct);
    const identifiedProductType = getProductType(identifiedProduct);

    // Retrieve or create conversation
    const conversation = await getOrCreateConversation(
        customer.id,
        "whatsapp"
    );

    // Save customer message
    await saveMessage(
        conversation.id,
        "customer",
        cleanMessage,
        detectedLanguage,
        detectedIntent,
        productDescription
    );

    // AI pause: after an agent replies, stay human-led until the customer returns on a later UTC day.
    const priorThreadForPause = await getTroubleshootingHistory(conversation.id, 50);
    const latestAgentReply = [...priorThreadForPause].reverse().find(item => item.sender_type === "agent");
    const aiPaused = Boolean(latestAgentReply && isAIPausedAfterAgentReply({
        latestAgentReplyAt: latestAgentReply.sent_at,
        customerMessageAt: new Date()
    }));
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
            aiResponse: "Your message has been added to the conversation for a support agent. An agent will reply to you shortly.",
            aiPaused: true,
            escalation: { escalated: false, caseId: null },
            status: "Message saved for human agent follow-up"
        };
    }
    // Retrieve approved product knowledge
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

    // Search approved FAQs
    const faqResults = await searchFAQs(cleanMessage);

    if (faqResults.length > 0) {
        approvedKnowledge.push({
            type: "approved_faqs",
            data: faqResults
        });
    }

    // Safety issues and exhausted diagnostics require a real escalation record.
    let escalationCase = null;
    const responseContext = {
        language: responseLanguage,
        responseLanguage,
        requestedLanguage,
        intent: isSalesEnquiry ? "sales_enquiry" : detectedIntent,
        product: productDescription,
        identifiedProductType,
        approvedKnowledge,
        approvedCatalog
    };

    const aiMode = (process.env.AI_MODE || "mock").trim().toLowerCase();
    if (aiMode === "mock") {
        if (detectedIntent === "language_selection") responseContext.intent = "language_selection";
        responseContext.conversationHistory = await getTroubleshootingHistory(conversation.id);
        const history = responseContext.conversationHistory;
        const reversedHistory = [...history].reverse();
        const lastBotTurn = reversedHistory.find(item => item.sender_type === "bot");
        const priorLanguageRequestMessage = reversedHistory.find(item => item.sender_type === "customer" && detectRequestedLanguage(item.message_text));
        responseContext.responseLanguage = requestedLanguage || (priorLanguageRequestMessage ? detectRequestedLanguage(priorLanguageRequestMessage.message_text) : detectedLanguage);
        responseContext.language = responseContext.responseLanguage;
        const priorTechnicalIssue = [...reversedHistory].reverse().find(item => item.sender_type === "customer" && item.detected_intent === "technical_support");
        const previousBotAskedForProduct = /which .*product|what .*product|model (name|number)|product.*model/i.test(lastBotTurn?.message_text || "");
        const followUp = detectedIntent === "unknown" && priorTechnicalIssue && lastBotTurn && (
            lastBotTurn.detected_intent === "technical_support" || previousBotAskedForProduct
        );
        if (followUp) {
            responseContext.intent = "technical_support";
            responseContext.currentIssue = priorTechnicalIssue.message_text;
            const identifiedProduct = [...reversedHistory].reverse().find(item => item.sender_type === "customer" && item.identified_product && item.identified_product !== "unknown")?.identified_product;
            if (productDescription === "unknown" && identifiedProduct) responseContext.product = identifiedProduct;
        }

        const safetyEscalated = history.some(item => item.sender_type === "bot" && /stop using and charging|escalating this to a d.light support specialist urgently/i.test(item.message_text || ""));
        responseContext.safetyEscalatedPreviously = safetyEscalated;
        const previousExhaustedEscalation = history.some(item => item.sender_type === "bot" && /completed the available checks.*escalating this to a d.light support specialist/i.test(item.message_text || ""));
        const urgentSafetyIssue = isUrgentSafetyIssue(cleanMessage);
        const diagnosticsComplete = responseContext.intent === "technical_support" && hasCompletedDiagnostics(history);
        const currentIsNewSafetyEscalation = urgentSafetyIssue && !safetyEscalated;
        const currentIsNewUnresolvedEscalation = diagnosticsComplete && !previousExhaustedEscalation && !safetyEscalated;
        responseContext.urgentSafetyIssue = currentIsNewSafetyEscalation || safetyEscalated;
        responseContext.troubleshootingComplete = currentIsNewUnresolvedEscalation || previousExhaustedEscalation;
        responseContext.troubleshootingComplete = diagnosticsComplete;

        if (currentIsNewSafetyEscalation || currentIsNewUnresolvedEscalation) {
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
    }

    if (detectedIntent === "human_agent") {
        escalationCase = await createEscalationCase(
            conversation.id,
            "Customer explicitly requested a human support agent.",
            "normal",
            `Customer message: ${cleanMessage}`
        );
    }
    console.log("FINAL RESPONSE INTENT:", responseContext.intent);
    console.log("=================================");

    // Generate chatbot response
    const aiResponse = await generateAIResponse(
        cleanMessage,
        responseContext
    );

    if (
        typeof aiResponse !== "string" ||
        aiResponse.trim() === ""
    ) {
        throw new Error("The AI service returned an empty response.");
    }

    const cleanAIResponse = aiResponse.trim();

    // Save chatbot response
    await saveMessage(
        conversation.id,
        "bot",
        cleanAIResponse,
        detectedLanguage,
        responseContext.intent,
        productDescription
    );

    // Return processed result for any integration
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
            caseId: escalationCase ? escalationCase.id : null
        },
        status: "Message processed successfully"
    };
};


// 5. Website chatbot controller
const receiveMessage = async (req, res) => {
    try {

        const result = await processIncomingMessage(req.body || {});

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


// 6. Export functions
module.exports = {
    receiveMessage,
    processIncomingMessage
};
