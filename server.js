require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const cookieParser = require('cookie-parser');
const http = require('http');

const app = express();
const server = http.createServer(app);
const { Server } = require('socket.io');
const io = new Server(server, { cors: { origin: true, credentials: true } });

// Config
const PORT = process.env.PORT || 5000;
const ORIGIN = process.env.ORIGIN || `http://localhost:${PORT}`;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/retail_chatbot';
const AGENT_PASSWORD = process.env.AGENT_PASSWORD || 'admin123';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';

// Middleware
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// MongoDB connection
mongoose
  .connect(MONGO_URI, { dbName: undefined })
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err.message));

// Schemas
const MessageSchema = new mongoose.Schema(
  {
    sender: { type: String, enum: ['user', 'bot', 'agent'], required: true },
    text: { type: String, required: true },
    timestamp: { type: Date, default: Date.now }
  },
  { _id: false }
);

const TicketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, default: () => uuidv4(), unique: true },
    sessionId: { type: String, index: true },
    status: { type: String, enum: ['open', 'assigned', 'closed'], default: 'open' },
    intent: { type: String },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    messages: [MessageSchema],
  },
  { timestamps: true }
);

const Ticket = mongoose.model('Ticket', TicketSchema);

// Store all Q&A for a browsing session (pre-escalation transcripts)
const SessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, unique: true, index: true },
    messages: [MessageSchema],
  },
  { timestamps: true }
);
const Session = mongoose.model('Session', SessionSchema);

// Catalog of options and suggested questions (for homepage browse)
const CATALOG = [
  {
    category: 'Orders',
    description: 'Tracking and order-related questions',
    questions: [
      'Where is my order?',
      'Track my order ORD12345',
      'How do I change my shipping address?',
    ],
  },
  {
    category: 'Returns & Refunds',
    description: 'Return policy and refunds',
    questions: [
      'Return policy',
      'How to return an item?',
      'When will I get my refund?',
    ],
  },
  {
    category: 'Payments',
    description: 'Payment issues and methods',
    questions: [
      'Payment failed',
      'Payment status',
      'Card declined',
    ],
  },
  {
    category: 'Shipping',
    description: 'Shipping costs and timelines',
    questions: [
      'Shipping options',
      'Do you offer free shipping?',
      'How long does delivery take?',
    ],
  },
  {
    category: 'Talk to human',
    description: 'Escalate to a human support agent',
    questions: [
      'agent',
      'I want to talk to a person',
    ],
  },
];

app.get('/api/catalog', (req, res) => {
  res.json(CATALOG);
});
// Basic rule-based intents
const KNOWLEDGE_BASE = [
  {
    tag: 'greeting',
    patterns: ['hi', 'hello', 'hey', 'good morning', 'good afternoon'],
    responses: ["Hello! Welcome to our store. How can I assist you today?"],
  },
  {
    tag: 'order_status',
    patterns: ['order status', 'where is my order', 'track my order', 'order tracking'],
    responses: ["To check your order status, please share your order number (e.g., ORD12345)."],
  },
  {
    tag: 'returns',
    patterns: ['return policy', 'how to return', 'can I return', 'refund policy'],
    responses: ["You can return items within 30 days. Would you like me to start a return request?"],
  },
  {
    tag: 'refunds',
    patterns: ['refund', 'refunds', 'money back', 'when will I get my refund'],
    responses: ["Refunds are processed within 5-7 business days after we receive your returned item. Can I help you with a return request?"]
  },
  {
    tag: 'payments',
    patterns: ['payment failed', 'payment issue', 'card declined', 'upi not working', 'payment status'],
    responses: ["I'm sorry about the payment trouble. Please confirm: did you see a charge on your account? I can guide you to retry or escalate to an agent."]
  },
  {
    tag: 'shipping',
    patterns: ['shipping cost', 'delivery time', 'shipping options', 'free shipping', 'how long delivery'],
    responses: ["Standard delivery takes 3-5 business days. Orders over $50 qualify for free shipping."]
  },
  {
    tag: 'human_agent',
    patterns: ['human', 'agent', 'representative', 'talk to person', 'real person'],
    responses: ["I'll connect you with a human agent. Please hold while I transfer you."],
  },
];

function detectIntent(message) {
  const text = message.toLowerCase();
  for (const intent of KNOWLEDGE_BASE) {
    for (const p of intent.patterns) {
      if (text.includes(p)) return intent;
    }
  }
  return null;
}

// Optional LLM-based intent detection (returns a tag string or null)
async function llmDetectIntentTag(message) {
  try {
    if (!OPENAI_API_KEY) return null;
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        temperature: 0,
        messages: [
          { role: 'system', content: 'You classify a user message into one of these tags: greeting, order_status, returns, refunds, payments, shipping, human_agent. Respond with only the tag.' },
          { role: 'user', content: message }
        ]
      })
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const content = data.choices?.[0]?.message?.content?.trim().toLowerCase();
    const allowed = new Set(['greeting','order_status','returns','refunds','payments','shipping','human_agent']);
    if (content && allowed.has(content)) return content;
    return null;
  } catch (_) { return null; }
}

async function detectIntentAsync(message) {
  const tag = await llmDetectIntentTag(message);
  if (tag) return KNOWLEDGE_BASE.find(k => k.tag === tag) || { tag, responses: ["I'll connect you with a human agent."] };
  return detectIntent(message);
}

// Dummy order lookup for pattern ORD12345
function lookupOrderFromText(message) {
  const m = message.toUpperCase().match(/ORD\d{5,}/);
  if (!m) return null;
  const orderId = m[0];
  // Dummy status rotation by last digit
  const statuses = ['Processing', 'Packed', 'Shipped', 'Out for delivery', 'Delivered'];
  const idx = parseInt(orderId.replace(/\D/g, '').slice(-1)) % statuses.length;
  return { orderId, status: statuses[idx], eta: '2-3 business days' };
}

// API: Chat with bot
app.post('/api/chat', async (req, res) => {
  try {
    const { sessionId, message } = req.body || {};
    console.log('[CHAT] incoming', { sessionId, message });
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const intent = await detectIntentAsync(message);
    console.log('[CHAT] detected intent', intent && intent.tag);

    // Human handoff trigger: explicit request or repeated fallback (simplified)
    const needsAgent = intent && intent.tag === 'human_agent';

    let responseText = "I'm sorry, I didn't understand that. You can ask about order status, returns, or say 'agent' for a human.";
    let intentTag = null;

    if (intent) {
      responseText = intent.responses[0];
      intentTag = intent.tag;
    }

    // If order status intent and message contains an order id, provide a dummy lookup
    if (intent && intent.tag === 'order_status') {
      const info = lookupOrderFromText(message);
      if (info) {
        responseText = `Order ${info.orderId} is currently: ${info.status}. Estimated delivery: ${info.eta}.`;
      }
    }

    // Echo structure
    const payload = { response: responseText, intent: intentTag, escalate: !!needsAgent };

    // Persist session transcript (user + bot)
    try {
      const sessionKey = sessionId || uuidv4();
      await Session.findOneAndUpdate(
        { sessionId: sessionKey },
        {
          sessionId: sessionKey,
          $push: {
            messages: { $each: [ { sender: 'user', text: message }, { sender: 'bot', text: responseText } ] }
          }
        },
        { upsert: true, new: true }
      );
    } catch (se) {
      console.error('[SESSION SAVE ERROR]', se.message);
    }

    // Create ticket on escalation and store initial transcript
    if (needsAgent) {
      const ticket = await Ticket.create({
        sessionId: sessionId || uuidv4(),
        intent: intentTag,
        status: 'open',
        messages: [
          { sender: 'user', text: message },
          { sender: 'bot', text: responseText },
        ],
      });
      console.log('[CHAT] ticket created', ticket.ticketId);
      payload.ticketId = ticket.ticketId;
      payload.message = 'Transferring to a human agent. Your ticket number is ' + ticket.ticketId;
      // Notify agents in real-time
      io.emit('ticket:new', { ticketId: ticket.ticketId, intent: ticket.intent });
    }

    return res.json(payload);
  } catch (err) {
    console.error('Chat error:', err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Update ticket status (open/closed)
app.patch('/api/tickets/:ticketId/status', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { status } = req.body || {};
    if (!['open','assigned','closed'].includes(status)) return res.status(400).json({ error: 'invalid status' });
    const t = await Ticket.findOneAndUpdate({ ticketId }, { status }, { new: true });
    if (!t) return res.status(404).json({ error: 'ticket not found' });
    io.emit('ticket:updated', { ticketId, status });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// Analytics: top intents from tickets and deflection rate
app.get('/api/analytics', async (req, res) => {
  try {
    const totalSessions = await Session.estimatedDocumentCount();
    const tickets = await Ticket.find({}, { intent: 1, sessionId: 1 });
    const intentCounts = {};
    const sessionIdsWithTickets = new Set();
    tickets.forEach(t => {
      if (t.intent) intentCounts[t.intent] = (intentCounts[t.intent] || 0) + 1;
      if (t.sessionId) sessionIdsWithTickets.add(t.sessionId);
    });
    const topIntents = Object.entries(intentCounts)
      .map(([intent, count]) => ({ intent, count }))
      .sort((a,b) => b.count - a.count)
      .slice(0, 10);
    const deflected = Math.max(0, totalSessions - sessionIdsWithTickets.size);
    const deflectionRate = totalSessions ? deflected / totalSessions : 0;
    res.json({ totals: { sessions: totalSessions, tickets: tickets.length }, topIntents, deflectionRate });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// API: Append user message to a ticket (when already escalated)
app.post('/api/tickets/:ticketId/user-message', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { text } = req.body || {};
    console.log('[USER MESSAGE]', { ticketId, text });
    if (!text) return res.status(400).json({ error: 'text required' });

    const ticket = await Ticket.findOneAndUpdate(
      { ticketId },
      { $push: { messages: { sender: 'user', text } } },
      { new: true }
    );
    if (!ticket) return res.status(404).json({ error: 'ticket not found' });
    // Also append to session transcript when available
    try {
      if (ticket.sessionId) {
        await Session.findOneAndUpdate(
          { sessionId: ticket.sessionId },
          { $push: { messages: { sender: 'user', text } } },
          { upsert: true }
        );
      }
    } catch (se) { console.error('[SESSION APPEND ERROR]', se.message); }
    // Broadcast update
    io.emit('ticket:updated', { ticketId, message: { sender: 'user', text } });

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// API: Agent replies to a ticket
app.post('/api/tickets/:ticketId/agent-message', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { text } = req.body || {};
    console.log('[AGENT MESSAGE]', { ticketId, text });
    if (!text) return res.status(400).json({ error: 'text required' });

    const ticket = await Ticket.findOneAndUpdate(
      { ticketId },
      { $push: { messages: { sender: 'agent', text } } },
      { new: true }
    );
    if (!ticket) return res.status(404).json({ error: 'ticket not found' });
    // Broadcast update
    io.emit('ticket:updated', { ticketId, message: { sender: 'agent', text } });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// API: Bot appends a message to a ticket (post-escalation automated reply)
app.post('/api/tickets/:ticketId/bot-message', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { text } = req.body || {};
    console.log('[BOT MESSAGE]', { ticketId, text });
    if (!text) return res.status(400).json({ error: 'text required' });

    const ticket = await Ticket.findOneAndUpdate(
      { ticketId },
      { $push: { messages: { sender: 'bot', text } } },
      { new: true }
    );
    if (!ticket) return res.status(404).json({ error: 'ticket not found' });
    // Also append to session transcript when available
    try {
      if (ticket.sessionId) {
        await Session.findOneAndUpdate(
          { sessionId: ticket.sessionId },
          { $push: { messages: { sender: 'bot', text } } },
          { upsert: true }
        );
      }
    } catch (se) { console.error('[SESSION APPEND ERROR]', se.message); }
    // Broadcast update
    io.emit('ticket:updated', { ticketId, message: { sender: 'bot', text } });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// API: List tickets by status
app.get('/api/tickets', async (req, res) => {
  try {
    const { status = 'open' } = req.query;
    const tickets = await Ticket.find({ status }).sort({ createdAt: -1 }).limit(50);
    res.json(tickets.map(t => ({
      ticketId: t.ticketId,
      status: t.status,
      intent: t.intent,
      createdAt: t.createdAt,
      lastMessage: t.messages[t.messages.length - 1]?.text || '',
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// API: Get full conversation
app.get('/api/tickets/:ticketId', async (req, res) => {
  try {
    const ticket = await Ticket.findOne({ ticketId: req.params.ticketId });
    if (!ticket) return res.status(404).json({ error: 'ticket not found' });
    res.json(ticket);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// Health and test endpoints
app.get('/api/health', async (req, res) => {
  try {
    await mongoose.connection.db.admin().ping();
    res.json({ ok: true, mongo: 'connected' });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.post('/api/test/create-ticket', async (req, res) => {
  try {
    const t = await Ticket.create({
      sessionId: uuidv4(),
      intent: 'test',
      status: 'open',
      messages: [
        { sender: 'user', text: 'Test user message' },
        { sender: 'bot', text: 'Test bot message' }
      ]
    });
    io.emit('ticket:new', { ticketId: t.ticketId, intent: t.intent });
    res.json({ ok: true, ticketId: t.ticketId });
  } catch (e) {
    console.error('Test ticket error', e);
    res.status(500).json({ error: e.message });
  }
});

// Serve frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
// Simple agent auth
function requireAgent(req, res, next) {
  if (req.cookies && req.cookies.agent_auth === 'ok') return next();
  return res.redirect('/agent-login');
}
app.get('/agent', requireAgent, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'agent.html'));
});
app.get('/agent-login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'agent-login.html'));
});
app.post('/api/agent/login', (req, res) => {
  const { password } = req.body || {};
  if (password && password === AGENT_PASSWORD) {
    res.cookie('agent_auth', 'ok', { httpOnly: true, sameSite: 'lax' });
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'invalid password' });
});
app.post('/api/agent/logout', (req, res) => {
  res.clearCookie('agent_auth');
  res.json({ ok: true });
});

io.on('connection', (socket) => {
  // For future: rooms per ticketId, etc.
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
