const pool = require("../config/database");
const { detectLanguage } = require("../services/languageService");
const { sendWhatsAppMessage } = require("../services/twilioMessagingService");
const { isAIPausedAfterAgentReply } = require("../services/aiPauseService");

const conversationForUser = async (id, user) => {
    const result = await pool.query(`
        SELECT c.id,c.assigned_agent,c.channel,c.started_at,c.conversation_status,
               cu.whatsapp_number,cu.customer_name
        FROM conversations c JOIN customers cu ON cu.id=c.customer_id
        WHERE c.id=$1 AND ($2::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($3),LOWER($4)))
        LIMIT 1
    `,[id,user.role === "admin",user.username || "",user.display_name || user.username || "",]);
    return result.rows[0] || null;
};

const getConversationThread = async (req,res) => {
    const id=Number(req.params.id);
    if(!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:"Invalid conversation ID."});
    try {
        const conversation=await conversationForUser(id,req.user);
        if(!conversation)return res.status(404).json({success:false,message:"Conversation not found or not assigned to you."});
        const result=await pool.query("SELECT id,sender_type,message_text,detected_language,detected_intent,identified_product,sent_at FROM messages WHERE conversation_id=$1 ORDER BY sent_at ASC,id ASC",[id]);
        const messages=result.rows;
        const lastAgent=[...messages].reverse().find(message=>message.sender_type==="agent");
        const lastCustomer=[...messages].reverse().find(message=>message.sender_type==="customer");
        const aiPaused=Boolean(lastAgent&&lastCustomer&&isAIPausedAfterAgentReply({latestAgentReplyAt:lastAgent.sent_at,customerMessageAt:lastCustomer.sent_at}));
        return res.json({success:true,conversation,messages,aiPaused});
    } catch(error) {
        console.error("Get Conversation Thread Error:",error);
        return res.status(500).json({success:false,message:"Unable to load conversation messages."});
    }
};

const replyToConversation = async (req,res) => {
    const id=Number(req.params.id);
    const message=typeof req.body.message==="string"?req.body.message.trim():"";
    if(!Number.isInteger(id)||id<1||!message)return res.status(400).json({success:false,message:"A conversation and reply message are required."});
    if(message.length>1500)return res.status(400).json({success:false,message:"Reply must be 1500 characters or fewer."});
    try {
        const conversation=await conversationForUser(id,req.user);
        if(!conversation)return res.status(404).json({success:false,message:"Conversation not found or not assigned to you."});
        if(!conversation.whatsapp_number)return res.status(400).json({success:false,message:"This conversation has no WhatsApp number to reply to."});
        if((conversation.channel||"whatsapp").toLowerCase()!=="whatsapp")return res.status(400).json({success:false,message:"Agent replies are currently available for WhatsApp conversations only."});
        const delivery=await sendWhatsAppMessage({to:conversation.whatsapp_number,body:message});
        const saved=await pool.query(`INSERT INTO messages(conversation_id,sender_type,message_text,detected_language,detected_intent,identified_product) VALUES($1,'agent',$2,$3,'agent_reply',NULL) RETURNING id,sender_type,message_text,detected_language,detected_intent,identified_product,sent_at`,[id,message,detectLanguage(message)]);
        if(!conversation.assigned_agent&&req.user.role==="agent")await pool.query("UPDATE conversations SET assigned_agent=$1 WHERE id=$2 AND assigned_agent IS NULL",[req.user.username,id]);
        return res.status(201).json({success:true,message:"Reply sent to the customer.",delivery,reply:saved.rows[0]});
    } catch(error) {
        console.error("Agent Reply Error:",error.message);
        return res.status(error.statusCode||500).json({success:false,message:error.message||"Unable to send agent reply."});
    }
};

module.exports={getConversationThread,replyToConversation};
