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

// Initialize Express app
const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_key';

// Optional: Connect to MongoDB if MONGO_URI is provided
const MONGO_URI = process.env.MONGO_URI;
let mongoConnected = false;
if (MONGO_URI) {
  mongoose
    .connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000,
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
    origin: process.env.ORIGIN || 'http://localhost:5000',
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
      } catch (_) {}
    })();
    return res.json({ token });
  } catch (e) {
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Agent login using shared password in .env (AGENT_PASSWORD)
app.post('/api/agent/login', (req, res) => {
  try {
    const { password, name } = req.body || {};
    const expected = (process.env.AGENT_PASSWORD || '').trim();
    if (!expected) return res.status(500).json({ error: 'Agent auth not configured' });
    if (!password || password.trim() !== expected) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    const agentName = (name || '').trim() || 'Agent';
    const token = jwt.sign({ role: 'agent', agentName }, JWT_SECRET, { expiresIn: '30d' });
    return res.json({ token });
  } catch (e) {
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

// Sample catalog for suggestions in the UI
app.get('/api/catalog', (req, res) => {
  res.json([
    {
      category: 'Orders',
      description: 'Questions about order status, changes, or cancellations',
      questions: [
        'What is the status of my order?',
        'Can I change my delivery address?',
        'How do I cancel my order?'
      ]
    },
    {
      category: 'Returns & Refunds',
      description: 'Information on returns, exchanges, and refunds',
      questions: [
        'How do I return a product?',
        'How long do refunds take?',
        'What is your return policy?'
      ]
    },
    {
      category: 'Payments',
      description: 'Billing, payment methods, and charges',
      questions: [
        'What payment methods are accepted?',
        'Why was my card declined?',
        'How do I get an invoice?'
      ]
    }
  ]);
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
    let ticketId = null;
    let username = null;
    let justResume = false;
    if (typeof payload === 'string') {
      ticketId = payload;
    } else if (payload && typeof payload === 'object') {
      ticketId = payload.ticketId || null;
      username = (payload.username || socket.data.username || '').trim() || null;
      justResume = !!payload.justResume;
    }

    // Try to find existing active ticket by username if no ticketId provided
    if (!ticketId && username) {
      // Search in-memory first
      for (const [id, t] of activeTickets.entries()) {
        if (t.username === username && t.status !== 'resolved') {
          ticketId = id;
          break;
        }
      }
      // If not found in memory, try to load from DB
      if (!ticketId && mongoConnected) {
        try {
          const doc = await Ticket.findOne({ username, status: { $ne: 'resolved' } }).lean();
          if (doc) {
            ticketId = doc.ticketId;
            // hydrate memory cache for real-time handling
            activeTickets.set(ticketId, {
              username: doc.username || username,
              userSocketId: socket.id,
              agentSocketId: doc.agentSocketId || null,
              messages: Array.isArray(doc.messages) ? doc.messages : [],
              status: doc.status || 'waiting',
              createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
              lastActivity: doc.lastActivity ? new Date(doc.lastActivity) : new Date(),
            });
          }
        } catch (e) {
          console.error('DB find error (resume by username):', e.message);
        }
      }
    }

    // If justResume is true and we still don't have a ticketId, do not create
    if (!ticketId && justResume) {
      socket.emit('ticket_info', { ticketId: null, status: 'none', hasAgent: false, messages: [] });
      return;
    }

    // If still no ticketId, create a new one
    if (!ticketId) {
      ticketId = `ticket-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }

    // Create or update ticket
    const isNewTicket = !activeTickets.has(ticketId);
    const ticket = activeTickets.get(ticketId) || {
      username: username,
      userSocketId: socket.id,
      agentSocketId: null,
      messages: [],
      status: 'waiting',
      createdAt: new Date(),
      lastActivity: new Date()
    };
    
    // Update user socket ID
    ticket.userSocketId = socket.id;
    ticket.lastActivity = new Date();
    // Keep username if provided
    if (username && !ticket.username) ticket.username = username;
    activeTickets.set(ticketId, ticket);
    
    if (isNewTicket && !justResume) {
      console.log(`New ticket created: ${ticketId}`);
      // Persist ticket to DB (upsert)
      if (mongoConnected) {
        Ticket.updateOne(
          { ticketId },
          {
            $setOnInsert: {
              ticketId,
              createdAt: ticket.createdAt,
            },
            $set: {
              username: ticket.username || username || null,
              userSocketId: ticket.userSocketId,
              agentSocketId: ticket.agentSocketId,
              status: ticket.status,
              lastActivity: ticket.lastActivity,
            },
          },
          { upsert: true }
        ).catch((e) => console.error('DB upsert error (new ticket):', e.message));
      }
      
      // Try to assign an available agent
      const agentId = findAvailableAgent();
      if (agentId) {
        ticket.agentSocketId = agentId;
        ticket.status = 'in_progress';
        
        // Join room for new agent and notify
        const newAgentSocket = io.sockets.sockets.get(agentId);
        if (newAgentSocket) {
          ticket.agentName = newAgentSocket.data && newAgentSocket.data.agentName ? newAgentSocket.data.agentName : (ticket.agentName || 'Agent');
          newAgentSocket.join(ticketId);
        }
        io.to(agentId).emit('ticket_assigned', {
          ticketId,
          status: 'in_progress',
          username: ticket.username || null,
          agentName: ticket.agentName || null,
          createdAt: ticket.createdAt,
          messages: ticket.messages
        });
      }
      
      // Notify all agents about the new ticket
      io.emit('new_ticket', { 
        ticketId,
        username: ticket.username || 'guest',
        status: ticket.status,
        createdAt: ticket.createdAt,
        messageCount: 0
      });
    } else {
      // If reconnecting and has an agent, notify them
      if (ticket.agentSocketId) {
        io.to(ticket.agentSocketId).emit('user_reconnected', { ticketId });
      }
    }
    
    // Join the ticket room
    socket.join(ticketId);
    
    // Send ticket info to the client
    socket.emit('ticket_info', {
      ticketId,
      status: ticket.status,
      username: ticket.username || null,
      hasAgent: !!ticket.agentSocketId,
      messages: ticket.messages
    });
  });

  // Agent connects
  socket.on('agent_connect', () => {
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
      if (ticket.status === 'waiting' || ticket.status === 'in_progress' || ticket.status === 'resolved') {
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
      if (ticket.status === 'waiting' || ticket.status === 'in_progress' || ticket.status === 'resolved') {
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
      Ticket.updateOne({ ticketId }, { $set: { agentSocketId: ticket.agentSocketId, agentName: ticket.agentName, status: ticket.status } }).catch(()=>{});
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
      Ticket.updateOne({ ticketId }, { $set: { agentSocketId: ticket.agentSocketId, agentName: ticket.agentName, status: ticket.status } }).catch(()=>{});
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
          if (t.username === username && t.status !== 'resolved') {
            ticketId = id;
            ticket = t;
            break;
          }
        }
        // if still not found, try DB
        if (!ticket && mongoConnected) {
          try {
            const doc = await Ticket.findOne({ username, status: { $ne: 'resolved' } }).lean();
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
      try { socket.join(ticketId); } catch (_) {}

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
