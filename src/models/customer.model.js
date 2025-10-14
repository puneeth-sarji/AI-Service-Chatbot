const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, index: true },
    name: { type: String, default: null },
    email: { type: String, default: null },
    lastLogin: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    // Embedded log of queries per customer
    queries: {
      type: [
        new mongoose.Schema(
          {
            ticketId: { type: String },
            question: { type: String, required: true },
            answer: { type: String, default: null },
            askedAt: { type: Date, default: Date.now },
            answeredAt: { type: Date, default: null },
            via: { type: String, enum: ['agent', 'bot', 'unknown'], default: 'unknown' },
            status: { type: String, enum: ['pending', 'answered'], default: 'pending' },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  {
    collection: 'customers',
    timestamps: false,
  }
);

module.exports = mongoose.model('Customer', customerSchema);
