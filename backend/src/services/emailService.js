
const { Resend } = require("resend");

let resendClient = null;

const getResendClient = () => {
    if (!process.env.RESEND_API_KEY) {
        throw new Error("RESEND_API_KEY is not configured.");
    }

    if (!resendClient) {
        resendClient = new Resend(process.env.RESEND_API_KEY);
    }

    return resendClient;
};

const escapeHtml = (value) =>
    String(value ?? "Not provided").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]
    );

const sendEscalationNotification = async (escalationCase) => {
    if (!escalationCase || !escalationCase.id) {
        throw new Error("A valid escalation case is required.");
    }

    const recipient = process.env.ESCALATION_EMAIL;
    const sender =
        process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";

    if (!recipient) {
        console.warn(
            "[DICSS EMAIL] ESCALATION_EMAIL is missing. Notification skipped."
        );

        return {
            sent: false,
            reason: "recipient_not_configured"
        };
    }

    const resend = getResendClient();

    const escalationId = escapeHtml(escalationCase.id);
    const conversationId = escapeHtml(escalationCase.conversation_id);
    const priority = escapeHtml(escalationCase.priority);
    const reason = escapeHtml(escalationCase.escalation_reason);
    const summary = escapeHtml(
        escalationCase.ai_summary || "No AI summary available."
    );

    const subject =
        `DICSS Escalation #${escalationId} - ${priority.toUpperCase()}`;

    const html = `
        <div style="font-family:Arial,sans-serif;max-width:650px;margin:auto;color:#222;">
            <h2 style="color:#b42318;">New Customer Escalation</h2>

            <p>A customer case has been escalated by DICSS.</p>

            <table style="border-collapse:collapse;width:100%;">
                <tr>
                    <td style="padding:10px;border:1px solid #ddd;">
                        <strong>Escalation ID</strong>
                    </td>
                    <td style="padding:10px;border:1px solid #ddd;">
                        ${escalationId}
                    </td>
                </tr>

                <tr>
                    <td style="padding:10px;border:1px solid #ddd;">
                        <strong>Conversation ID</strong>
                    </td>
                    <td style="padding:10px;border:1px solid #ddd;">
                        ${conversationId}
                    </td>
                </tr>

                <tr>
                    <td style="padding:10px;border:1px solid #ddd;">
                        <strong>Priority</strong>
                    </td>
                    <td style="padding:10px;border:1px solid #ddd;">
                        ${priority}
                    </td>
                </tr>

                <tr>
                    <td style="padding:10px;border:1px solid #ddd;">
                        <strong>Escalation Reason</strong>
                    </td>
                    <td style="padding:10px;border:1px solid #ddd;">
                        ${reason}
                    </td>
                </tr>
            </table>

            <h3>AI Summary</h3>
            <p style="white-space:pre-wrap;">${summary}</p>

            <p>Please review this case in the DICSS agent dashboard.</p>

            <hr />
            <small>DICSS Automated Customer Support System</small>
        </div>
    `;

    const text = [
        "NEW DICSS CUSTOMER ESCALATION",
        "",
        `Escalation ID: ${escalationCase.id}`,
        `Conversation ID: ${escalationCase.conversation_id}`,
        `Priority: ${escalationCase.priority}`,
        `Reason: ${escalationCase.escalation_reason}`,
        "",
        "AI Summary:",
        escalationCase.ai_summary || "No AI summary available.",
        "",
        "Please review this case in the DICSS agent dashboard."
    ].join("\n");

    const { data, error } = await resend.emails.send(
        {
            from: sender,
            to: [recipient],
            subject,
            html,
            text
        },
        {
            idempotencyKey:
                `dicss-escalation-created-${escalationCase.id}`
        }
    );

    if (error) {
        throw new Error(
            error.message || "Resend email delivery failed."
        );
    }

    console.log("[DICSS EMAIL] Notification accepted:", {
        escalationId: escalationCase.id,
        emailId: data?.id
    });

    return {
        sent: true,
        emailId: data?.id || null
    };
};

module.exports = {
    sendEscalationNotification
};
