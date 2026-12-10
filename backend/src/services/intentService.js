const containsPhrase = (text, phrases) => phrases.some(phrase => text.includes(phrase));

const detectIntent = message => {
    if (typeof message !== "string" || !message.trim()) return "unknown";
    const text = message.toLowerCase().trim().replace(/[!?.]+$/g, "");

    if (containsPhrase(text, ["human agent", "talk to an agent", "speak to an agent", "customer care", "customer service", "real person", "talk to someone", "speak to someone", "representative", "call me", "agent please"])) return "human_agent";
    if (containsPhrase(text, ["track my order", "tracking my order", "where is my order", "order status", "delivery status", "my delivery", "order number", "delivery date"])) return "order_tracking";
    if (containsPhrase(text, ["payment", "paybill", "pay bill", "mpesa", "m-pesa", "installment", "instalment", "deposit", "balance", "loan payment", "payment confirmation", "payment failed"])) return "payment_assistance";
    if (containsPhrase(text, ["warranty", "guarantee", "warranty claim", "warranty period", "repair under warranty", "replacement under warranty"])) return "warranty_support";

    const technicalKeywords = ["not working", "stopped working", "not charging", "won't charge", "will not charge", "cannot charge", "can't charge", "not switching on", "not turning on", "doesn't turn on", "not lighting", "light is off", "battery problem", "battery issue", "fault", "damaged", "broken", "repair", "problem", "issue", "error", "keeps switching off", "keeps turning off", "overheating"];
    if (containsPhrase(text, technicalKeywords)) return "technical_support";

    const productInformationKeywords = ["does it support", "does it have", "can it support", "can i use", "can i charge", "how many hours", "how long", "how much power", "what is the", "what are the", "tell me about", "specification", "specifications", "features", "feature", "capacity", "brightness", "lumens", "solar panel", "panel wattage", "runtime", "run time", "battery capacity", "phone charging", "mobile charging", "television", " tv", "radio", "bluetooth", "mp3", "bulbs", "tube light", "accessories", "available features"];
    if (containsPhrase(text, productInformationKeywords)) return "product_information";

    if (/^(hi|hello|hey|habari|jambo|niaje|sasa|good morning|good afternoon|good evening)( dicss)?$/.test(text)) return "greeting";
    if (/^(thanks|thank you|asante|asante sana|shukran)( dicss)?$/.test(text)) return "thanks";
    if (/^(bye|goodbye|see you|kwa heri|tutaonana)$/.test(text)) return "farewell";
    if (containsPhrase(text, ["who are you", "what is dicss", "what can you do", "how can you help"])) return "identity";
    if (containsPhrase(text, ["need help", "need assistance", "help with", "assist me", "can you help", "i have a question", "question about", "enquiry about", "inquiry about", "help me"])) return "general_help";

    return "unknown";
};

module.exports = { detectIntent };
