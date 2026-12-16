const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { generateAIResponse, generateMockResponse, getGuideSteps, isUrgentSafetyIssue, hasCompletedDiagnostics, getLocalizedResponse } = require("./aiService");
const { detectIntent, detectSocialIntent } = require("../intentService");
const { detectLanguage, detectRequestedLanguage } = require("../languageService");

const productContext = {
    language: "en",
    intent: "technical_support",
    product: "D10",
    approvedKnowledge: [{
        type: "product_knowledge",
        data: {
            product: { product_name: "D10", model_number: "D10" },
            specifications: [],
            troubleshootingGuides: [{
                issue_title: "not charging",
                issue_description: "The product is not charging",
                troubleshooting_steps: ["Check that the charging cable is firmly connected.", "Inspect the charging port for visible debris."]
            }]
        }
    }]
};

test("a bare approved model name returns its saved product description", () => {
    const reply = generateMockResponse("A2", {
        intent: "product_information",
        product: "A2",
        approvedKnowledge: [{ type: "product_knowledge", data: {
            product: { product_name: "A2", model_number: "A2", description: "4X Brighter than kerosene" },
            specifications: [
                { specification_name: "Brightness", specification_value: "3 times brighter than kerosene" },
                { specification_name: "Design", specification_value: "Portable light with adjustable stand" }
            ],
            troubleshootingGuides: []
        }}]
    });
    assert.equal(reply, "Regarding A2, 4X Brighter than kerosene");
});

test("what-about follow-ups return only the selected model's approved details", () => {
    assert.equal(detectSocialIntent("  Hello DICSS!  "), "greeting");
    assert.equal(detectIntent("what about D10 Neo"), "product_information");
    const reply = generateMockResponse("what about D10 Neo", {
        intent: "product_information",
        product: "D10 Neo",
        approvedKnowledge: [{ type: "product_knowledge", data: {
            product: { product_name: "D10 Neo", model_number: "D10 Neo", description: "Run time is 4hours" },
            specifications: [
                { specification_name: "Runtime - High Setting", specification_value: "8 hours" },
                { specification_name: "Runtime - Low Setting", specification_value: "16 hours" },
                { specification_name: "Brightness", specification_value: "24 times brighter than kerosene" }
            ],
            troubleshootingGuides: []
        }}]
    });
    assert.match(reply, /Regarding D10 Neo/);
    assert.match(reply, /Runtime - High Setting: 8 hours/);
    assert.match(reply, /Runtime - Low Setting: 16 hours/);
    assert.match(reply, /24 times brighter than kerosene/);
    assert.doesNotMatch(reply, /20 times brighter|Runtime - High Setting: 4 hours/i);
});

test("approved product descriptions can answer product information without specifications", () => {
    const reply = generateMockResponse("Tell me about D10", {
        intent: "product_information",
        approvedKnowledge: [{ type: "product_knowledge", data: {
            product: { product_name: "D10", model_number: "D10", description: "Portable solar lantern with phone charging." },
            specifications: [],
            troubleshootingGuides: []
        }}]
    });
    assert.equal(reply, "Regarding D10, Portable solar lantern with phone charging.");
});

test("technical support gives only one approved troubleshooting step per turn", () => {
    const first = generateMockResponse("My D10 is not charging", productContext);
    assert.equal(first, "Check that the charging cable is firmly connected. What happens after you try that?");
    assert.equal((first.match(/\?/g) || []).length, 1);
});

test("history advances to the next step and does not repeat the first", () => {
    const history = [
        { sender_type: "customer", message_text: "My D10 is not charging", detected_intent: "technical_support" },
        { sender_type: "bot", message_text: "Check that the charging cable is firmly connected. Please try this step and tell me what happens.", detected_intent: "technical_support" },
        { sender_type: "customer", message_text: "It is connected", detected_intent: "unknown" },
        { sender_type: "bot", message_text: "Inspect the charging port for visible debris. What happens after you try that?", detected_intent: "technical_support" },
        { sender_type: "customer", message_text: "Still not charging", detected_intent: "technical_support" }
    ];
    const next = generateMockResponse("Still not charging", { ...productContext, conversationHistory: history });
    assert.match(next, /what indicator light do you currently see/i);
    assert.equal((next.match(/\?/g) || []).length, 1);
});

test("product-name follow-up resumes the original charging issue and uses the approved guide", () => {
    const history = [
        { sender_type: "customer", message_text: "My solar is not charging", detected_intent: "technical_support", identified_product: "unknown" },
        { sender_type: "bot", message_text: "Which D.light product are you using?", detected_intent: "unknown" },
        { sender_type: "customer", message_text: "D10 solar", detected_intent: "unknown", identified_product: "unknown" }
    ];
    const reply = generateMockResponse("D10 solar", {
        ...productContext,
        product: "D10",
        intent: "unknown",
        conversationHistory: history
    });
    assert.match(reply, /charging cable is firmly connected/i);
    assert.match(reply, /what happens after you try that/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("unknown answer continues troubleshooting from previous technical turn", () => {
    const history = [
        { sender_type: "customer", message_text: "My D10 is not charging", detected_intent: "technical_support", identified_product: "D10" },
        { sender_type: "bot", message_text: "Which D.light product are you using?", detected_intent: "unknown" },
        { sender_type: "customer", message_text: "D10 solar", detected_intent: "unknown", identified_product: "D10" }
    ];
    const reply = generateMockResponse("Yes", { language: "en", intent: "unknown", product: "unknown", conversationHistory: history });
    assert.match(reply, /indicator light/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("troubleshooting text is split into individual approved steps", () => {
    assert.deepEqual(getGuideSteps({ troubleshooting_steps: "1. Check the cable.\n2. Inspect the port." }), ["Check the cable.", "Inspect the port."]);
});

test("technical support with no approved guide asks one question and invents no steps", () => {
    const reply = generateMockResponse("My solar system has a problem", { intent: "technical_support", product: "Solar Home System", language: "en", approvedKnowledge: [] });
    assert.match(reply, /indicator light/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("the final diagnostic question advances instead of repeating", () => {
    const history = [];
    for (const [question, answer] of [
        ["What indicator light do you currently see on the product?", "RED"],
        ["When did you first notice this problem?", "TODAY"],
        ["Does the problem happen every time you use the product?", "Just today"],
        ["Is the product showing any unusual sound, smell, or heat?", "no sound"],
        ["Have you noticed any unusual smell from the product?", "none of the above"],
        ["Does the product feel unusually hot?", "nothing unusual"]
    ]) {
        history.push({ sender_type: "bot", message_text: question, detected_intent: "technical_support" });
        history.push({ sender_type: "customer", message_text: answer, detected_intent: "unknown" });
    }
    const next = generateMockResponse("nothing", { intent: "technical_support", product: "D10", language: "en", conversationHistory: history });
    assert.match(next, /unresolved|escalating/i);
    assert.equal(hasCompletedDiagnostics(history), true);
});

test("unusual smell, smoke, sparks, and excess heat are urgent while explicit negatives are not", () => {
    for (const message of ["I can feel some unusual smell", "there is smoke", "I see sparks", "the unit is too hot"]) {
        assert.equal(isUrgentSafetyIssue(message), true, message);
    }
    for (const message of ["no sound", "no unusual smell", "none of the above", "nothing unusual"]) {
        assert.equal(isUrgentSafetyIssue(message), false, message);
    }
});

test("a safety report stops diagnostics and provides immediate precautionary guidance", () => {
    const reply = generateMockResponse("i can feel some unusual smell", { intent: "technical_support", product: "D10" });
    assert.match(reply, /stop using and charging/i);
    assert.match(reply, /escalating/i);
    assert.equal((reply.match(/\?/g) || []).length, 0);
});

test("after safety escalation, later messages do not restart troubleshooting", () => {
    const reply = generateMockResponse("nothing", { intent: "technical_support", product: "D10", safetyEscalatedPreviously: true });
    assert.match(reply, /safety concern has been sent/i);
    assert.doesNotMatch(reply, /indicator light/i);
});

test("recognizes common conversational intents", () => {
    assert.equal(detectIntent("Hello DICSS"), "greeting");
    assert.equal(detectIntent("Asante sana"), "thanks");
    assert.equal(detectIntent("Goodbye"), "farewell");
    assert.equal(detectIntent("Who are you?"), "identity");
    assert.equal(detectIntent("Help me"), "general_help");
});

test("detects requested response language and uses it for localized greeting", () => {
    assert.equal(detectRequestedLanguage("Please reply in Kiswahili"), "sw");
    assert.equal(detectLanguage("Please reply in Kiswahili"), "sw");
    const reply = getLocalizedResponse("greeting", { language: "en", responseLanguage: "sw" });
    assert.match(reply, /Habari/);
});

test("detects ordinary Kiswahili and Sheng messages more reliably", () => {
    assert.equal(detectLanguage("D10 yangu haiwaki leo"), "sw");
    assert.equal(detectLanguage("Niaje maze, D10 haichaji sai"), "sheng");
});

test("mock general intents respond in selected language", () => {
    const reply = generateMockResponse("Hello DICSS", { intent: "greeting", language: "en", responseLanguage: "sw" });
    assert.match(reply, /Habari/);
});

test("social intents separate greetings, acknowledgements, and thanks from support intents", () => {
    for (const phrase of ["Hello", "Habari", "Uko aje?", "How are you?"]) {
        assert.equal(detectSocialIntent(phrase), "greeting", phrase);
        assert.equal(detectIntent(phrase), "greeting", phrase);
    }
    for (const phrase of ["Okay", "sawa", "poa", "nimeelewa"]) {
        assert.equal(detectSocialIntent(phrase), "acknowledgement", phrase);
        assert.equal(detectIntent(phrase), "acknowledgement", phrase);
    }
    for (const phrase of ["Thanks", "asante", "shukran"]) {
        assert.equal(detectSocialIntent(phrase), "thanks", phrase);
        assert.equal(detectIntent(phrase), "thanks", phrase);
    }
    assert.equal(detectSocialIntent("I need payment help"), null);
    assert.equal(detectIntent("I need payment help"), "payment_assistance");
    assert.equal(detectIntent("i want to buy solar"), "sales_enquiry");
    assert.equal(detectIntent("My D10 is not charging"), "technical_support");
});

test("mock mode can be selected explicitly without changing the default AI mode", () => {
    const aiServicePath = path.resolve(__dirname, "aiService.js");
    const output = execFileSync(process.execPath, ["-e", `
        const ai = require(${JSON.stringify(aiServicePath)});
        ai.generateAIResponse("sawa", { intent: "acknowledgement", responseLanguage: "sw" })
            .then(reply => process.stdout.write(reply));
    `], {
        env: { ...process.env, AI_MODE: "mock" },
        encoding: "utf8"
    });
    assert.match(output, /nimeelewa/i);
});

test("Gemini mode does not invoke mock for controlled intents or missing knowledge", () => {
    const source = require("node:fs").readFileSync(path.resolve(__dirname, "aiService.js"), "utf8");
    const entry = source.slice(source.indexOf("const generateAIResponse = async"), source.indexOf("// 20. EXPORT FUNCTIONS"));
    assert.match(entry, /if \(AI_MODE === "gemini"\)\s*\{[\s\S]*?await generateGeminiResponse\(message, context\)/);
    assert.doesNotMatch(entry, /AI_MODE === "gemini"[\s\S]*?return generateMockResponse/);
    assert.doesNotMatch(entry, /falling back to MOCK|Gemini failed\. DICSS is falling back/i);
    assert.match(entry, /Gemini response generated successfully/);
    assert.match(require("node:fs").readFileSync(path.resolve(__dirname, "aiService.js"), "utf8"), /httpOptions: \{ timeout: Number\(process\.env\.GEMINI_REQUEST_TIMEOUT_MS \|\| 12000\) \}/);
});

test("acknowledgements receive a brief localized response", () => {
    const english = generateMockResponse("Okay", { intent: "acknowledgement", responseLanguage: "en" });
    const swahili = generateMockResponse("Sawa", { intent: "acknowledgement", responseLanguage: "sw" });
    assert.match(english, /Understood/i);
    assert.match(swahili, /nimeelewa/i);
});

test("common greeting, thanks, farewell, identity, and general-help intents are detected", () => {
    assert.equal(detectIntent("Hello DICSS"), "greeting");
    assert.equal(detectIntent("Asante sana"), "thanks");
    assert.equal(detectIntent("Goodbye"), "farewell");
    assert.equal(detectIntent("Who are you?"), "identity");
    assert.equal(detectIntent("Help me"), "general_help");
});

test("explicit language request controls the reply language", () => {
    const request = "Please reply in Kiswahili";
    assert.equal(detectRequestedLanguage(request), "sw");
    assert.equal(detectLanguage(request), "sw");
    const reply = generateMockResponse("Hello DICSS", { intent: "greeting", language: "en", responseLanguage: "sw" });
    assert.match(reply, /Habari/);
});

test("language detection handles common Kiswahili and Sheng product messages", () => {
    assert.equal(detectLanguage("D10 yangu haiwaki leo"), "sw");
    assert.equal(detectLanguage("Niaje maze, D10 haichaji sai"), "sheng");
});

test("general mock responses are available in Kiswahili, Sheng, and mixed language", () => {
    assert.match(getLocalizedResponse("thanks", { language: "sw" }), /Karibu/);
    assert.match(getLocalizedResponse("greeting", { language: "sheng" }), /Niaje/);
    assert.match(getLocalizedResponse("general_help", { language: "mixed" }), /help/);
});

test("the reported language selection, solar purchase, and agent-transfer messages route correctly", () => {
    const language = "Proceed in English";
    const sales = "What solar products do you sell?";
    const transfer = "Forward me to an agent";
    assert.equal(detectIntent(language), "language_selection");
    assert.equal(detectRequestedLanguage(language), "en");
    assert.equal(detectIntent(sales), "sales_enquiry");
    assert.equal(detectIntent(transfer), "human_agent");
});

test("language selection receives an acknowledgement instead of a generic prompt", () => {
    const reply = generateMockResponse("Proceed in English", { intent: "language_selection", language: "en", responseLanguage: "en" });
    assert.match(reply, /continue assisting you in English/i);
});

test("sales enquiry lists only the approved catalogue passed in context", () => {
    const reply = generateMockResponse("What solar products do you sell?", {
        intent: "sales_enquiry",
        responseLanguage: "en",
        approvedCatalog: [{ product_name: "D10", model_number: "D10" }, { product_name: "D10 Neo", model_number: "D10 Neo" }]
    });
    assert.match(reply, /D10, D10 Neo/);
    assert.doesNotMatch(reply, /D500/);
});

test("agent-transfer request receives a direct handoff message", () => {
    const reply = generateMockResponse("Forward me to an agent", { intent: "human_agent", responseLanguage: "en" });
    assert.match(reply, /connect you with a customer support agent/i);
});

test("human-agent intent remains an escalation handoff response", () => {
    const reply = generateMockResponse("I want a human agent", { intent: "human_agent" });
    assert.match(reply, /support agent|human assistance/i);
});
