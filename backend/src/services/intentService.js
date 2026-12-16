
const containsPhrase = (text, phrases) =>
    phrases.some(phrase => text.includes(phrase));

const normalizeMessage = message => String(message || "")
    .toLowerCase()
    .trim()
    .replace(/[!?.;,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const detectSocialIntent = message => {
    if (typeof message !== "string" || !message.trim()) return null;
    const text = normalizeMessage(message);
    const greetings = [
        /^(hi|hello|hey|habari|jambo|niaje|sasa|mambo)( dicss)?$/,
        /^(good morning|good afternoon|good evening)$/,
        /^(how are you|how are you doing|how have you been)$/,
        /^(uko aje|habari yako|habari za leo|mambo vipi)$/
    ];
    if (greetings.some(pattern => pattern.test(text))) return "greeting";

    const acknowledgements = [
        "okay", "ok", "okay dicss", "sawa", "sawa dicss", "poa", "poa sana",
        "nimeelewa", "nimeelewa sawa", "i understand", "understood", "got it",
        "alright", "all right", "noted", "cool"
    ];
    if (acknowledgements.includes(text)) return "acknowledgement";

    const thanks = ["thanks", "thank you", "thank you dicss", "thanks dicss", "asante", "asante sana", "shukran"];
    if (thanks.includes(text)) return "thanks";
    return null;
};

const detectIntent = message => {
    if (typeof message !== "string" || !message.trim()) {
        return "unknown";
    }

    const socialIntent = detectSocialIntent(message);
    if (socialIntent) return socialIntent;

    const text = normalizeMessage(message);

    // 1. Language selection
    const englishPhrases = [
        "proceed in english",
        "continue in english",
        "speak english",
        "use english",
        "english please",
        "reply in english",
        "respond in english",
        "change to english",
        "switch to english"
    ];

    const swahiliPhrases = [
        "proceed in swahili",
        "continue in swahili",
        "speak swahili",
        "use swahili",
        "ongea kiswahili",
        "ongea kwa kiswahili",
        "reply in swahili",
        "respond in swahili",
        "change to swahili",
        "switch to swahili"
    ];

    if (
        containsPhrase(text, englishPhrases) ||
        containsPhrase(text, swahiliPhrases)
    ) {
        return "language_selection";
    }

    // 2. Human agent requests
    const humanAgentPhrases = [
        "agent",
        "talk to an agent",
        "speak to an agent",
        "forward me to an agent",
        "forward me to customer service",
        "connect me with an agent",
        "connect me with customer service",
        "speak with an agent",
        "talk with an agent",
        "escalate me to an agent",
        "transfer me to an agent",
        "connect me to an agent",
        "send me to an agent",
        "i want an agent",
        "i need an agent",
        "get me an agent",
        "customer care",
        "customer service",
        "real person",
        "talk to someone",
        "speak to someone",
        "representative",
        "call me",
        "agent please",
        "talk to customer care",
        "speak to customer care",
        "live agent"
    ];

    if (containsPhrase(text, humanAgentPhrases)) {
        return "human_agent";
    }

    // 3. Order tracking
    const orderTrackingPhrases = [
        "track my order",
        "tracking my order",
        "where is my order",
        "order status",
        "delivery status",
        "my delivery",
        "order yangu",
        "order imefika wapi",
        "order number",
        "delivery date"
    ];

    if (containsPhrase(text, orderTrackingPhrases)) {
        return "order_tracking";
    }

    // 4. Payment assistance
    const paymentPhrases = [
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
        "token",
        "malipo",
        "kulipa",
        "nimelipa",
        "nmelipa",
        "nmelipia",
        "payment failed"
    ];

    if (containsPhrase(text, paymentPhrases)) {
        return "payment_assistance";
    }

    // 5. Warranty support
    const warrantyPhrases = [
        "warranty",
        "guarantee",
        "warranty claim",
        "warranty period",
        "repair under warranty",
        "replacement under warranty"
    ];

    if (containsPhrase(text, warrantyPhrases)) {
        return "warranty_support";
    }

    // 6. Technical support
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
        "haiwaki",
        "imeharibika",
        "haifanyi",
        "overheating"
    ];

    if (containsPhrase(text, technicalKeywords)) {
        return "technical_support";
    }

    // 7. Sales enquiries and product catalogue
    const salesEnquiryPhrases = [
        // English
        "what products do you sell",
        "what products do you have",
        "what solar products do you have",
        "what can i buy",
        "products available",
        "product available",
        "dlight products",
        "d.light products",
        "i want to buy",
        "i want to purchase",
        "looking to buy solar",
        "looking to purchase solar",
        "interested in buying solar",
        "interested in purchasing solar",
        "what solar products do you sell",
        "which products do you sell",
        "what products are available",
        "which products are available",
        "show me your products",
        "show me available products",
        "list your products",
        "list of products",
        "your product catalogue",
        "product catalogue",
        "product catalog",
        "solar product catalogue",
        "solar products",
        "products you sell",
        "available solar products",
        "what solar systems do you have",
        "what solar systems do you sell",
        "i need solar",
        "i want solar",

        // Swahili
        "mnauza solar",
        "mnauza",
        "nataka kununua solar",
        "nataka kununua",
        "nataka solar",
        "ninataka kununua solar",
        "ningependa kununua solar",
        "nahitaji solar",
        "nataka kununua bidhaa",
        "mna solar gani",
        "mko na solar gani",
        "mko na bidhaa gani",
        "mna bidhaa gani",
        "mna bidhaa",
        "bei ya solar",
        "bei ya panel",
        "bei ya bidhaa",
        "ningependa solar",
        "naomba solar",
        "naeza ona solar",
        "naweza ona solar",
        "nataka kuona solar",
        "solar gani mnauza",
        "solar mnauza gani"
    ];

    if (containsPhrase(text, salesEnquiryPhrases)) {
        return "sales_enquiry";
    }

    // 8. Product information and specifications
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
        "available features",
        "price of",
        "cost of",
        "how much is"
    ];

    if (
        containsPhrase(text, productInformationKeywords) ||
        /^(what|how) about\s+/.test(text)
    ) {
        return "product_information";
    }

    // 11. Farewell
    const farewellPhrases = [
        "bye",
        "goodbye",
        "see you",
        "kwa heri",
        "tuonane",
        "tutaonana"
    ];

    if (farewellPhrases.includes(text)) {
        return "farewell";
    }

    // 12. Bot identity
    const identityPhrases = [
        "who are you",
        "what is dicss",
        "what can you do",
        "how can you help"
    ];

    if (containsPhrase(text, identityPhrases)) {
        return "identity";
    }

    // 13. General assistance
    const generalHelpPhrases = [
        "need help",
        "need assistance",
        "help with",
        "assist me",
        "can you help",
        "kuuliza",
        "question",
        "enquiry about",
        "inquiry about",
        "help me"
    ];

    if (containsPhrase(text, generalHelpPhrases)) {
        return "general_help";
    }

    return "unknown";
};

module.exports = { detectIntent, detectSocialIntent };
