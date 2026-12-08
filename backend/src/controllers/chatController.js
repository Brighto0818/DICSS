
const { detectLanguage } = require("../services/languageService");
const { detectIntent } = require("../services/intentService");
const { identifyProduct } = require("../services/productService");

const { getOrCreateCustomer } = require("../services/customerService");
const { getOrCreateConversation } = require("../services/conversationService");
const { saveMessage } = require("../services/messageService");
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


// 4. Process incoming customer messages
const receiveMessage = async (req, res) => {
    try {

        const {
            whatsappNumber,
            customerId,
            message
        } = req.body || {};

        // Validate message
        if (
            typeof message !== "string" ||
            message.trim() === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid customer message."
            });
        }

        // Validate WhatsApp number
        const customerNumber = whatsappNumber || customerId;

        if (
            typeof customerNumber !== "string" ||
            customerNumber.trim() === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid WhatsApp number is required."
            });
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

        // Generate chatbot response
        const aiResponse = await generateAIResponse(
            cleanMessage,
            {
                language: detectedLanguage,
                intent: detectedIntent,
                product: productDescription,
                identifiedProductType,
                approvedKnowledge
            }
        );

        if (
            typeof aiResponse !== "string" ||
            aiResponse.trim() === ""
        ) {
            throw new Error("The AI service returned an empty response.");
        }

        // Save chatbot response
        await saveMessage(
            conversation.id,
            "bot",
            aiResponse.trim(),
            detectedLanguage,
            detectedIntent,
            productDescription
        );

        // Return response
        return res.status(200).json({
            success: true,
            customerId: customer.id,
            whatsappNumber: customer.whatsapp_number,
            conversationId: conversation.id,
            receivedMessage: cleanMessage,
            detectedLanguage,
            detectedIntent,
            identifiedProduct,
            identifiedProductType,
            approvedKnowledgeCount: approvedKnowledge.length,
            aiResponse: aiResponse.trim(),
            escalation: {
                escalated: Boolean(escalationCase),
                caseId: escalationCase ? escalationCase.id : null
            },
            status: "Message processed successfully"
        });

    } catch (error) {

        console.error("Chat Controller Error:", error);

        return res.status(500).json({
            success: false,
            message: "An internal server error occurred."
        });
    }
};


// Export controller
module.exports = {
    receiveMessage
};
