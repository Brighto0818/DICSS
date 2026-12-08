
require("dotenv").config();

const OpenAI = require("openai");

const AI_MODE = process.env.AI_MODE || "mock";

let openai = null;

if (AI_MODE === "live") {
    if (!process.env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is missing from .env");
    }

    openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY
    });
}


// ==========================================
// 1. DICSS SYSTEM INSTRUCTIONS
// ==========================================

const SYSTEM_INSTRUCTIONS = `
You are DICSS, the D.light Intelligent Customer Support System.

Your role is to assist D.light customers professionally.

RULES:

1. Support English, Kiswahili, Sheng and mixed language.
2. Give clear, polite and helpful answers.
3. Use only approved product information supplied to you.
4. Never invent product specifications, prices or warranty terms.
5. Never invent technical troubleshooting instructions.
6. Escalate unresolved or potentially dangerous issues.
7. Recognize product categories and specific product models.
8. Do not force customers to provide model numbers.
9. Guide customers through product identification politely.
10. Answer multiple questions when approved information is available.
11. Never present unapproved information as confirmed facts.
12. If information is unavailable, explain politely.
`;


// ==========================================
// 2. EXTRACT PRODUCT KNOWLEDGE
// ==========================================

const extractProductKnowledge = (context) => {

    const knowledge = context.approvedKnowledge || [];

    const productEntry = knowledge.find(
        item => item.type === "product_knowledge"
    );

    if (!productEntry || !productEntry.data) {
        return null;
    }

    return productEntry.data;
};


// ==========================================
// 3. SPECIFICATION KEYWORD GROUPS
// ==========================================

const SPECIFICATION_GROUPS = [

    {
        keywords: [
            "high setting",
            "high mode",
            "maximum runtime",
            "on high",
            "highest setting",
            "high power"
        ],
        names: ["runtime - high setting"]
    },

    {
        keywords: [
            "low setting",
            "low mode",
            "minimum runtime",
            "on low",
            "lowest setting",
            "low power"
        ],
        names: ["runtime - low setting"]
    },

    {
        keywords: [
            "medium setting",
            "medium mode",
            "on medium"
        ],
        names: ["runtime - medium setting"]
    },

    {
        keywords: [
            "runtime",
            "run time",
            "how long",
            "last",
            "lasts",
            "hours",
            "operating time"
        ],
        names: ["runtime"]
    },

    {
        keywords: [
            "warranty",
            "guarantee",
            "covered",
            "replacement period"
        ],
        names: ["warranty"]
    },

    {
        keywords: [
            "tv",
            "television",
            "watch tv",
            "support a tv"
        ],
        names: ["tv", "television"]
    },

    {
        keywords: [
            "phone charging",
            "mobile charging",
            "charge phone",
            "charge my phone",
            "charge my mobile",
            "charge a phone"
        ],
        names: ["phone charging", "mobile charging"]
    },

    {
        keywords: [
            "solar panel",
            "panel wattage",
            "panel power",
            "how many watts",
            "wattage"
        ],
        names: ["solar panel"]
    },

    {
        keywords: [
            "brightness",
            "bright",
            "lumens",
            "how bright"
        ],
        names: ["brightness"]
    },

    {
        keywords: [
            "radio",
            "fm radio"
        ],
        names: ["radio"]
    },

    {
        keywords: [
            "battery capacity",
            "battery size",
            "battery"
        ],
        names: ["battery"]
    },

    {
        keywords: [
            "bulb",
            "bulbs",
            "lights",
            "lighting"
        ],
        names: [
            "led bulbs",
            "lighting",
            "lighting accessories"
        ]
    },

    {
        keywords: [
            "bluetooth",
            "mp3",
            "sd card"
        ],
        names: ["media support"]
    },

    {
        keywords: [
            "voice recorder",
            "record voice"
        ],
        names: ["voice recorder"]
    },

    {
        keywords: [
            "adapter",
            "daisy chain"
        ],
        names: ["adapter"]
    },

    {
        keywords: [
            "design",
            "shape",
            "appearance"
        ],
        names: ["design"]
    },

    {
        keywords: [
            "solar charging",
            "solar powered",
            "solar power"
        ],
        names: ["solar panel"]
    }

];


// ==========================================
// 4. IDENTIFY ALL REQUESTED SPECIFICATIONS
// ==========================================

const identifySpecification = (message, specifications) => {

    const text = message.toLowerCase();

    const matchedSpecifications = [];

    for (const group of SPECIFICATION_GROUPS) {

        const matched = group.keywords.some(keyword =>
            text.includes(keyword)
        );

        if (!matched) {
            continue;
        }

        const results = specifications.filter(spec => {

            const specificationName =
                (spec.specification_name || "").toLowerCase();

            return group.names.some(name =>
                specificationName.includes(name)
            );

        });

        for (const spec of results) {

            const alreadyAdded = matchedSpecifications.some(
                existing =>
                    existing.specification_name ===
                    spec.specification_name
            );

            if (!alreadyAdded) {
                matchedSpecifications.push(spec);
            }
        }
    }

    return matchedSpecifications;
};


// ==========================================
// 5. GENERATE ANSWER FROM APPROVED KNOWLEDGE
// ==========================================

const answerFromSpecifications = (message, context) => {

    const productKnowledge = extractProductKnowledge(context);

    if (!productKnowledge) {
        return null;
    }

    const product = productKnowledge.product;

    const specifications =
        productKnowledge.specifications || [];

    if (!product || specifications.length === 0) {
        return null;
    }

    const productName =
        product.model_number ||
        product.product_name;

    const matchedSpecifications = identifySpecification(
        message,
        specifications
    );

    if (matchedSpecifications.length === 0) {
        return `Thank you for contacting D.light support. We have identified your product as ${productName}, but could not find approved information that directly answers your question.`;
    }

    const answers = matchedSpecifications.map(spec =>
        spec.specification_value
    );

    return `Regarding your ${productName}, ${answers.join("; ")}.`;
};


// ==========================================
// 6. GENERATE MOCK RESPONSES
// ==========================================

const generateMockResponse = (message, context = {}) => {

    const intent = context.intent || "unknown";

    const product = context.product || "unknown";


    // Human agent requests
    if (intent === "human_agent") {

        return "We understand that you would like to speak to a support agent. Your request will be forwarded for human assistance.";
    }


    // Product knowledge
    if (
        context.approvedKnowledge &&
        context.approvedKnowledge.length > 0
    ) {

        const knowledgeAnswer = answerFromSpecifications(
            message,
            context
        );

        if (knowledgeAnswer) {
            return knowledgeAnswer;
        }
    }


    // Technical support
    if (intent === "technical_support") {

        if (context.identifiedProductType === "category") {

            return "Thank you for contacting D.light support. We understand that you have a Solar Home System. Could you please tell us its model, such as D10, D10 Neo, D100 or D200? If you do not know the model, please describe the product and we will help identify it.";
        }

        if (product !== "unknown") {

            return `Thank you for contacting D.light support. We have identified your product as ${product}. Please describe the problem you are experiencing so we can assist you.`;
        }

        return "Thank you for contacting D.light support. Please tell us which D.light product you are using. If you do not know its model, describe the product or share a picture so we can help identify it.";
    }


    // Payment assistance
    if (intent === "payment_assistance") {

        return "Thank you for contacting D.light. We can help with your payment enquiry. Please share the relevant payment reference through an approved support channel.";
    }


    // Order tracking
    if (intent === "order_tracking") {

        return "Thank you for contacting D.light. Please provide your order reference number so we can assist with tracking.";
    }


    // Warranty enquiries
    if (intent === "warranty_support") {

        return `Thank you for contacting D.light support. We have received your warranty enquiry${product !== "unknown" ? ` regarding ${product}` : ""}. Please allow us to verify the applicable warranty information.`;
    }


    // Product information
    if (intent === "product_information") {

        // Product not yet identified
        if (product === "unknown") {

            return "Thank you for contacting D.light support! We would be happy to assist you. Could you please tell us which D.light product you are using, for example D10 or D10 Neo, and briefly describe what you would like help with?";
        }

        // Product identified, but no matching approved specification
        return `Thank you for contacting D.light support. We have identified your product as ${product}, but could not find approved information that directly answers your question. Please provide more details so we can assist you.`;
    }


    // General enquiries
    return `Thank you for contacting D.light support. We have received your message: "${message}". Please provide more details so we can assist you.`;

};


// ==========================================
// 7. MAIN AI RESPONSE FUNCTION
// ==========================================

const generateAIResponse = async (message, context = {}) => {

    try {

        if (
            typeof message !== "string" ||
            message.trim() === ""
        ) {
            throw new Error("A valid customer message is required.");
        }


        // MOCK MODE
        if (AI_MODE === "mock") {

            console.log("DICSS is running in MOCK mode.");

            return generateMockResponse(message, context);
        }


        // LIVE MODE
        if (AI_MODE === "live") {

            const customerContext = {

                detectedLanguage:
                    context.language || "unknown",

                detectedIntent:
                    context.intent || "unknown",

                identifiedProduct:
                    context.product || "unknown",

                identifiedProductType:
                    context.identifiedProductType || "unknown",

                approvedKnowledge:
                    context.approvedKnowledge || []

            };


            const response = await openai.responses.create({

                model:
                    process.env.OPENAI_MODEL || "gpt-4.1-mini",

                instructions: SYSTEM_INSTRUCTIONS,

                input: `
Customer context:
${JSON.stringify(customerContext, null, 2)}

Customer message:
${message}
`
            });

            return response.output_text;
        }


        throw new Error("Invalid AI_MODE. Use mock or live.");

    } catch (error) {

        console.error(
            "AI Service Error:",
            error.message
        );

        throw error;
    }

};


// ==========================================
// 8. EXPORT FUNCTIONS
// ==========================================

module.exports = {
    generateAIResponse
};
