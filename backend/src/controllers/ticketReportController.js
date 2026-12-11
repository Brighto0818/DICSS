const pool = require("../config/database");

const PERIODS = new Set(["daily", "weekly", "monthly", "quarterly"]);

const getPeriodRange = (period, now = new Date()) => {
    const end = new Date(now);
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);

    if (period === "daily") {
        // Current calendar day, UTC.
    } else if (period === "weekly") {
        const daysSinceMonday = (start.getUTCDay() + 6) % 7;
        start.setUTCDate(start.getUTCDate() - daysSinceMonday);
    } else if (period === "monthly") {
        start.setUTCDate(1);
    } else if (period === "quarterly") {
        const quarterStartMonth = Math.floor(start.getUTCMonth() / 3) * 3;
        start.setUTCMonth(quarterStartMonth, 1);
    }

    return { start, end };
};

const csvCell = value => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
};

const getTicketReport = async (req, res) => {
    const period = String(req.query.period || "").toLowerCase();
    if (!PERIODS.has(period)) {
        return res.status(400).json({ success: false, message: "Period must be daily, weekly, monthly, or quarterly." });
    }

    const { start, end } = getPeriodRange(period);
    try {
        const result = await pool.query(`
            SELECT
                c.id AS ticket_number,
                cu.customer_name,
                cu.whatsapp_number,
                c.conversation_status AS status,
                c.assigned_agent,
                c.channel,
                c.started_at AS raised_at,
                c.closed_at
            FROM conversations c
            LEFT JOIN customers cu ON cu.id = c.customer_id
            WHERE c.started_at >= $1 AND c.started_at < $2
            ORDER BY c.started_at DESC, c.id DESC
        `, [start, end]);

        const headers = result.fields.map(field => field.name);
        const csv = [
            headers.map(csvCell).join(","),
            ...result.rows.map(row => headers.map(header => csvCell(row[header])).join(","))
        ].join("\r\n");
        const filename = `dicss-tickets-${period}-${start.toISOString().slice(0, 10)}.csv`;

        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.setHeader("X-Ticket-Count", String(result.rowCount));
        res.setHeader("X-Report-Period", period);
        res.setHeader("X-Report-Start", start.toISOString());
        res.setHeader("X-Report-End", end.toISOString());
        return res.send(`\uFEFF${csv}`);
    } catch (error) {
        console.error("Ticket Report Error:", error);
        return res.status(500).json({ success: false, message: "Unable to generate ticket report." });
    }
};

module.exports = { getTicketReport, getPeriodRange };
