const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema(
  {
    sender: { type: String, enum: ['user', 'agent', 'system'], required: true },
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const TicketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, required: true, unique: true, index: true },
    username: { type: String, default: null, index: true },
    userSocketId: { type: String, default: null },
    agentSocketId: { type: String, default: null },
    agentName: { type: String, default: null },
    status: { type: String, enum: ['waiting', 'in_progress', 'resolved'], default: 'waiting', index: true },
    messages: { type: [MessageSchema], default: [] },
    createdAt: { type: Date, default: Date.now },
    lastActivity: { type: Date, default: Date.now },
  },
  {
    timestamps: false,
    collection: 'tickets',
  }
);

module.exports = mongoose.model('Ticket', TicketSchema);
