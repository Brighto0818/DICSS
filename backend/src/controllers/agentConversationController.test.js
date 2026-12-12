const test = require("node:test");
const assert = require("node:assert/strict");
const { isAIPausedAfterAgentReply } = require("../services/aiPauseService");
const { sendWhatsAppMessage } = require("../services/twilioMessagingService");

const savedFetch = global.fetch;
const savedEnv = {
    sid: process.env.TWILIO_ACCOUNT_SID,
    token: process.env.TWILIO_AUTH_TOKEN,
    from: process.env.TWILIO_WHATSAPP_FROM
};

test("AI stays paused on the agent reply UTC date and resumes next date", () => {
    assert.equal(isAIPausedAfterAgentReply({ latestAgentReplyAt: "2026-12-10T08:00:00Z", customerMessageAt: "2026-12-10T23:59:00Z" }), true);
    assert.equal(isAIPausedAfterAgentReply({ latestAgentReplyAt: "2026-12-10T23:59:00Z", customerMessageAt: "2026-12-11T00:01:00Z" }), false);
    assert.equal(isAIPausedAfterAgentReply({ latestAgentReplyAt: null, customerMessageAt: "2026-12-11T00:01:00Z" }), false);
});

test("outbound reply refuses delivery when Twilio is not configured", async () => {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_WHATSAPP_FROM;
    await assert.rejects(
        sendWhatsAppMessage({ to: "+15551234567", body: "Test" }),
        error => error.statusCode === 503 && /TWILIO_ACCOUNT_SID/.test(error.message)
    );
});

test("outbound Twilio message posts WhatsApp addressing and returns accepted SID", async () => {
    process.env.TWILIO_ACCOUNT_SID = "AC-test-account";
    process.env.TWILIO_AUTH_TOKEN = "test-auth-token";
    process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+15550000000";
    global.fetch = async (url, options) => {
        assert.match(url, /Accounts\/AC-test-account\/Messages\.json$/);
        assert.match(options.headers.Authorization, /^Basic /);
        const body = new URLSearchParams(options.body);
        assert.equal(body.get("To"), "whatsapp:+15551234567");
        assert.equal(body.get("From"), "whatsapp:+15550000000");
        assert.equal(body.get("Body"), "Hello from the agent");
        return { ok: true, json: async () => ({ sid: "SM-test-message", status: "queued" }) };
    };
    try {
        const result = await sendWhatsAppMessage({ to: "+15551234567", body: "Hello from the agent" });
        assert.deepEqual(result, { sid: "SM-test-message", status: "queued" });
    } finally {
        global.fetch = savedFetch;
    }
});

test.after(() => {
    if (savedEnv.sid === undefined) delete process.env.TWILIO_ACCOUNT_SID; else process.env.TWILIO_ACCOUNT_SID = savedEnv.sid;
    if (savedEnv.token === undefined) delete process.env.TWILIO_AUTH_TOKEN; else process.env.TWILIO_AUTH_TOKEN = savedEnv.token;
    if (savedEnv.from === undefined) delete process.env.TWILIO_WHATSAPP_FROM; else process.env.TWILIO_WHATSAPP_FROM = savedEnv.from;
    global.fetch = savedFetch;
});
