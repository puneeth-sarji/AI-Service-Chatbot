require('dotenv').config();
const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');

// Import config
const config = require('./config/config');
const logger = require('./utils/logger');

// Initialize Express app
const app = express();
const server = http.createServer(app);

// Socket.IO
const io = new Server(server, {
  cors: {
    origin: config.origin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, '../../public')));

// Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// WebSocket Connection
const activeTickets = new Map();
const availableAgents = new Set();

io.on('connection', (socket) => {
  logger.info(`Client connected: ${socket.id}`);
  
  // User connects to a ticket
  socket.on('user_connect', (ticketId) => {
    if (!activeTickets.has(ticketId)) {
      activeTickets.set(ticketId, {
        userSocketId: socket.id,
        agentSocketId: null,
        messages: [],
        status: 'waiting',
        createdAt: new Date()
      });
      logger.info(`New ticket created: ${ticketId}`);
      io.emit('new_ticket', { ticketId, status: 'waiting' });
    }
    socket.join(ticketId);
  });

  // Agent connects
  socket.on('agent_connect', () => {
    availableAgents.add(socket.id);
    logger.info(`Agent ${socket.id} is now available`);
    
    // Send all waiting tickets to the agent
    const waitingTickets = [];
    activeTickets.forEach((ticket, id) => {
      if (ticket.status === 'waiting') {
        waitingTickets.push({
          ticketId: id,
          createdAt: ticket.createdAt,
          messageCount: ticket.messages.length
        });
      }
    });
    
    if (waitingTickets.length > 0) {
      socket.emit('waiting_tickets', waitingTickets);
    }
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id}`);
    availableAgents.delete(socket.id);
  });
});

// Connect to MongoDB
async function connectToDatabase() {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/retail_chatbot';
    
    await mongoose.connect(mongoUri, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
      socketTimeoutMS: 45000, // Close sockets after 45 seconds of inactivity
    });
    
    logger.info('Successfully connected to MongoDB');
    return true;
  } catch (error) {
    logger.error('MongoDB connection error:', error);
    
    // Provide helpful error messages
    if (error.name === 'MongooseServerSelectionError') {
      console.error('\n🚨 MongoDB Connection Failed! Please ensure:');
      console.error('1. MongoDB is installed and running on your system');
      console.error('2. The connection string is correct:', process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/retail_chatbot');
      console.error('3. If using a remote MongoDB, check your network connection and credentials\n');
    }
    
    process.exit(1);
  }
}
// Start the server
const PORT = process.env.PORT || 5000;

// Initialize the database and start the server
connectToDatabase().then(() => {
  server.listen(PORT, () => {
    logger.info(`Server is running on port ${PORT}`);
    console.log(`\n✅ Server is running on http://localhost:${PORT}`);
    console.log('🔗 MongoDB connected successfully');
    console.log('\n📌 Available endpoints:');
    console.log(`- http://localhost:${PORT}/api/health (Health check)`);
    console.log(`- http://localhost:${PORT} (Client interface)`);
    console.log(`- http://localhost:${PORT}/agent (Agent interface)\n`);
  });
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  logger.error('Unhandled Rejection:', err);
  server.close(() => process.exit(1));
});
