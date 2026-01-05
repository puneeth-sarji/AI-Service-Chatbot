require('dotenv').config();
const http = require('http');
const express = require('express');
const path = require('path');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const Ticket = require('./models/ticket.model');
const jwt = require('jsonwebtoken');
const Customer = require('./models/customer.model');
const Query = require('./models/query.model');
const User = require('./models/user.model');
const fs = require('fs');

// Load orders data
let ordersData = { orders: [] };
try {
  const ordersPath = path.join(__dirname, '../data/orders.json');
  if (fs.existsSync(ordersPath)) {
    const data = fs.readFileSync(ordersPath, 'utf8');
    ordersData = JSON.parse(data);
    console.log(`📦 Loaded ${ordersData.orders.length} orders from file`);
  } else {
    console.warn('⚠️ orders.json not found');
  }
} catch (e) {
  console.error('Error loading orders:', e.message);
}

// Initialize Express app
const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_key';
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
let mongoConnected = false;

// MongoDB connection with updated options (no deprecation warnings)
if (MONGO_URI) {
  mongoose
    .connect(MONGO_URI, {
      // Remove deprecated options
    })
    .then(() => {
      mongoConnected = true;
      console.log('🔗 MongoDB connected successfully');
    })
    .catch((err) => {
      console.error('MongoDB connection failed (server will continue without DB):', err.message);
    });
} else {
  console.log('ℹ️ No MONGO_URI provided. Running without database persistence.');
}

// Socket.IO
const io = new Server(server, {
  cors: {
    origin: process.env.ORIGIN || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Auth routes (simple demo login)
app.post('/auth/login', (req, res) => {
  try {
    const { username } = req.body || {};
    const clean = (username || '').trim();
    if (!clean) return res.status(400).json({ error: 'Username is required' });
    const token = jwt.sign({ username: clean }, JWT_SECRET, { expiresIn: '30d' });
    // Upsert customer in Mongo if connected
    (async () => {
      try {
        if (mongoConnected) {
          const isEmail = /@/.test(clean);
          await Customer.updateOne(
            { username: clean },
            {
              $setOnInsert: { username: clean, createdAt: new Date() },
              $set: {
                name: !isEmail ? clean : null,
                email: isEmail ? clean : null,
                lastLogin: new Date(),
              },
            },
            { upsert: true }
          );
        }
      } catch (_) { }
    })();
    return res.json({ token });
  } catch (e) {
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Agent login using shared password in .env (AGENT_PASSWORD) or DB
app.post('/api/agent/login', async (req, res) => {
  try {
    const { password, name } = req.body || {};
    const cleanName = (name || '').trim();

    // 1. Check Env Password (Master Key)
    const envPass = (process.env.AGENT_PASSWORD || '').trim();
    if (envPass && password === envPass) {
      const token = jwt.sign({ role: 'agent', agentName: cleanName || 'Agent' }, JWT_SECRET, { expiresIn: '30d' });
      return res.json({ token });
    }

    // 2. Check Database if connected
    if (mongoConnected) {
      // Try finding by name OR email if the input looks like an email
      const query = { role: 'agent' };
      if (/@/.test(cleanName)) {
        query.email = cleanName.toLowerCase();
      } else {
        query.name = new RegExp(`^${cleanName}$`, 'i'); // Case-insensitive name match
      }

      const user = await User.findOne(query).select('+password');
      if (user && (await user.isPasswordMatch(password))) {
        const token = jwt.sign({
          role: 'agent',
          agentName: user.name,
          id: user.id
        }, JWT_SECRET, { expiresIn: '30d' });
        return res.json({ token });
      }
    }

    return res.status(401).json({ error: 'Invalid name or password' });
  } catch (e) {
    console.error('Agent login error:', e);
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Socket auth: verify JWT if provided
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (token) {
      try {
        const payload = jwt.verify(token, JWT_SECRET);
        if (payload) {
          if (payload.username) socket.data.username = String(payload.username);
          if (payload.role) socket.data.role = String(payload.role);
          if (payload.agentName) socket.data.agentName = String(payload.agentName);
        }
      } catch (err) {
        // Invalid token; proceed without username for backward compatibility
      }
    }
    next();
  } catch (e) {
    next();
  }
});

// Serve static files from the public directory
const publicPath = path.resolve(__dirname, '../public');
console.log('Serving static files from:', publicPath);
app.use(express.static(publicPath));

// In-memory data store
const activeTickets = new Map();
const availableAgents = new Set();

// Routes
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Server is running without database',
    timestamp: new Date().toISOString()
  });
});

// Return embedded query history for the logged-in user
app.get('/api/my-history', async (req, res) => {
  try {
    const auth = req.headers['authorization'] || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return res.status(401).json({ error: 'Missing bearer token' });
    let payload;
    try {
      payload = jwt.verify(m[1], JWT_SECRET);
    } catch (e) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    const username = (payload && payload.username) ? String(payload.username) : null;
    if (!username) return res.status(400).json({ error: 'Invalid token payload' });
    if (!mongoConnected) {
      return res.json({ username, queries: [], note: 'Database not connected' });
    }
    const cust = await Customer.findOne({ username }, { queries: 1, _id: 0 }).lean();
    return res.json({ username, queries: cust && Array.isArray(cust.queries) ? cust.queries : [] });
  } catch (e) {
    console.error('my-history error:', e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// API: Chat with bot (Basic version - can be enhanced with AI later)
app.post('/api/chat', async (req, res) => {
  try {
    const { sessionId, message } = req.body || {};
    console.log('[CHAT] incoming', { sessionId, message });
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // Basic rule-based responses (can be enhanced with AI)
    const lowerMessage = message.toLowerCase();
    let responseText = "I'm sorry, I didn't understand that. You can ask about order status, returns, or say 'agent' for a human.";
    let intentTag = null;
    let needsAgent = false;

    // Comprehensive FAQ System
    if (lowerMessage.includes('order') && lowerMessage.includes('status')) {
      responseText = "📦 To check your order status, please provide your order number (e.g., ORD-2024-001). You can find it in your confirmation email.";
      intentTag = 'order_status';
    }
    // Specific Order Lookup
    else if (message.match(/ORD-\d{4}-\d{3}/i)) {
      const match = message.match(/ORD-\d{4}-\d{3}/i);
      const orderId = match[0].toUpperCase();
      const order = ordersData.orders.find(o => o.orderNumber === orderId);

      if (order) {
        responseText = `📦 **Order Status: ${order.status}**\n` +
          `📅 Date: ${order.orderDate}\n` +
          `🚚 Delivery: ${order.actualDelivery || order.estimatedDelivery}\n` +
          `🛒 Items: ${order.items.map(i => `${i.quantity}x ${i.productName}`).join(', ')}`;
        intentTag = 'order_detail';
      } else {
        responseText = `❌ I couldn't find order #${orderId}. Please check the number and try again.`;
        intentTag = 'order_not_found';
      }
    }
    // Mobile/Tracking ID Lookup
    else if (message.match(/TRK\d{10,}/i)) {
      const match = message.match(/TRK\d{10,}/i);
      const trackingId = match[0].toUpperCase();
      const order = ordersData.orders.find(o => o.trackingNumber === trackingId);

      if (order) {
        // Get latest tracking history
        const latestHistory = order.trackingHistory && order.trackingHistory.length > 0
          ? order.trackingHistory[order.trackingHistory.length - 1]
          : null;

        let coordString = '';
        if (latestHistory && latestHistory.coordinates) {
          coordString = ` (Lat: ${latestHistory.coordinates.lat}, Lng: ${latestHistory.coordinates.lng})`;
        }

        responseText = `🚚 **Tracking Info**\n` +
          `📦 Order: ${order.orderNumber}\n` +
          `📍 Status: ${latestHistory ? latestHistory.status : order.status}\n` +
          `🗺️ Location: ${latestHistory ? latestHistory.location : 'Unknown'}${coordString}\n` +
          `📅 Date: ${latestHistory ? latestHistory.date : 'N/A'}`;
        intentTag = 'tracking_info';
      } else {
        responseText = `❌ I couldn't find tracking number #${trackingId}. Please check the number and try again.`;
        intentTag = 'tracking_not_found';
      }
    }
    else if (lowerMessage.includes('track') || lowerMessage.includes('where is my')) {
      responseText = "🚚 I can help you track your order! Please share your order number or tracking ID, and I'll look it up for you.";
      intentTag = 'tracking';
    }
    else if (lowerMessage.includes('cancel') && lowerMessage.includes('order')) {
      responseText = "❌ You can cancel your order within 24 hours of placement. Please provide your order number, and I'll check if it's still eligible for cancellation.";
      intentTag = 'cancel_order';
    }
    else if (lowerMessage.includes('return') || lowerMessage.includes('refund')) {
      responseText = "🔄 Our return policy allows returns within 30 days of delivery. Items must be unused and in original packaging. Would you like me to initiate a return request?";
      intentTag = 'returns';
    }
    else if (lowerMessage.includes('exchange')) {
      responseText = "🔁 We offer exchanges for different sizes or colors within 30 days. Please share your order number to start the exchange process.";
      intentTag = 'exchange';
    }
    else if (lowerMessage.includes('shipping') || lowerMessage.includes('delivery')) {
      responseText = "📬 **Shipping Options:**\n• Standard: 3-5 business days\n• Express: 1-2 business days\n• Free shipping on orders over $50!\n\nWhich option interests you?";
      intentTag = 'shipping';
    }
    else if (lowerMessage.includes('payment') || lowerMessage.includes('card')) {
      responseText = "💳 We accept Visa, Mastercard, American Express, PayPal, and Apple Pay. If you're experiencing payment issues, please let me know the error message you're seeing.";
      intentTag = 'payments';
    }
    else if (lowerMessage.includes('discount') || lowerMessage.includes('coupon') || lowerMessage.includes('promo')) {
      responseText = "🎁 Current promotions:\n• WELCOME10 - 10% off first order\n• FREESHIP - Free shipping over $50\n• SAVE20 - 20% off orders over $100\n\nEnter code at checkout!";
      intentTag = 'promotions';
    }
    else if (lowerMessage.includes('size') || lowerMessage.includes('fit')) {
      responseText = "📏 Need help with sizing? Please share the product name, and I can provide our size chart. We also offer free exchanges if the fit isn't right!";
      intentTag = 'sizing';
    }
    else if (lowerMessage.includes('stock') || lowerMessage.includes('available')) {
      responseText = "📊 To check product availability, please share the product name or SKU. I can also notify you when out-of-stock items are back!";
      intentTag = 'inventory';
    }
    else if (lowerMessage.includes('warranty') || lowerMessage.includes('guarantee')) {
      responseText = "✅ All our products come with a 1-year manufacturer's warranty. Electronics have an extended 2-year warranty. Need to file a warranty claim?";
      intentTag = 'warranty';
    }
    else if (lowerMessage.includes('account') || lowerMessage.includes('password') || lowerMessage.includes('login')) {
      responseText = "🔐 Having account issues? I can help you:\n• Reset your password\n• Update account details\n• Retrieve your username\n\nWhat do you need help with?";
      intentTag = 'account';
    }
    else if (lowerMessage.includes('gift') || lowerMessage.includes('wrap')) {
      responseText = "🎁 We offer complimentary gift wrapping! Add it during checkout or mention it in order notes. Gift messages are also available.";
      intentTag = 'gift_services';
    }
    else if (lowerMessage.includes('contact') || lowerMessage.includes('phone') || lowerMessage.includes('email')) {
      responseText = "📞 **Contact Us:**\n• Phone: 1-800-RETAIL (24/7)\n• Email: support@retail.com\n• Live Chat: Right here!\n\nHow else can I assist you?";
      intentTag = 'contact_info';
    }
    else if (lowerMessage.includes('hours') || lowerMessage.includes('open')) {
      responseText = "🕐 Our customer service is available 24/7! Chat support is always here. Store hours vary by location - which store are you interested in?";
      intentTag = 'hours';
    }
    else if (lowerMessage.includes('agent') || lowerMessage.includes('human') || lowerMessage.includes('representative') || lowerMessage.includes('speak to someone')) {
      responseText = "👤 I'll connect you with a human agent right away. Please hold while I transfer you to the next available representative.";
      intentTag = 'human_agent';
      needsAgent = true;
    }
    else if (lowerMessage.includes('hello') || lowerMessage.includes('hi') || lowerMessage.includes('hey')) {
      responseText = "👋 Hello! Welcome to our store. I'm your AI assistant, here to help with:\n• Order tracking\n• Returns & exchanges\n• Product info\n• Promotions\n\nWhat can I help you with today?";
      intentTag = 'greeting';
    }
    else if (lowerMessage.includes('thank')) {
      responseText = "😊 You're welcome! Is there anything else I can help you with today?";
      intentTag = 'thanks';
    }
    else if (lowerMessage.includes('bye') || lowerMessage.includes('goodbye')) {
      responseText = "👋 Thank you for chatting! Have a great day, and feel free to return if you need anything else!";
      intentTag = 'farewell';
    }

    // Echo structure compatible with frontend
    const payload = { response: responseText, intent: intentTag, escalate: needsAgent };

    // Persist session transcript if DB connected
    try {
      if (mongoConnected && sessionId) {
        // Simple session storage - can be enhanced
        const sessionKey = sessionId;
        // Implementation depends on your Session model
      }
    } catch (se) {
      console.error('[SESSION SAVE ERROR]', se.message);
    }

    // Create ticket on escalation
    if (needsAgent) {
      const ticketId = `ticket-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      payload.ticketId = ticketId;
      payload.message = 'Transferring to a human agent. Your ticket number is ' + ticketId;

      // Create ticket in memory
      const ticket = {
        ticketId,
        username: null,
        userSocketId: null,
        agentSocketId: null,
        messages: [
          { sender: 'user', text: message },
          { sender: 'bot', text: responseText },
        ],
        status: 'open',
        createdAt: new Date(),
        lastActivity: new Date()
      };
      activeTickets.set(ticketId, ticket);

      // Notify agents in real-time
      io.emit('ticket:new', { ticketId: ticket.ticketId, intent: intentTag });
    }

    return res.json(payload);
  } catch (err) {
    console.error('Chat error:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Serve agent dashboard explicitly
app.get('/agent', (req, res) => {
  res.sendFile(path.resolve(__dirname, '../public/agent.html'));
});

// Serve index.html for all other routes (client-side routing)
app.get('*', (req, res) => {
  res.sendFile(path.resolve(__dirname, '../public/index.html'));
});

// Helper function to find available agent
function findAvailableAgent() {
  return availableAgents.size > 0 ? Array.from(availableAgents)[0] : null;
}

// WebSocket Connection
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // User connects to a ticket (resume if available; don't create unless explicit)
  socket.on('user_connect', async (payload) => {
    // Extract username if provided
    let username = null;
    if (typeof payload === 'string') {
      username = payload;
    } else if (payload && typeof payload === 'object') {
      username = (payload.username || socket.data.username || '').trim() || null;
    }

    // Store username in socket data
    if (username) {
      socket.data.username = username;
    }

    console.log(`User connected: ${username || 'guest'} (${socket.id})`);

    // DO NOT create tickets automatically
    // Users should interact with AI first
    // Tickets will be created only when:
    // 1. User explicitly requests an agent (types "agent")
    // 2. AI escalates the conversation
  });

  // Agent connects
  socket.on('agent_connect', () => {
    console.log('[AGENT_CONNECT] Socket role:', socket.data.role, 'Socket ID:', socket.id);

    // If role is not set, try to set it (for agents who connected before role was assigned)
    if (!socket.data.role) {
      socket.data.role = 'agent';
      console.log('[AGENT_CONNECT] Role auto-set to agent');
    }

    if (socket.data.role !== 'agent') {
      // Ignore unauthorized agent connections
      socket.emit('error', { message: 'Unauthorized: agent login required' });
      return;
    }
    availableAgents.add(socket.id);
    console.log(`Agent ${socket.id} is now available`);

    // Send all waiting and in-progress tickets to the agent
    const tickets = [];
    activeTickets.forEach((ticket, id) => {
      if (ticket.status === 'waiting' || ticket.status === 'in_progress') {
        tickets.push({
          ticketId: id,
          username: ticket.username || 'guest',
          agentName: ticket.agentName || null,
          status: ticket.status,
          createdAt: ticket.createdAt,
          lastActivity: ticket.lastActivity,
          messageCount: ticket.messages.length,
          lastMessage: ticket.messages.length > 0
            ? ticket.messages[ticket.messages.length - 1].message
            : 'No messages yet',
          assignedToMe: ticket.agentSocketId === socket.id
        });
      }
    });

    // Sort by creation time (oldest first)
    tickets.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    socket.emit('ticket_list', tickets);
    // Backward-compatibility with agent.html which expects waiting_tickets
    socket.emit('waiting_tickets', tickets);

    // If there are waiting tickets, try to assign one
    const waitingTicket = tickets.find(t => t.status === 'waiting' && !t.assignedToMe);
    if (waitingTicket) {
      const ticket = activeTickets.get(waitingTicket.ticketId);
      if (ticket && !ticket.agentSocketId) {
        ticket.agentSocketId = socket.id;
        ticket.status = 'in_progress';

        // Notify the agent
        socket.emit('ticket_assigned', {
          ticketId: waitingTicket.ticketId,
          status: 'in_progress',
          createdAt: ticket.createdAt,
          messages: ticket.messages
        });

        // Notify the user
        if (ticket.userSocketId) {
          io.to(ticket.userSocketId).emit('agent_connected', {
            ticketId: waitingTicket.ticketId
          });
        }
      }
    }
  });

  // Provide waiting tickets on demand
  socket.on('get_waiting_tickets', () => {
    const tickets = [];
    activeTickets.forEach((ticket, id) => {
      if (ticket.status === 'waiting' || ticket.status === 'in_progress') {
        tickets.push({
          ticketId: id,
          username: ticket.username || 'guest',
          agentName: ticket.agentName || null,
          status: ticket.status,
          createdAt: ticket.createdAt,
          lastActivity: ticket.lastActivity,
          messageCount: ticket.messages.length,
          lastMessage: ticket.messages.length > 0
            ? ticket.messages[ticket.messages.length - 1].message
            : 'No messages yet',
          assignedToMe: ticket.agentSocketId === socket.id
        });
      }
    });
    tickets.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    socket.emit('waiting_tickets', tickets);
  });

  // Agent selects a ticket
  socket.on('select_ticket', ({ ticketId }) => {
    if (socket.data.role !== 'agent') return;
    const ticket = activeTickets.get(ticketId);
    if (!ticket) return;

    // Assign the agent to the ticket
    const prevAgent = ticket.agentSocketId;
    ticket.agentSocketId = socket.id;
    ticket.status = 'in_progress';
    ticket.agentName = socket.data.agentName || ticket.agentName || 'Agent';
    // Join room for this ticket so agent receives messages
    socket.join(ticketId);
    // Persist agentName
    if (mongoConnected) {
      Ticket.updateOne({ ticketId }, { $set: { agentSocketId: ticket.agentSocketId, agentName: ticket.agentName, status: ticket.status } }).catch(() => { });
    }

    // Send ticket details to the agent
    socket.emit('ticket_selected', {
      ticketId,
      status: ticket.status,
      username: ticket.username || null,
      agentName: ticket.agentName || null,
      createdAt: ticket.createdAt,
      messages: ticket.messages
    });

    // Notify the user only if agent assignment changed
    if (ticket.userSocketId && prevAgent !== ticket.agentSocketId) {
      io.to(ticket.userSocketId).emit('agent_connected', { ticketId, agentId: ticket.agentSocketId });
    }
  });

  // Agent views a ticket (ensure it's assigned and in progress)
  socket.on('view_ticket', ({ ticketId }) => {
    if (socket.data.role !== 'agent') return;
    const ticket = activeTickets.get(ticketId);
    if (!ticket) return;
    const prevAgent = ticket.agentSocketId;
    if (!ticket.agentSocketId) {
      ticket.agentSocketId = socket.id;
      ticket.status = 'in_progress';
    }
    ticket.agentName = socket.data.agentName || ticket.agentName || 'Agent';
    socket.join(ticketId);
    if (mongoConnected) {
      Ticket.updateOne({ ticketId }, { $set: { agentSocketId: ticket.agentSocketId, agentName: ticket.agentName, status: ticket.status } }).catch(() => { });
    }
    socket.emit('ticket_selected', {
      ticketId,
      status: ticket.status,
      username: ticket.username || null,
      agentName: ticket.agentName || null,
      createdAt: ticket.createdAt,
      messages: ticket.messages
    });
    if (ticket.userSocketId && prevAgent !== ticket.agentSocketId) {
      io.to(ticket.userSocketId).emit('agent_connected', { ticketId, agentId: ticket.agentSocketId });
    }
  });

  // Close a ticket
  socket.on('close_ticket', (ticketId) => {
    console.log('[CLOSE_TICKET] Request from socket:', socket.id, 'Role:', socket.data.role, 'Ticket:', ticketId);
    const ticket = activeTickets.get(ticketId);
    if (!ticket) {
      console.log('[CLOSE_TICKET] Ticket not found:', ticketId);
      return;
    }

    // Only allow agent or user who opened the ticket to close it
    const userRole = socket.data.role;
    console.log('[CLOSE_TICKET] User role:', userRole, 'Agent socket:', ticket.agentSocketId, 'User socket:', ticket.userSocketId);

    if ((userRole === 'agent' && ticket.agentSocketId === socket.id) ||
      (userRole === 'user' && ticket.userSocketId === socket.id)) {

      console.log('[CLOSE_TICKET] Authorization passed, closing ticket');
      ticket.status = 'resolved';
      ticket.closedAt = new Date();

      // Update database if connected
      if (mongoConnected) {
        Ticket.updateOne({ ticketId }, {
          $set: {
            status: 'resolved',
            closedAt: ticket.closedAt,
            lastActivity: new Date()
          }
        }).catch((e) => console.error('DB update error (close ticket):', e.message));
      }

      // Notify both parties
      io.to(ticketId).emit('ticket_closed', { ticketId });

      // Remove resolved tickets from active memory since they're no longer active
      activeTickets.delete(ticketId);

      // If agent, make them available for new tickets
      if (userRole === 'agent') {
        availableAgents.add(socket.id);
        // Send next waiting ticket if any
        for (const [id, t] of activeTickets) {
          if (t.status === 'waiting') {
            socket.emit('new_ticket', {
              ticketId: id,
              username: t.username || 'guest',
              status: t.status,
              createdAt: t.createdAt,
              messageCount: t.messages.length
            });
            break; // Only assign one ticket at a time
          }
        }
      }
    }
  });

  // Handle messages
  socket.on('send_message', async (data) => {
    let { ticketId, message, sender, username } = data;
    if (!username && socket.data && socket.data.username) {
      username = socket.data.username;
    }
    let ticket = activeTickets.get(ticketId);

    // If no ticket exists yet, create one so the first message isn't lost
    if (!ticket) {
      // Try to reuse existing open ticket by username first
      if (username) {
        // search memory
        for (const [id, t] of activeTickets.entries()) {
          if (t.username === username && t.status !== 'resolved' && t.status !== 'closed') {
            ticketId = id;
            ticket = t;
            break;
          }
        }
        // if still not found, try DB
        if (!ticket && mongoConnected) {
          try {
            const doc = await Ticket.findOne({ username, status: { $nin: ['resolved', 'closed'] } }).lean();
            if (doc) {
              ticketId = doc.ticketId;
              ticket = {
                username: doc.username || username,
                userSocketId: socket.id,
                agentSocketId: doc.agentSocketId || null,
                messages: Array.isArray(doc.messages) ? doc.messages : [],
                status: doc.status || 'waiting',
                createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
                lastActivity: doc.lastActivity ? new Date(doc.lastActivity) : new Date(),
              };
              activeTickets.set(ticketId, ticket);
            }
          } catch (e) {
            console.error('DB find error (send_message reuse by username):', e.message);
          }
        }
      }

      if (!ticketId) {
        ticketId = `ticket-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      }
      ticket = {
        username: username || null,
        userSocketId: socket.id,
        agentSocketId: null,
        messages: [],
        status: 'waiting',
        createdAt: new Date(),
        lastActivity: new Date()
      };
      activeTickets.set(ticketId, ticket);
      // Ensure user joins the ticket room immediately
      try { socket.join(ticketId); } catch (_) { }

      // Persist the new ticket
      if (mongoConnected) {
        Ticket.updateOne(
          { ticketId },
          {
            $setOnInsert: { ticketId, createdAt: ticket.createdAt },
            $set: {
              username: ticket.username || username || null,
              userSocketId: ticket.userSocketId,
              agentSocketId: ticket.agentSocketId,
              status: ticket.status,
              lastActivity: ticket.lastActivity,
            },
          },
          { upsert: true }
        ).catch((e) => console.error('DB upsert error (send_message new ticket):', e.message));
      }

      // Notify agents about the new ticket
      io.emit('new_ticket', {
        ticketId,
        username: ticket.username || 'guest',
        status: ticket.status,
        createdAt: ticket.createdAt,
        messageCount: 0
      });

      // Send ticket info back to the client to sync the ticketId
      socket.emit('ticket_info', {
        ticketId,
        status: ticket.status,
        hasAgent: !!ticket.agentSocketId,
        messages: ticket.messages
      });

      // Try to auto-assign an agent immediately
      const agentId = findAvailableAgent();
      if (agentId) {
        ticket.agentSocketId = agentId;
        ticket.status = 'in_progress';
        const agentSocket = io.sockets.sockets.get(agentId);
        if (agentSocket) {
          ticket.agentName = agentSocket.data && agentSocket.data.agentName ? agentSocket.data.agentName : (ticket.agentName || 'Agent');
          agentSocket.join(ticketId);
        }
        io.to(agentId).emit('ticket_assigned', {
          ticketId,
          status: 'in_progress',
          username: ticket.username || null,
          agentName: ticket.agentName || null,
          createdAt: ticket.createdAt,
          messages: ticket.messages
        });
        if (ticket.userSocketId) {
          io.to(ticket.userSocketId).emit('agent_connected', { ticketId, agentId });
        }
      }
    }

    if (ticket) {
      const messageObj = {
        id: Date.now().toString(),
        sender,
        message,
        timestamp: new Date()
      };

      // Ensure username is captured on first inbound from client
      if (username && !ticket.username) ticket.username = username;
      // Add message to ticket
      ticket.messages.push(messageObj);
      ticket.lastActivity = new Date();

      // Persist message to DB
      if (mongoConnected) {
        Ticket.updateOne(
          { ticketId },
          {
            $set: {
              username: ticket.username || username || null,
              status: ticket.status,
              agentSocketId: ticket.agentSocketId,
              userSocketId: ticket.userSocketId,
              lastActivity: ticket.lastActivity,
            },
            $push: { messages: { sender, message, timestamp: messageObj.timestamp } },
          },
          { upsert: true }
        ).catch((e) => console.error('DB update error (send_message):', e.message));

        // Store queries: user questions and agent/bot answers
        (async () => {
          try {
            if (sender === 'user') {
              await Query.create({
                ticketId,
                username: ticket.username || username || null,
                question: message,
                status: 'pending',
                via: 'unknown',
                askedAt: new Date(),
              });
              // Also push into Customer embedded queries
              const uname = ticket.username || username || null;
              if (uname) {
                await Customer.updateOne(
                  { username: uname },
                  {
                    $setOnInsert: { username: uname, createdAt: new Date(), lastLogin: new Date() },
                    $push: {
                      queries: {
                        ticketId,
                        question: message,
                        status: 'pending',
                        via: 'unknown',
                        askedAt: new Date(),
                      },
                    },
                  },
                  { upsert: true }
                );
              }
            } else if (sender === 'agent' || sender === 'bot') {
              // Attach as answer to the latest pending query for this ticket
              const q = await Query.findOne({ ticketId, status: 'pending' }).sort({ askedAt: -1 });
              if (q) {
                q.answer = message;
                q.answeredAt = new Date();
                q.status = 'answered';
                q.via = sender === 'agent' ? 'agent' : 'bot';
                await q.save();
              } else {
                // If no pending question, store as standalone answered entry
                await Query.create({
                  ticketId,
                  username: ticket.username || username || null,
                  question: '(system) No prior question',
                  answer: message,
                  askedAt: new Date(),
                  answeredAt: new Date(),
                  status: 'answered',
                  via: sender === 'agent' ? 'agent' : 'bot',
                });
              }
              // Update embedded latest pending in Customer
              const uname2 = ticket.username || username || null;
              if (uname2) {
                // Find the last pending in embedded array and set answer; fallback to pushing answered entry
                const cust = await Customer.findOne({ username: uname2 }).lean();
                if (cust && Array.isArray(cust.queries)) {
                  // Find index of last pending for same ticket
                  let idx = -1;
                  for (let i = cust.queries.length - 1; i >= 0; i--) {
                    const it = cust.queries[i];
                    if (it && it.status === 'pending' && it.ticketId === ticketId) { idx = i; break; }
                  }
                  if (idx >= 0) {
                    const setObj = {};
                    setObj[`queries.${idx}.answer`] = message;
                    setObj[`queries.${idx}.answeredAt`] = new Date();
                    setObj[`queries.${idx}.status`] = 'answered';
                    setObj[`queries.${idx}.via`] = sender === 'agent' ? 'agent' : 'bot';
                    await Customer.updateOne({ username: uname2 }, { $set: setObj });
                  } else {
                    await Customer.updateOne(
                      { username: uname2 },
                      {
                        $push: {
                          queries: {
                            ticketId,
                            question: '(system) No prior question',
                            answer: message,
                            askedAt: new Date(),
                            answeredAt: new Date(),
                            status: 'answered',
                            via: sender === 'agent' ? 'agent' : 'bot',
                          },
                        },
                      }
                    );
                  }
                }
              }
            }
          } catch (qe) {
            console.error('DB update error (queries):', qe.message);
          }
        })();
      }

      // Send to all clients in the ticket room
      io.to(ticketId).emit('receive_message', {
        ticketId,
        message: messageObj
      });

      // If this is a user message and no agent is assigned, try to assign one
      if (sender === 'user' && !ticket.agentSocketId) {
        const agentId = findAvailableAgent();
        if (agentId) {
          const prevAgent = ticket.agentSocketId;
          ticket.agentSocketId = agentId;
          ticket.status = 'in_progress';

          // Notify the agent
          io.to(agentId).emit('ticket_assigned', {
            ticketId,
            status: 'in_progress',
            createdAt: ticket.createdAt,
            messages: ticket.messages
          });

          // Notify the user (only if changed)
          if (ticket.userSocketId && prevAgent !== ticket.agentSocketId) {
            io.to(ticket.userSocketId).emit('agent_connected', { ticketId, agentId });
          }
        }
      }
    }
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);

    // Remove from available agents
    availableAgents.delete(socket.id);

    // Check if this was an agent and reassign their tickets
    activeTickets.forEach((ticket, ticketId) => {
      if (ticket.agentSocketId === socket.id) {
        // Mark ticket as waiting for a new agent
        ticket.agentSocketId = null;
        ticket.status = 'waiting';

        // Notify the user that the agent disconnected
        if (ticket.userSocketId) {
          io.to(ticket.userSocketId).emit('agent_disconnected', {
            ticketId,
            message: 'Your agent has disconnected. Reassigning to a new agent...'
          });
        }

        // Try to find a new agent
        const newAgentId = findAvailableAgent();
        if (newAgentId) {
          ticket.agentSocketId = newAgentId;
          ticket.status = 'in_progress';

          // Notify the new agent
          io.to(newAgentId).emit('ticket_assigned', {
            ticketId,
            status: 'in_progress',
            createdAt: ticket.createdAt,
            messages: ticket.messages
          });

          // Notify the user about the new agent
          if (ticket.userSocketId) {
            io.to(ticket.userSocketId).emit('agent_connected', {
              ticketId,
              agentId: newAgentId
            });
          }
        } else {
          // No agents available, notify all agents
          io.emit('ticket_waiting', {
            ticketId,
            status: 'waiting',
            createdAt: ticket.createdAt,
            messageCount: ticket.messages.length
          });
        }
      }
    });
  });
});

// Start the server
server.listen(PORT, () => {
  console.log(`\n✅ Server is running on http://localhost:${PORT}`);
  console.log('\n📌 Available endpoints:');
  console.log(`- http://localhost:${PORT}/api/health (Health check)`);
  console.log(`- http://localhost:${PORT} (Client interface)`);
  console.log(`- http://localhost:${PORT}/agent (Agent interface)\n`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
  server.close(() => process.exit(1));
});
