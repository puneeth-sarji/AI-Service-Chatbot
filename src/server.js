const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');
const { createTerminus } = require('@godaddy/terminus');

const config = require('./config/config');
const logger = require('./utils/logger');
const { errorConverter, errorHandler, notFound } = require('./middleware/error');

class ServerApp {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.io = new Server(this.server, {
      cors: {
        origin: config.origin,
        methods: ['GET', 'POST'],
        credentials: true,
      },
    });

    this.initializeDatabase();
    this.initializeMiddlewares();
    this.initializeRoutes();
    this.initializeErrorHandling();
    this.initializeWebSocket();
    this.initializeTerminus();
  }

  async initializeDatabase() {
    try {
      await mongoose.connect(config.mongoose.url, config.mongoose.options);
      logger.info('Connected to MongoDB');
    } catch (error) {
      logger.error('MongoDB connection error:', error);
      process.exit(1);
    }
  }

  initializeMiddlewares() {
    // Security headers
    this.app.use(helmet());

    // Enable CORS
    this.app.use(cors({
      origin: config.origin,
      credentials: true,
    }));

    // Parse JSON request body
    this.app.use(express.json({ limit: '10kb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10kb' }));

    // Logging
    if (config.env !== 'test') {
      this.app.use(morgan('combined', { stream: logger.stream }));
    }

    // Gzip compression
    this.app.use(compression());

    // Rate limiting
    if (config.features.rateLimiting) {
      const limiter = rateLimit({
        windowMs: config.rateLimit.windowMs,
        max: config.rateLimit.max,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res) => {
          res.status(429).json({
            status: 'error',
            message: 'Too many requests, please try again later.',
          });
        },
      });
      this.app.use(config.apiPrefix, limiter);
    }

    // Static files
    const publicPath = path.join(__dirname, '../../public');
    this.app.use(express.static(publicPath));
    
    // Serve index.html for any other routes (SPA)
    this.app.get('*', (req, res) => {
      res.sendFile(path.join(publicPath, 'index.html'));
    });

    // Request logging
    this.app.use((req, res, next) => {
      logger.info(`Incoming -> Method: [${req.method}] - URL: [${req.url}] - IP: [${req.socket.remoteAddress}]`);
      res.on('finish', () => {
        logger.info(`Outgoing -> Method: [${req.method}] - URL: [${req.url}] - IP: [${req.socket.remoteAddress}] - Status: [${res.statusCode}]`);
      });
      next();
    });
  }

  initializeRoutes() {
    // Health check endpoint
    this.app.get(`${config.apiPrefix}/health`, (req, res) => {
      res.status(200).json({
        status: 'OK',
        message: 'Server is running',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      });
    });

    // API routes
    const chatRoutes = require('./routes/chat.routes');
    this.app.use(`${config.apiPrefix}`, chatRoutes);

    // Serve frontend in production
    if (process.env.NODE_ENV === 'production') {
      this.app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname, '../public', 'index.html'));
      });
    }
  }

  initializeErrorHandling() {
    // Handle 404
    this.app.use(notFound);

    // Convert error to ApiError, if needed
    this.app.use(errorConverter);

    // Handle error
    this.app.use(errorHandler);
  }

  initializeWebSocket() {
    // Store active tickets and their connections
    const activeTickets = new Map(); // ticketId -> { userSocketId, agentSocketId, messages: [] }
    const availableAgents = new Set();

    this.io.on('connection', (socket) => {
      logger.info(`Client connected: ${socket.id}`);
      let userRole = null;
      let currentTicketId = null;

      // User requests to start a chat
      socket.on('user_connect', (ticketId) => {
        userRole = 'user';
        currentTicketId = ticketId;
        
        // Initialize ticket if it doesn't exist
        if (!activeTickets.has(ticketId)) {
          activeTickets.set(ticketId, {
            userSocketId: socket.id,
            agentSocketId: null,
            messages: [],
            status: 'waiting', // waiting, in-progress, closed
            createdAt: new Date()
          });
          logger.info(`New ticket created: ${ticketId}`);
          
          // Notify all agents about new ticket
          this.io.emit('new_ticket', {
            ticketId,
            status: 'waiting',
            createdAt: new Date()
          });
        } else {
          // Reconnect to existing ticket
          const ticket = activeTickets.get(ticketId);
          ticket.userSocketId = socket.id;
          
          // Send chat history to reconnecting user
          socket.emit('chat_history', {
            ticketId,
            messages: ticket.messages,
            status: ticket.status
          });
          
          // If agent is assigned, notify them about user reconnection
          if (ticket.agentSocketId) {
            this.io.to(ticket.agentSocketId).emit('user_online', { ticketId });
          }
        }
        
        // Join the ticket room
        socket.join(ticketId);
        logger.info(`User ${socket.id} connected to ticket ${ticketId}`);
      });

      // Agent connects and becomes available
      socket.on('agent_connect', () => {
        userRole = 'agent';
        availableAgents.add(socket.id);
        logger.info(`Agent ${socket.id} is now available`);
        
        // Send all waiting tickets to the agent
        const waitingTickets = [];
        activeTickets.forEach((ticket, ticketId) => {
          if (ticket.status === 'waiting') {
            waitingTickets.push({
              ticketId,
              createdAt: ticket.createdAt,
              messageCount: ticket.messages.length
            });
          }
        });
        
        if (waitingTickets.length > 0) {
          socket.emit('waiting_tickets', waitingTickets);
        }
      });

      // Agent accepts a ticket
      socket.on('agent_accept_ticket', (ticketId) => {
        if (userRole !== 'agent') return;
        
        const ticket = activeTickets.get(ticketId);
        if (!ticket || ticket.status !== 'waiting') {
          return socket.emit('error', { message: 'Ticket not available' });
        }
        
        // Assign agent to ticket
        ticket.agentSocketId = socket.id;
        ticket.status = 'in-progress';
        currentTicketId = ticketId;
        
        // Join the ticket room
        socket.join(ticketId);
        
        // Notify user that agent has joined
        if (ticket.userSocketId) {
          this.io.to(ticket.userSocketId).emit('agent_joined', { ticketId });
        }
        
        // Send chat history to agent
        socket.emit('chat_history', {
          ticketId,
          messages: ticket.messages,
          status: ticket.status
        });
        
        // Remove agent from available agents
        availableAgents.delete(socket.id);
        
        // Notify all agents that this ticket is taken
        this.io.emit('ticket_assigned', { ticketId, agentId: socket.id });
        
        logger.info(`Agent ${socket.id} accepted ticket ${ticketId}`);
      });

      // Handle chat messages
      socket.on('send_message', (data) => {
        const { ticketId, message, sender } = data;
        const ticket = activeTickets.get(ticketId);
        
        if (!ticket) {
          return socket.emit('error', { message: 'Ticket not found' });
        }
        
        // Create message object
        const messageObj = {
          id: Date.now().toString(),
          sender,
          message,
          timestamp: new Date(),
          type: 'text'
        };
        
        // Add message to ticket history
        ticket.messages.push(messageObj);
        
        // Broadcast message to all in the ticket room
        this.io.to(ticketId).emit('receive_message', {
          ticketId,
          message: messageObj
        });
        
        // If it's an agent message and user is offline, consider sending a notification
        if (sender === 'agent' && !this.io.sockets.sockets.get(ticket.userSocketId)?.connected) {
          // Here you could integrate with email/SMS notifications
          logger.info(`User ${ticket.userSocketId} is offline. Consider sending a notification.`);
        }
      });

      // Handle typing indicators
      socket.on('typing', (data) => {
        const { ticketId, isTyping } = data;
        const ticket = activeTickets.get(ticketId);
        
        if (!ticket) return;
        
        // Notify the other party in the ticket
        const targetSocketId = userRole === 'user' ? ticket.agentSocketId : ticket.userSocketId;
        if (targetSocketId) {
          this.io.to(targetSocketId).emit('user_typing', {
            ticketId,
            userId: socket.id,
            isTyping
          });
        }
      });

      // Handle disconnection
      socket.on('disconnect', () => {
        logger.info(`${userRole || 'User'} disconnected: ${socket.id}`);
        
        if (userRole === 'agent') {
          // Remove from available agents
          availableAgents.delete(socket.id);
          
          // If agent was handling a ticket, mark it as waiting for reassignment
          if (currentTicketId) {
            const ticket = activeTickets.get(currentTicketId);
            if (ticket && ticket.agentSocketId === socket.id) {
              ticket.agentSocketId = null;
              ticket.status = 'waiting';
              
              // Notify user that agent disconnected
              if (ticket.userSocketId) {
                this.io.to(ticket.userSocketId).emit('agent_disconnected', {
                  ticketId: currentTicketId
                });
              }
              
              // Notify other available agents
              if (availableAgents.size > 0) {
                this.io.to([...availableAgents]).emit('new_ticket', {
                  ticketId: currentTicketId,
                  status: 'waiting',
                  createdAt: ticket.createdAt
                });
              }
            }
          }
        } else if (userRole === 'user' && currentTicketId) {
          // User disconnected, notify agent if any
          const ticket = activeTickets.get(currentTicketId);
          if (ticket && ticket.agentSocketId) {
            this.io.to(ticket.agentSocketId).emit('user_disconnected', {
              ticketId: currentTicketId
            });
          }
        }
      });
      
      // Close a ticket
      socket.on('close_ticket', (ticketId) => {
        const ticket = activeTickets.get(ticketId);
        if (!ticket) return;
        
        // Only allow agent or user who opened the ticket to close it
        if ((userRole === 'agent' && ticket.agentSocketId === socket.id) || 
            (userRole === 'user' && ticket.userSocketId === socket.id)) {
          
          ticket.status = 'closed';
          ticket.closedAt = new Date();
          
          // Notify both parties
          this.io.to(ticketId).emit('ticket_closed', { ticketId });
          
          // Remove ticket after a delay to allow for final messages
          setTimeout(() => {
            activeTickets.delete(ticketId);
            logger.info(`Ticket ${ticketId} has been closed and removed`);
          }, 10000); // 10 seconds delay
          
          // If agent, make them available for new tickets
          if (userRole === 'agent') {
            availableAgents.add(socket.id);
            // Send next waiting ticket if any
            for (const [id, t] of activeTickets) {
              if (t.status === 'waiting') {
                socket.emit('new_ticket', {
                  ticketId: id,
                  status: 'waiting',
                  createdAt: t.createdAt
                });
                break;
              }
            }
          }
        }
      });
  }

  initializeTerminus() {
    const onSignal = async () => {
      logger.info('Server is starting cleanup');
      try {
        await mongoose.connection.close();
        logger.info('MongoDB connection closed');
        return Promise.resolve();
      } catch (error) {
        logger.error('Error during cleanup:', error);
        return Promise.reject(error);
      }
    };

    const onShutdown = () => {
      logger.info('Cleanup finished, server is shutting down');
      return Promise.resolve();
    };

    const healthCheck = () => {
      return Promise.resolve(
        !this.server.listening ? new Error('Server not listening') : undefined
      );
    };

    createTerminus(this.server, {
      signal: 'SIGINT',
      healthChecks: { '/healthcheck': healthCheck },
      onSignal,
      onShutdown,
      logger: (msg, err) => logger.error(msg, err),
    });
  }

  start() {
    this.server.listen(config.port, () => {
      logger.info(`Server running on port ${config.port} in ${config.env} mode`);
      logger.info(`API Documentation available at http://localhost:${config.port}${config.apiPrefix}/docs`);
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (err) => {
      logger.error('Unhandled Rejection:', err);
      // Close server & exit process
      this.server.close(() => process.exit(1));
    });
  }
}

// Create and start server
const app = new ServerApp();
app.start();

module.exports = app;
