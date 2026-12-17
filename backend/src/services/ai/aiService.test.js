
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const {
    generateAIResponse,
    getGuideSteps,
    isUrgentSafetyIssue,
    hasCompletedDiagnostics
} = require("./aiService");

const {
    detectIntent,
    detectSocialIntent
} = require("../intentService");

const {
    detectLanguage,
    detectRequestedLanguage
} = require("../languageService");


// ==========================================
// 1. GEMINI-ONLY CONFIGURATION
// ==========================================

test("DICSS rejects MOCK mode", () => {
    const aiServicePath = path.resolve(
        __dirname,
        "aiService.js"
    );

    assert.throws(() => {
        execFileSync(
            process.execPath,
            ["-e", `
                require(${JSON.stringify(aiServicePath)});
            `],
            {
                env: {
                    ...process.env,
                    AI_MODE: "mock"
                },
                encoding: "utf8",
                stdio: "pipe"
            }
        );
    }, /Command failed|only supports Gemini/i);
});


test("DICSS rejects unsupported AI engines", () => {
    const aiServicePath = path.resolve(
        __dirname,
        "aiService.js"
    );

    assert.throws(() => {
        execFileSync(
            process.execPath,
            ["-e", `
                require(${JSON.stringify(aiServicePath)});
            `],
            {
                env: {
                    ...process.env,
                    AI_MODE: "openai"
                },
                encoding: "utf8",
                stdio: "pipe"
            }
        );
    }, /Command failed|only supports Gemini/i);
});


// ==========================================
// 2. INPUT VALIDATION
// ==========================================

test("AI response generation rejects empty messages", async () => {
    await assert.rejects(
        generateAIResponse(""),
        /valid customer message is required/i
    );

    await assert.rejects(
        generateAIResponse("   "),
        /valid customer message is required/i
    );

    await assert.rejects(
        generateAIResponse(null),
        /valid customer message is required/i
    );
});


// ==========================================
// 3. APPROVED TROUBLESHOOTING GUIDES
// ==========================================

test("troubleshooting text is split into individual approved steps", () => {
    const steps = getGuideSteps({
        troubleshooting_steps:
            "1. Check the cable.\n2. Inspect the port."
    });

    assert.deepEqual(steps, [
        "Check the cable.",
        "Inspect the port."
    ]);
});


test("troubleshooting steps support JSON arrays", () => {
    const steps = getGuideSteps({
        troubleshooting_steps: JSON.stringify([
            "Check the cable.",
            "Inspect the charging port."
        ])
    });

    assert.deepEqual(steps, [
        "Check the cable.",
        "Inspect the charging port."
    ]);
});


test("troubleshooting steps support arrays directly", () => {
    const steps = getGuideSteps({
        troubleshooting_steps: [
            "Check the cable.",
            "Inspect the port."
        ]
    });

    assert.deepEqual(steps, [
        "Check the cable.",
        "Inspect the port."
    ]);
});


test("troubleshooting steps support object values", () => {
    const steps = getGuideSteps({
        troubleshooting_steps: {
            first: "Check the cable.",
            second: "Inspect the port."
        }
    });

    assert.deepEqual(steps, [
        "Check the cable.",
        "Inspect the port."
    ]);
});


test("empty or missing troubleshooting guides return an empty array", () => {
    assert.deepEqual(getGuideSteps({}), []);
    assert.deepEqual(getGuideSteps(null), []);
    assert.deepEqual(getGuideSteps({
        troubleshooting_steps: ""
    }), []);
});


// ==========================================
// 4. DIAGNOSTIC TRACKING
// ==========================================

test("diagnostic history recognizes answered questions", () => {
    const history = [
        {
            sender_type: "bot",
            message_text:
                "What indicator light do you currently see on the product?"
        },
        {
            sender_type: "customer",
            message_text: "Red light"
        },
        {
            sender_type: "bot",
            message_text:
                "When did you first notice this problem?"
        },
        {
            sender_type: "customer",
            message_text: "Yesterday"
        }
    ];

    assert.equal(
        hasCompletedDiagnostics(history),
        false
    );
});


test("all six diagnostic questions are recognized in conversation history", () => {
    const exchanges = [
        [
            "What indicator light do you currently see on the product?",
            "Red light"
        ],
        [
            "When did you first notice this problem?",
            "Yesterday"
        ],
        [
            "Does the problem happen every time you use the product?",
            "Sometimes"
        ],
        [
            "Have you noticed any unusual sound from the product?",
            "No unusual sound"
        ],
        [
            "Have you noticed any unusual smell from the product?",
            "No unusual smell"
        ],
        [
            "Does the product feel unusually hot?",
            "No unusual heat"
        ]
    ];

    const history = [];

    for (const [question, answer] of exchanges) {
        history.push({
            sender_type: "bot",
            message_text: question,
            detected_intent: "technical_support"
        });

        history.push({
            sender_type: "customer",
            message_text: answer,
            detected_intent: "unknown"
        });
    }

    assert.equal(
        hasCompletedDiagnostics(history),
        true
    );
});


test("empty diagnostic history is not considered complete", () => {
    assert.equal(
        hasCompletedDiagnostics([]),
        false
    );
});


// ==========================================
// 5. SAFETY DETECTION
// ==========================================

test("unusual smell, smoke, sparks and excess heat are urgent", () => {
    const dangerousMessages = [
        "I can feel some unusual smell",
        "There is smoke",
        "I see sparks",
        "The unit is too hot",
        "I am getting an electric shock",
        "There is a burning smell",
        "The product is overheating",
        "Kifaa kinatoa moshi"
    ];

    for (const message of dangerousMessages) {
        assert.equal(
            isUrgentSafetyIssue(message),
            true,
            message
        );
    }
});


test("explicit negative safety responses are not treated as urgent", () => {
    const safeMessages = [
        "no sound",
        "no unusual smell",
        "none of the above",
        "nothing unusual",
        "I don't smell anything"
    ];

    for (const message of safeMessages) {
        assert.equal(
            isUrgentSafetyIssue(message),
            false,
            message
        );
    }
});


test("urgent safety reports receive immediate precautionary guidance", async () => {
    const reply = await generateAIResponse(
        "There is smoke coming from my D10",
        {
            intent: "technical_support",
            product: "D10"
        }
    );

    assert.match(
        reply,
        /stop using and charging/i
    );

    assert.match(
        reply,
        /do not use it again/i
    );

    assert.equal(
        (reply.match(/\?/g) || []).length,
        0
    );
});


test("previously escalated safety concerns do not restart troubleshooting", async () => {
    const reply = await generateAIResponse(
        "Can I use it now?",
        {
            intent: "technical_support",
            product: "D10",
            safetyEscalatedPreviously: true
        }
    );

    assert.match(
        reply,
        /safety concern has been flagged/i
    );

    assert.match(
        reply,
        /keep the product switched off/i
    );

    assert.doesNotMatch(
        reply,
        /indicator light/i
    );
});


// ==========================================
// 6. LANGUAGE DETECTION
// ==========================================

test("detects explicit Kiswahili language requests", () => {
    const message = "Please reply in Kiswahili";

    assert.equal(
        detectRequestedLanguage(message),
        "sw"
    );

    assert.equal(
        detectLanguage(message),
        "sw"
    );
});


test("detects explicit English language requests", () => {
    const message = "Proceed in English";

    assert.equal(
        detectRequestedLanguage(message),
        "en"
    );

    assert.equal(
        detectIntent(message),
        "language_selection"
    );
});


test("detects ordinary Kiswahili product messages", () => {
    assert.equal(
        detectLanguage("D10 yangu haiwaki leo"),
        "sw"
    );
});


test("detects common Sheng product messages", () => {
    assert.equal(
        detectLanguage("Niaje maze, D10 haichaji sai"),
        "sheng"
    );
});


// ==========================================
// 7. CUSTOMER INTENT DETECTION
// ==========================================

test("recognizes common conversational intents", () => {
    assert.equal(
        detectIntent("Hello DICSS"),
        "greeting"
    );

    assert.equal(
        detectIntent("Asante sana"),
        "thanks"
    );

    assert.equal(
        detectIntent("Goodbye"),
        "farewell"
    );

    assert.equal(
        detectIntent("Who are you?"),
        "identity"
    );

    assert.equal(
        detectIntent("Help me"),
        "general_help"
    );
});


test("social intent detection distinguishes greetings, acknowledgements and thanks", () => {
    for (const phrase of [
        "Hello",
        "Habari",
        "Uko aje?",
        "How are you?"
    ]) {
        assert.equal(
            detectSocialIntent(phrase),
            "greeting",
            phrase
        );

        assert.equal(
            detectIntent(phrase),
            "greeting",
            phrase
        );
    }

    for (const phrase of [
        "Okay",
        "sawa",
        "poa",
        "nimeelewa"
    ]) {
        assert.equal(
            detectSocialIntent(phrase),
            "acknowledgement",
            phrase
        );

        assert.equal(
            detectIntent(phrase),
            "acknowledgement",
            phrase
        );
    }

    for (const phrase of [
        "Thanks",
        "asante",
        "shukran"
    ]) {
        assert.equal(
            detectSocialIntent(phrase),
            "thanks",
            phrase
        );

        assert.equal(
            detectIntent(phrase),
            "thanks",
            phrase
        );
    }
});


test("does not confuse sales and support enquiries with social messages", () => {
    assert.equal(
        detectSocialIntent("I need payment help"),
        null
    );

    assert.equal(
        detectIntent("I need payment help"),
        "payment_assistance"
    );

    assert.equal(
        detectIntent("I want to buy solar"),
        "sales_enquiry"
    );

    assert.equal(
        detectIntent("My D10 is not charging"),
        "technical_support"
    );
});


test("routes product, sales and human-agent requests correctly", () => {
    assert.equal(
        detectIntent("What about D10 Neo"),
        "product_information"
    );

    assert.equal(
        detectIntent("What solar products do you sell?"),
        "sales_enquiry"
    );

    assert.equal(
        detectIntent("Forward me to an agent"),
        "human_agent"
    );
});
