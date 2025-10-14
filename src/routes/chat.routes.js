const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chat.controller');
const { validate } = require('../middleware/validate');
const { body } = require('express-validator');

// Chat endpoint
router.post(
  '/chat',
  [
    body('message').notEmpty().withMessage('Message is required'),
    body('sessionId').optional().isString(),
    validate
  ],
  chatController.chat
);

// Get chat history
router.get(
  '/chat/history/:sessionId',
  chatController.getChatHistory
);

module.exports = router;
