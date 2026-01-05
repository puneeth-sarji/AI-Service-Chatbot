const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const ApiError = require('../utils/ApiError');

// In-memory storage for chat sessions (in a real app, use a database)
const chatSessions = new Map();
const awaitingOrderNumber = new Map(); // Track users waiting to provide order number

// Simple responses for demo purposes
const RESPONSES = {
  greeting: "Hello! I'm your retail assistant. How can I help you today?",
  default: "I'm a simple demo bot. I can help you track your orders! Just ask 'where is my order' or provide your order number.",
  agent: "I'll connect you to a human agent. Please wait a moment...",
  goodbye: "Thank you for chatting with us. Have a great day!",
  askOrderNumber: "Sure! I can help you track your order. Could you please provide your order number? (e.g., ORD-2024-001)"
};

// Load orders from JSON file
function loadOrders() {
  try {
    const ordersPath = path.join(__dirname, '../../data/orders.json');
    const ordersData = fs.readFileSync(ordersPath, 'utf8');
    return JSON.parse(ordersData).orders;
  } catch (error) {
    logger.error('Error loading orders:', error);
    return [];
  }
}

// Find order by order number
function findOrder(orderNumber) {
  const orders = loadOrders();
  return orders.find(order => 
    order.orderNumber.toLowerCase() === orderNumber.toLowerCase()
  );
}

// Format order details for display
function formatOrderDetails(order) {
  const itemsList = order.items.map(item => 
    `${item.productName} (Qty: ${item.quantity}) - $${item.price.toFixed(2)}`
  ).join('\n');
  
  const trackingInfo = order.trackingHistory.map(track => 
    `📍 ${track.date}: ${track.status} - ${track.location}`
  ).join('\n');
  
  let deliveryInfo = '';
  if (order.status === 'Delivered' && order.actualDelivery) {
    deliveryInfo = `✅ Delivered on ${order.actualDelivery}`;
  } else if (order.estimatedDelivery) {
    deliveryInfo = `📦 Estimated Delivery: ${order.estimatedDelivery}`;
  }
  
  return `🛍️ **Order Details**\n\n` +
    `**Order Number:** ${order.orderNumber}\n` +
    `**Order Date:** ${order.orderDate}\n` +
    `**Status:** ${order.status}\n` +
    `**Total Amount:** $${order.totalAmount.toFixed(2)}\n\n` +
    `**Items Ordered:**\n${itemsList}\n\n` +
    `**Shipping Address:**\n${order.shippingAddress}\n\n` +
    `**Tracking Number:** ${order.trackingNumber}\n` +
    `**Carrier:** ${order.carrier}\n` +
    `${deliveryInfo}\n\n` +
    `**📦 Tracking History:**\n${trackingInfo}\n\n` +
    `Is there anything else I can help you with?`;
}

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
    
    // Check if user was asked for order number and is now providing it
    if (awaitingOrderNumber.has(sessionId)) {
      awaitingOrderNumber.delete(sessionId);
      
      // Try to extract order number from message
      const orderNumberMatch = message.match(/ORD-\d{4}-\d{3}/i);
      const orderNumber = orderNumberMatch ? orderNumberMatch[0] : message.trim();
      
      const order = findOrder(orderNumber);
      
      if (order) {
        response = formatOrderDetails(order);
      } else {
        response = `I couldn't find an order with number "${orderNumber}". Please double-check your order number and try again. You can ask me "where is my order" to start over.`;
      }
    }
    // Check for order tracking intent
    else if (lowerMessage.includes('order') || lowerMessage.includes('track') || lowerMessage.includes('where is my')) {
      // Check if message contains order number
      const orderNumberMatch = message.match(/ORD-\d{4}-\d{3}/i);
      
      if (orderNumberMatch) {
        const order = findOrder(orderNumberMatch[0]);
        if (order) {
          response = formatOrderDetails(order);
        } else {
          response = `I couldn't find an order with number "${orderNumberMatch[0]}". Please check your order number and try again.`;
        }
      } else {
        // Ask for order number
        response = RESPONSES.askOrderNumber;
        awaitingOrderNumber.set(sessionId, true);
      }
    }
    else if (lowerMessage.includes('hello') || lowerMessage.includes('hi')) {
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
