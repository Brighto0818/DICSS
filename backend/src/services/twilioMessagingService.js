
const sendWhatsAppMessage = async ({
    to,
    body,
    mediaUrl = null
}) => {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_WHATSAPP_FROM;

    // ==========================================
    // 1. VALIDATE TWILIO CONFIGURATION
    // ==========================================

    if (!accountSid || !authToken || !from) {
        const error = new Error(
            "Outbound WhatsApp is not configured. Check TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM."
        );

        error.statusCode = 503;
        throw error;
    }

    if (!accountSid.startsWith("AC")) {
        const error = new Error(
            "Invalid Twilio Account SID."
        );

        error.statusCode = 500;
        throw error;
    }

    // ==========================================
    // 2. VALIDATE RECIPIENT
    // ==========================================

    if (
        typeof to !== "string" ||
        !to.trim()
    ) {
        const error = new Error(
            "A valid WhatsApp recipient number is required."
        );

        error.statusCode = 400;
        throw error;
    }

    // ==========================================
    // 3. VALIDATE MESSAGE BODY
    // ==========================================

    if (
        typeof body !== "string" ||
        !body.trim()
    ) {
        const error = new Error(
            "WhatsApp message body cannot be empty."
        );

        error.statusCode = 400;
        throw error;
    }

    // ==========================================
    // 4. VALIDATE OPTIONAL IMAGE URL
    // ==========================================

    if (mediaUrl !== null) {
        if (typeof mediaUrl !== "string" || !mediaUrl.trim()) {
            const error = new Error(
                "Media URL must be a valid HTTPS URL."
            );

            error.statusCode = 400;
            throw error;
        }

        try {
            const parsedUrl = new URL(mediaUrl.trim());

            if (
                parsedUrl.protocol !== "https:" ||
                !parsedUrl.hostname
            ) {
                throw new Error("Invalid media URL.");
            }

        } catch {
            const error = new Error(
                "A valid HTTPS media URL is required."
            );

            error.statusCode = 400;
            throw error;
        }
    }

    // ==========================================
    // 5. NORMALIZE WHATSAPP NUMBERS
    // ==========================================

    const recipient = to.trim().startsWith("whatsapp:")
        ? to.trim()
        : `whatsapp:${to.trim()}`;

    const sender = from.trim().startsWith("whatsapp:")
        ? from.trim()
        : `whatsapp:${from.trim()}`;

    // ==========================================
    // 6. PREPARE TWILIO MESSAGE
    // ==========================================

    const form = new URLSearchParams();

    form.append("From", sender);
    form.append("To", recipient);
    form.append("Body", body.trim());

    // Attach the actual product image.
    // Twilio fetches this URL and delivers the
    // image as WhatsApp media to the customer.

    if (mediaUrl) {
        form.append("MediaUrl", mediaUrl.trim());
    }

    // ==========================================
    // 7. CREATE TWILIO AUTHORIZATION
    // ==========================================

    const authorization = Buffer
        .from(`${accountSid}:${authToken}`)
        .toString("base64");

    const endpoint =
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;

    // ==========================================
    // 8. SEND MESSAGE TO TWILIO
    // ==========================================

    let response;

    try {
        response = await fetch(endpoint, {
            method: "POST",

            headers: {
                Authorization: `Basic ${authorization}`,
                "Content-Type": "application/x-www-form-urlencoded"
            },

            body: form,

            signal: AbortSignal.timeout(20000)
        });

    } catch (networkError) {
        console.error(
            "[TWILIO] Network request failed:",
            networkError.message
        );

        const error = new Error(
            networkError.name === "TimeoutError" ||
            networkError.name === "AbortError"
                ? "Twilio request timed out."
                : "Unable to connect to Twilio."
        );

        error.statusCode = 502;
        throw error;
    }

    // ==========================================
    // 9. PROCESS TWILIO RESPONSE
    // ==========================================

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        console.error("=================================");
        console.error("[TWILIO] Message submission failed");
        console.error("HTTP Status:", response.status);
        console.error("Twilio Code:", result.code);
        console.error("Message:", result.message);
        console.error("=================================");

        const error = new Error(
            result.message ||
            `Twilio rejected the message (${response.status}).`
        );

        error.statusCode = response.status >= 500
            ? 502
            : 400;

        error.twilioCode = result.code || null;

        throw error;
    }

    // ==========================================
    // 10. LOG SUCCESSFUL SUBMISSION
    // ==========================================

    console.log("=================================");
    console.log("[TWILIO] Message submitted successfully");
    console.log("Message SID:", result.sid);
    console.log("Status:", result.status);
    console.log("Recipient:", result.to);
    console.log("Media attached:", Boolean(mediaUrl));
    console.log("=================================");

    // ==========================================
    // 11. RETURN MESSAGE DETAILS
    // ==========================================

    return {
        sid: result.sid,
        status: result.status,
        to: result.to,
        from: result.from,
        mediaAttached: Boolean(mediaUrl)
    };
};

// ==========================================
// 12. EXPORT SERVICE
// ==========================================

module.exports = {
    sendWhatsAppMessage
};
