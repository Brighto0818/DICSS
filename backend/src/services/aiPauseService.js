const utcDay = value => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
};

// AI remains paused on the agent-reply UTC date and resumes on a later date.
const isAIPausedAfterAgentReply = ({ latestAgentReplyAt, customerMessageAt }) => {
    if (!latestAgentReplyAt || !customerMessageAt) return false;
    const agentDay = utcDay(latestAgentReplyAt);
    const customerDay = utcDay(customerMessageAt);
    return Boolean(agentDay && customerDay && customerDay <= agentDay);
};

const getAIPauseState = async (pool, conversationId, now = new Date()) => {
    const result = await pool.query(`
        SELECT
            MAX(sent_at) FILTER (WHERE sender_type='agent') AS latest_agent_reply_at,
            MAX(sent_at) FILTER (WHERE sender_type='customer') AS latest_customer_message_at
        FROM messages
        WHERE conversation_id = $1
    `, [conversationId]);
    const row = result.rows[0] || {};
    const customerMessageIsAfterAgent = row.latest_customer_message_at && row.latest_agent_reply_at &&
        new Date(row.latest_customer_message_at) > new Date(row.latest_agent_reply_at);
    const paused = Boolean(row.latest_agent_reply_at && !customerMessageIsAfterAgent &&
        isAIPausedAfterAgentReply({ latestAgentReplyAt: row.latest_agent_reply_at, customerMessageAt: now }));
    return { paused, latestAgentReplyAt: row.latest_agent_reply_at || null };
};

module.exports = { isAIPausedAfterAgentReply, getAIPauseState };
