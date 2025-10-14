const mongoose = require('mongoose');

const querySchema = new mongoose.Schema(
  {
    ticketId: { type: String, index: true },
    username: { type: String, index: true },
    question: { type: String, required: true },
    answer: { type: String, default: null },
    askedAt: { type: Date, default: Date.now },
    answeredAt: { type: Date, default: null },
    status: { type: String, enum: ['pending', 'answered'], default: 'pending', index: true },
    via: { type: String, enum: ['agent', 'bot', 'unknown'], default: 'unknown' },
  },
  {
    timestamps: false,
    collection: 'queries',
  }
);

module.exports = mongoose.model('Query', querySchema);
