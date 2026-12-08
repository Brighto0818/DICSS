
const detectIntent = (message) => {
    if (typeof message !== "string" || message.trim() === "") {
        return "unknown";
    }

    const text = message.toLowerCase().trim();

    // 1. Human agent requests
    const humanAgentKeywords = [
        "human agent",
        "talk to an agent",
        "speak to an agent",
        "customer care",
        "customer service",
        "real person",
        "talk to someone",
        "speak to someone",
        "representative",
        "call me",
        "agent please"
    ];

    if (humanAgentKeywords.some(keyword => text.includes(keyword))) {
        return "human_agent";
    }

    // 2. Order tracking
    const orderKeywords = [
        "track my order",
        "tracking my order",
        "where is my order",
        "order status",
        "delivery status",
        "my delivery",
        "order number",
        "delivery date"
    ];

    if (orderKeywords.some(keyword => text.includes(keyword))) {
        return "order_tracking";
    }

    // 3. Payment assistance
    const paymentKeywords = [
        "payment",
        "paybill",
        "pay bill",
        "mpesa",
        "m-pesa",
        "installment",
        "instalment",
        "deposit",
        "balance",
        "loan payment",
        "payment confirmation",
        "payment failed"
    ];

    if (paymentKeywords.some(keyword => text.includes(keyword))) {
        return "payment_assistance";
    }

    // 4. Warranty support
    const warrantyKeywords = [
        "warranty",
        "guarantee",
        "warranty claim",
        "warranty period",
        "repair under warranty",
        "replacement under warranty"
    ];

    if (warrantyKeywords.some(keyword => text.includes(keyword))) {
        return "warranty_support";
    }

    // 5. Technical support
    const technicalKeywords = [
        "not working",
        "stopped working",
        "not charging",
        "won't charge",
        "will not charge",
        "cannot charge",
        "can't charge",
        "not switching on",
        "not turning on",
        "doesn't turn on",
        "not lighting",
        "light is off",
        "battery problem",
        "battery issue",
        "fault",
        "damaged",
        "broken",
        "repair",
        "problem",
        "issue",
        "error",
        "keeps switching off",
        "keeps turning off",
        "overheating"
    ];

    if (technicalKeywords.some(keyword => text.includes(keyword))) {
        return "technical_support";
    }

    // 6. Product information
    const productInformationKeywords = [
        "does it support",
        "does it have",
        "can it support",
        "can i use",
        "can i charge",
        "how many hours",
        "how long",
        "how much power",
        "what is the",
        "what are the",
        "tell me about",
        "specification",
        "specifications",
        "features",
        "feature",
        "capacity",
        "brightness",
        "lumens",
        "solar panel",
        "panel wattage",
        "runtime",
        "run time",
        "battery capacity",
        "phone charging",
        "mobile charging",
        "television",
        " tv",
        "radio",
        "bluetooth",
        "mp3",
        "bulbs",
        "tube light",
        "accessories",
        "available features"
    ];

    if (productInformationKeywords.some(keyword => text.includes(keyword))) {
        return "product_information";
    }

    // 7. General product assistance
    const generalProductHelpKeywords = [
        "need help",
        "need assistance",
        "help with",
        "assist me",
        "can you help",
        "i have a question",
        "question about",
        "enquiry about",
        "inquiry about"
    ];

    const mentionsProduct = [
        "d.light",
        "dlight",
        "solar",
        "product",
        "device",
        "system",
        "lantern",
        "solar home system",
        "shs"
    ].some(keyword => text.includes(keyword));

    if (
        mentionsProduct &&
        generalProductHelpKeywords.some(keyword => text.includes(keyword))
    ) {
        return "product_information";
    }

    return "unknown";
};

module.exports = {
    detectIntent
};
