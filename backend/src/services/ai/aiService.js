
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

const getTroubleshootingGuide = context => {
    const guides = extractProductKnowledge(context)?.troubleshootingGuides || [];
    if (!guides.length) return null;

    const words = String(context.currentIssue || "").toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    const ranked = guides.map(guide => {
        const searchableText = `${guide.issue_title || ""} ${guide.issue_description || ""}`.toLowerCase();
        return { guide, score: words.reduce((score, word) => score + Number(searchableText.includes(word)), 0) };
    }).sort((a, b) => b.score - a.score);
    return ranked[0]?.score > 0 ? ranked[0].guide : null;
};

const getGuideSteps = guide => {
    const raw = guide?.troubleshooting_steps;
    if (Array.isArray(raw)) return raw.map(step => String(step).trim()).filter(Boolean);
    if (raw && typeof raw === "object") return Object.values(raw).map(step => String(step).trim()).filter(Boolean);
    if (typeof raw !== "string" || !raw.trim()) return [];

    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(step => String(step).trim()).filter(Boolean);
    } catch {
        // Approved guide steps may also be plain text.
    }

    return raw.split(/\r?\n|\s*;\s*/)
        .map(step => step.replace(/^\s*(?:(?:step\s*)?\d+[.)-]|[-*•])\s*/i, "").trim())
        .filter(Boolean);
};

const getDiagnosticQuestion = (language, turnIndex = 0) => {
    const questionSets = {
        en: [
            "What indicator light do you currently see on the product?",
            "When did you first notice this problem?",
            "Does the problem happen every time you use the product?",
            "Is the product showing any unusual sound, smell, or heat?"
        ],
        sw: [
            "Ni taa gani ya kiashiria unayoiona kwenye kifaa sasa?",
            "Uligundua tatizo hili kwa mara ya kwanza lini?",
            "Tatizo hutokea kila unapokitumia kifaa?",
            "Kifaa kinatoa sauti, harufu, au joto lisilo la kawaida?"
        ],
        sheng: [
            "Unaona taa gani ya indicator kwa kifaa sai?",
            "Ulibonga hii shida lini mara ya kwanza?",
            "Hii shida hutokea kila ukitumia kifaa?",
            "Kifaa iko na sound, harufu, ama joto weird?"
        ],
        mixed: [
            "Ni indicator light gani unaona kwenye kifaa sasa?",
            "Ulianza kuona hii tatizo lini?",
            "Tatizo hutokea kila ukitumia hii device?",
            "Kifaa kinatoa sound, harufu, ama heat isiyo kawaida?"
        ]
    };
    const questions = questionSets[language] || questionSets.en;
    return questions[Math.min(turnIndex, questions.length - 1)];
};

const generateTroubleshootingResponse = (message, context = {}) => {
    const history = context.conversationHistory || [];
    const priorIssue = [...history].reverse().find(item => item.sender_type === "customer" && item.detected_intent === "technical_support")?.message_text;
    const currentIssue = context.currentIssue || priorIssue || message;
    const guide = getTroubleshootingGuide({ ...context, currentIssue });
    const steps = getGuideSteps(guide);
    const stepsAlreadyUsed = history.filter(item => item.sender_type === "bot" && steps.some(step => item.message_text?.startsWith(step))).length;

    if (steps.length && stepsAlreadyUsed < steps.length) {
        return `${steps[stepsAlreadyUsed]} What happens after you try that?`;
    }

    const diagnosticTurns = history.filter(item => item.sender_type === "bot" && /indicator light|first notice this problem|every time you use|unusual sound/i.test(item.message_text || "")).length;
    const questionIndex = Math.max(0, diagnosticTurns);
    return getDiagnosticQuestion(context.language, questionIndex);
};
const isTroubleshootingFollowUp = (intent, history = []) => {
    if (intent !== "unknown" || history.length < 3) return false;
    const lastBotIndex = history.findLastIndex(item => item.sender_type === "bot");
    if (lastBotIndex < 0) return false;
    const priorIssueIndex = history.findLastIndex((item, index) => index < lastBotIndex && item.sender_type === "customer" && item.detected_intent === "technical_support");
    if (priorIssueIndex < 0) return false;
    const previousBot = history[lastBotIndex];
    return previousBot.detected_intent === "technical_support" || /which .*product|what .*product|model (name|number)|product.*model/i.test(previousBot.message_text || "");
};

const generateMockResponse = (message, context = {}) => {
    const history = context.conversationHistory || [];
    const lastBotMessage = [...history].reverse().find(item => item.sender_type === "bot");
    const continuingTroubleshooting = isTroubleshootingFollowUp(context.intent, history);
    const intent = continuingTroubleshooting ? "technical_support" : (context.intent || "unknown");
    const priorCustomerTurn = [...history].reverse().find(item => item.sender_type === "customer" && item.detected_intent === "technical_support");
    const product = context.product && context.product !== "unknown"
        ? context.product
        : (continuingTroubleshooting ? priorCustomerTurn?.identified_product : null) || "unknown";
    if (continuingTroubleshooting) context.currentIssue = context.currentIssue || priorCustomerTurn?.message_text || message;

    // Human agent requests
    if (intent === "human_agent") {

        return "We understand that you would like to speak to a support agent. Your request will be forwarded for human assistance.";
    }


    // Technical support: use one approved step per turn, or ask one focused question.
    if (intent === "technical_support") {
        if (context.identifiedProductType === "category") {
            return "I understand which type of D.light product you have. What model name or number is printed on it?";
        }
        if (product === "unknown") {
            return "I am sorry you are having trouble. Which D.light product is affected?";
        }
        return generateTroubleshootingResponse(message, context);
    }

    // Approved specifications can answer product-information questions.
    if (intent !== "technical_support" && context.approvedKnowledge?.length) {
        const knowledgeAnswer = answerFromSpecifications(message, context);
        if (knowledgeAnswer) return knowledgeAnswer;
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
    generateAIResponse,
    generateMockResponse,
    getGuideSteps,
    isTroubleshootingFollowUp
};
