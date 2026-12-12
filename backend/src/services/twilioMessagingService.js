const sendWhatsAppMessage = async ({ to, body }) => {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_WHATSAPP_FROM;

    if (!accountSid || !authToken || !from) {
        const error = new Error("Outbound WhatsApp is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM.");
        error.statusCode = 503;
        throw error;
    }

    const form = new URLSearchParams({ From: from, To: to.startsWith("whatsapp:") ? to : `whatsapp:${to}`, Body: body });
    const authorization = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
        method: "POST",
        headers: {
            Authorization: `Basic ${authorization}`,
            "Content-Type": "application/x-www-form-urlencoded"
        },
        body: form
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(result.message || `Twilio rejected the message (${response.status}).`);
        error.statusCode = response.status >= 500 ? 502 : 400;
        throw error;
    }
    return { sid: result.sid, status: result.status };
};

module.exports = { sendWhatsAppMessage };
