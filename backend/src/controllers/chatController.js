
const { detectLanguage } = require("../services/languageService");
const { detectIntent } = require("../services/intentService");
const { identifyProduct } = require("../services/productService");

const { getOrCreateCustomer } = require("../services/customerService");
const { getOrCreateConversation } = require("../services/conversationService");
const {
    saveMessage,
    getTroubleshootingHistory
} = require("../services/messageService");
const { createEscalationCase } = require("../services/escalationService");

const {
    getProductKnowledge,
    searchFAQs
} = require("../services/knowledgeBaseService");

const { generateAIResponse } = require("../services/ai/aiService");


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

    // Identify product or category
    const identifiedProduct = await identifyProduct(cleanMessage);

    const productId = getProductId(identifiedProduct);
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

    // Escalate human-agent requests
    let escalationCase = null;

    if (detectedIntent === "human_agent") {
        escalationCase = await createEscalationCase(
            conversation.id,
            "Customer explicitly requested a human support agent.",
            "normal",
            `Customer message: ${cleanMessage}`
        );
    }

    // Prepare response context
    const responseContext = {
        language: detectedLanguage,
        intent: detectedIntent,
        product: productDescription,
        identifiedProductType,
        approvedKnowledge
    };

    // Read mock mode reliably
    const aiMode = (process.env.AI_MODE || "mock")
        .trim()
        .toLowerCase();

    console.log("========== DICSS DEBUG ==========");
    console.log("AI MODE:", JSON.stringify(aiMode));
    console.log("CONVERSATION ID:", conversation.id);
    console.log("CUSTOMER MESSAGE:", cleanMessage);
    console.log("DETECTED INTENT:", detectedIntent);

    // Supply conversation history to mock responder
    if (aiMode === "mock") {

        responseContext.conversationHistory =
            await getTroubleshootingHistory(conversation.id);

        console.log(
            "CONVERSATION HISTORY:",
            JSON.stringify(responseContext.conversationHistory, null, 2)
        );

        const reversedHistory = [
            ...responseContext.conversationHistory
        ].reverse();

        const lastBotTurn = reversedHistory.find(
            item => item.sender_type === "bot"
        );

        console.log("LAST BOT TURN:", JSON.stringify(lastBotTurn));

        const priorTechnicalIssue = [...reversedHistory].reverse().find(
            item => item.sender_type === "customer" && item.detected_intent === "technical_support"
        );
        const previousBotAskedForProduct = /which .*product|what .*product|model (name|number)|product.*model/i.test(lastBotTurn?.message_text || "");
        const isFollowUp = detectedIntent === "unknown" && priorTechnicalIssue && lastBotTurn && (
            lastBotTurn.detected_intent === "technical_support" || previousBotAskedForProduct
        );

        if (isFollowUp) {
            responseContext.intent = "technical_support";
            responseContext.currentIssue = priorTechnicalIssue.message_text;
            const identifiedProductFromHistory = [...reversedHistory].reverse().find(
                item => item.sender_type === "customer" && item.identified_product && item.identified_product !== "unknown"
            )?.identified_product;
            if (productDescription === "unknown" && identifiedProductFromHistory) {
                responseContext.product = identifiedProductFromHistory;
            }
            console.log("TROUBLESHOOTING CONTINUATION ACTIVATED");
            console.log("CURRENT ISSUE:", responseContext.currentIssue);
        } else {
            console.log("TROUBLESHOOTING CONTINUATION NOT ACTIVATED");
        }
    } else {
        console.log("MOCK HISTORY NOT LOADED. CURRENT AI MODE:", aiMode);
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
