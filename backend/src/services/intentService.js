
/**
 * DICSS - D.light Intelligent Customer Support System
 * Intent Detection Service
 *
 * Responsibilities:
 * 1. Social conversations
 * 2. Language selection
 * 3. Human agent requests
 * 4. Sales enquiries
 * 5. Product information
 * 6. Order tracking
 * 7. Payment assistance
 * 8. Warranty support
 * 9. Technical support
 * 10. General assistance
 */

// =====================================================
// 1. TEXT NORMALISATION
// =====================================================

const normalizeText = message => {
    if (typeof message !== "string") return "";

    return message
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[!?,.;:]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
};

// =====================================================
// 2. PHRASE MATCHING
// =====================================================

const containsPhrase = (text, phrases) => {
    return phrases.some(phrase => {
        const normalizedPhrase = normalizeText(phrase);

        return (
            text === normalizedPhrase ||
            text.includes(normalizedPhrase)
        );
    });
};

// =====================================================
// 3. SOCIAL CONVERSATION DETECTION
// =====================================================

const detectSocialIntent = message => {
    const text = normalizeText(message);
    if (!text) return null;

    // Greetings
    const greetings = [
        "hi",
        "hello",
        "hello dicss",
        "hey",
        "habari",
        "habari yako",
        "habari za leo",
        "habari za asubuhi",
        "habari za jioni",
        "jambo",
        "niaje",
        "sasa",
        "mambo",
        "mambo vipi",
        "ukoje",
        "uko aje",
        "mko aje",
        "vipi",
        "good morning",
        "good afternoon",
        "good evening",
        "how are you",
        "how are you doing",
        "how have you been"
    ];

    // Acknowledgements
    const acknowledgements = [
        "okay",
        "ok",
        "alright",
        "understood",
        "i understand",
        "got it",
        "sawa",
        "poa",
        "nimeelewa",
        "nimekupata",
        "ni sawa",
        "ndio",
        "ndiyo",
        "naam",
        "yes",
        "sure",
        "fine",
        "cool",
        "as you say"
    ];

    // Appreciation
    const appreciation = [
        "thanks",
        "thank you",
        "thank you very much",
        "thanks a lot",
        "asante",
        "asante sana",
        "shukran",
        "nashukuru"
    ];

    // Farewell
    const farewells = [
        "bye",
        "goodbye",
        "see you",
        "see you later",
        "kwa heri",
        "tuonane",
        "tutaonana",
        "usiku mwema",
        "lala salama"
    ];

    if (greetings.includes(text)) {
        return "greeting";
    }

    if (acknowledgements.includes(text)) {
        return "acknowledgement";
    }

    if (appreciation.includes(text)) {
        return "thanks";
    }

    if (farewells.includes(text)) {
        return "farewell";
    }

    return null;
};

// =====================================================
// 4. LANGUAGE SELECTION
// =====================================================

const detectLanguageSelection = text => {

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

    return null;
};

// =====================================================
// 5. HUMAN AGENT DETECTION
// =====================================================

const detectHumanAgentIntent = text => {

    const phrases = [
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
        "live agent",
        "nataka kuongea na mtu",
        "nataka kuongea na agent",
        "naomba kuongea na customer care",
        "niunganishe na agent",
        "nipe agent",
        "naomba kupigiwa simu"
    ];

    return containsPhrase(text, phrases)
        ? "human_agent"
        : null;
};

// =====================================================
// 6. SALES ENQUIRY DETECTION
// =====================================================

const detectSalesIntent = text => {

    const phrases = [
        // English sales enquiries
        "what products do you sell",
        "what products do you have",
        "what solar products do you have",
        "what can i buy",
        "products available",
        "product available",
        "dlight products",
        "d light products",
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
        "i need a solar system",
        "i want to buy a solar system",

        // Swahili sales enquiries
        "mnauza solar",
        "mnauza",
        "mna solar",
        "mna solar gani",
        "mko na solar gani",
        "mko na bidhaa gani",
        "mna bidhaa gani",
        "mna bidhaa",
        "nataka kununua solar",
        "nataka kununua",
        "ninataka kununua solar",
        "ningependa kununua solar",
        "nahitaji solar",
        "nataka solar",
        "nataka kununua bidhaa",
        "bei ya solar",
        "bei ya panel",
        "bei ya bidhaa",
        "ningependa solar",
        "naomba solar",
        "naweza ona solar",
        "naeza ona solar",
        "nataka kuona solar",
        "solar gani mnauza",
        "solar mnauza gani",
        "nataka kununua taa ya solar",
        "nataka kununua mfumo wa solar"
    ];

    return containsPhrase(text, phrases)
        ? "sales_enquiry"
        : null;
};

// =====================================================
// 7. PRODUCT INFORMATION DETECTION
// =====================================================

const detectProductInformationIntent = text => {
    if (/^(what|how) about\s+/.test(text)) return "product_information";

    const phrases = [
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
        "radio",
        "bluetooth",
        "mp3",
        "bulbs",
        "tube light",
        "accessories",
        "available features",
        "price of",
        "cost of",
        "how much is",
        "bei ya",
        "inafanya kazi aje",
        "inaweza",
        "ina masaa mangapi",
        "ina chaji",
        "betri yake",
        "mwanga wake",
        "inaweza chaji simu"
    ];

    return containsPhrase(text, phrases)
        ? "product_information"
        : null;
};

// =====================================================
// 8. ORDER TRACKING
// =====================================================

const detectOrderIntent = text => {

    const phrases = [
        "track my order",
        "tracking my order",
        "where is my order",
        "order status",
        "delivery status",
        "my delivery",
        "order yangu",
        "order imefika wapi",
        "order number",
        "delivery date",
        "mzigo wangu uko wapi",
        "bidhaa yangu imefika",
        "delivery lini",
        "order yangu iko wapi"
    ];

    return containsPhrase(text, phrases)
        ? "order_tracking"
        : null;
};

// =====================================================
// 9. PAYMENT ASSISTANCE
// =====================================================

const detectPaymentIntent = text => {

    const phrases = [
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
        "payment failed",
        "pesa haijaingia",
        "nimetuma pesa",
        "malipo yangu",
        "deni langu",
        "namba ya kulipa"
    ];

    return containsPhrase(text, phrases)
        ? "payment_assistance"
        : null;
};

// =====================================================
// 10. WARRANTY SUPPORT
// =====================================================

const detectWarrantyIntent = text => {

    const phrases = [
        "warranty",
        "guarantee",
        "warranty claim",
        "warranty period",
        "repair under warranty",
        "replacement under warranty",
        "dhamana",
        "bidhaa iko kwa warranty",
        "bidhaa yangu bado iko kwa warranty"
    ];

    return containsPhrase(text, phrases)
        ? "warranty_support"
        : null;
};

// =====================================================
// 11. TECHNICAL SUPPORT
// =====================================================

const detectTechnicalIntent = text => {

    const phrases = [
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
        "haichaji",
        "haingii chaji",
        "taa haiwaki",
        "betri imeharibika",
        "inazima yenyewe",
        "inapata joto",
        "overheating"
    ];

    return containsPhrase(text, phrases)
        ? "technical_support"
        : null;
};

// =====================================================
// 12. BOT IDENTITY
// =====================================================

const detectIdentityIntent = text => {

    const phrases = [
        "who are you",
        "what is dicss",
        "what can you do",
        "how can you help",
        "wewe ni nani",
        "unaitwa nani",
        "unaweza nisaidia aje"
    ];

    return containsPhrase(text, phrases)
        ? "identity"
        : null;
};

// =====================================================
// 13. GENERAL ASSISTANCE
// =====================================================

const detectGeneralHelpIntent = text => {

    const phrases = [
        "need help",
        "need assistance",
        "help with",
        "assist me",
        "can you help",
        "uliza",
        "question",
        "enquiry about",
        "inquiry about",
        "help me",
        "naomba msaada",
        "nahitaji msaada",
        "nisaidie",
        "naomba kuuliza"
    ];

    return containsPhrase(text, phrases)
        ? "general_help"
        : null;
};

// =====================================================
// 14. MAIN INTENT DETECTOR
// =====================================================

const detectIntent = message => {

    const text = normalizeText(message);

    if (!text) {
        return "unknown";
    }

    // Social conversation
    const socialIntent = detectSocialIntent(text);

    if (socialIntent) {
        return socialIntent;
    }

    // Language selection
    const languageIntent = detectLanguageSelection(text);

    if (languageIntent) {
        return languageIntent;
    }

    // Human agent requests
    const agentIntent = detectHumanAgentIntent(text);

    if (agentIntent) {
        return agentIntent;
    }

    // Payment
    const paymentIntent = detectPaymentIntent(text);

    if (paymentIntent) {
        return paymentIntent;
    }

    // Warranty
    const warrantyIntent = detectWarrantyIntent(text);

    if (warrantyIntent) {
        return warrantyIntent;
    }

    // Technical support
    const technicalIntent = detectTechnicalIntent(text);

    if (technicalIntent) {
        return technicalIntent;
    }

    // Order tracking
    const orderIntent = detectOrderIntent(text);

    if (orderIntent) {
        return orderIntent;
    }

    // Sales enquiries
    const salesIntent = detectSalesIntent(text);

    if (salesIntent) {
        return salesIntent;
    }

    // Product information
    const productIntent = detectProductInformationIntent(text);

    if (productIntent) {
        return productIntent;
    }

    // Bot identity
    const identityIntent = detectIdentityIntent(text);

    if (identityIntent) {
        return identityIntent;
    }

    // General assistance
    const helpIntent = detectGeneralHelpIntent(text);

    if (helpIntent) {
        return helpIntent;
    }

    return "unknown";
};

// =====================================================
// 15. EXPORTS
// =====================================================

module.exports = {
    detectIntent,
    detectSocialIntent,
    normalizeText
};
