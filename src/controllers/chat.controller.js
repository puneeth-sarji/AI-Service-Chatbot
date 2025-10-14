const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const ApiError = require('../utils/ApiError');

// In-memory storage for chat sessions (in a real app, use a database)
const chatSessions = new Map();

// Simple responses for demo purposes
const RESPONSES = {
  greeting: "Hello! I'm your retail assistant. How can I help you today?",
  default: "I'm a simple demo bot. In a real app, I would use AI to understand and respond to your message.",
  agent: "I'll connect you to a human agent. Please wait a moment...",
  goodbye: "Thank you for chatting with us. Have a great day!"
};

// Handle chat messages
exports.chat = async (req, res, next) => {
  try {
    const { sessionId, message } = req.body;
    
    // Simple response logic - in a real app, this would use AI/ML
    let response = RESPONSES.default;
    let escalate = false;
    let ticketId = null;

    // Simple intent detection
    const lowerMessage = message.toLowerCase();
    
    if (lowerMessage.includes('hello') || lowerMessage.includes('hi')) {
      response = RESPONSES.greeting;
    } else if (lowerMessage.includes('agent') || lowerMessage.includes('human')) {
      response = RESPONSES.agent;
      escalate = true;
      ticketId = `TKT-${Date.now()}`;
    } else if (lowerMessage.includes('thank') || lowerMessage.includes('bye')) {
      response = RESPONSES.goodbye;
    }

    // Store the conversation in memory
    if (!chatSessions.has(sessionId)) {
      chatSessions.set(sessionId, []);
    }
    
    const conversation = chatSessions.get(sessionId);
    conversation.push({ role: 'user', content: message });
    conversation.push({ role: 'assistant', content: response });
    
    // Keep only the last 10 messages to prevent memory issues
    if (conversation.length > 20) {
      chatSessions.set(sessionId, conversation.slice(-20));
    }

    res.json({
      success: true,
      response,
      escalate,
      ticketId,
      sessionId
    });
  } catch (error) {
    logger.error('Chat error:', error);
    next(new ApiError(500, 'Error processing chat message'));
  }
};

// Get chat history
exports.getChatHistory = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    
    if (!chatSessions.has(sessionId)) {
      return res.json({
        success: true,
        messages: []
      });
    }
    
    res.json({
      success: true,
      messages: chatSessions.get(sessionId) || []
    });
  } catch (error) {
    logger.error('Get chat history error:', error);
    next(new ApiError(500, 'Error retrieving chat history'));
  }
};
