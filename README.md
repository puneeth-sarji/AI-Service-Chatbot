# AI Service Chatbot with Order Tracking (Node/Express/MongoDB)

A professional, real-time AI-powered customer service chatbot for retail companies with seamless human handoff, order tracking, and advanced features. Built with Node.js, Express, Socket.IO, and MongoDB.

## ✨ Features

### 🤖 AI-Powered Chatbot
- **Rule-based intent detection** for common queries (order status, returns, greetings, help)
- **Advanced command handling** - responds instantly to basic commands without server round-trips
- **Smart escalation** to human agents on explicit request ("agent", "human", etc.)
- **Context-aware responses** with conversation memory

### 🎫 Real-Time Ticketing System
- **WebSocket-powered** real-time communication between customers and agents
- **Ticket management** with message transcripts stored in MongoDB
- **Agent dashboard** with live ticket queue and status tracking
- **Audio notifications** for new tickets with multiple fallback options
- **Typing indicators** and real-time message updates

### 📦 Advanced Order Tracking
- **Complete order lookup** by order number
- **Real-time tracking history** with step-by-step updates
- **Multi-status support** (Processing, Shipped, In Transit, Delivered)
- **Detailed order information** including items, pricing, shipping, and carrier info
- **Sample dataset** with 5+ test orders included

### 🎤 Voice & Accessibility Features
- **Voice input** support for hands-free interaction
- **Responsive design** that works on mobile, tablet, and desktop
- **Accessibility features** with proper ARIA labels and keyboard navigation

### 📊 Analytics & Insights
- **Analytics dashboard** for business intelligence
- **Real-time metrics** and conversation insights
- **Agent performance tracking**
- **Customer satisfaction monitoring**

### 🔐 Security & Authentication
- **JWT-based authentication** for agents
- **Secure WebSocket connections**
- **Input validation** and sanitization
- **Rate limiting** and security headers

## 🛠️ Tech Stack

### Backend
- **Node.js** + **Express.js** - Server framework
- **Socket.IO** - Real-time bidirectional communication
- **MongoDB** + **Mongoose** - Database and ODM
- **JWT** - Authentication tokens
- **bcryptjs** - Password hashing

### Frontend
- **Vanilla HTML/CSS/JavaScript** - No frameworks for simplicity
- **Web Speech API** - Voice input support
- **Web Audio API** - Audio notifications with fallbacks
- **Responsive CSS** with modern design patterns

### Development Tools
- **Nodemon** - Development server with auto-restart
- **ESLint** - Code linting
- **Prettier** - Code formatting
- **Jest** - Testing framework

## 🚀 Quick Start

### Prerequisites
- **Node.js** (v16+ recommended)
- **MongoDB** (local installation or MongoDB Atlas)
- **npm** or **yarn** package manager

### Installation

1. **Clone and install dependencies:**
```bash
git clone <repository-url>
cd ai-service-chatbot
npm install
```

2. **Set up environment variables:**
```bash
# Copy the example env file
cp .env.example .env

# Edit .env with your configuration
PORT=3000
MONGO_URI=mongodb://localhost:27017/chatbot_db
JWT_SECRET=your_super_secret_jwt_key_here
```

3. **Start MongoDB:**
```bash
# For local MongoDB
mongod

# Or use MongoDB Atlas and update MONGO_URI in .env
```

4. **Start the application:**
```bash
# Development mode (with auto-restart)
npm run dev

# Production mode
npm start
```

5. **Open in browser:**
- **Customer Chat:** http://localhost:3000
- **Agent Dashboard:** http://localhost:3000/agent
- **Analytics:** http://localhost:3000/analytics

## 🎯 How to Use

### For Customers
1. **Visit** http://localhost:3000
2. **Enter your name** to start chatting
3. **Ask questions** like:
   - "Where is my order?"
   - "Help me with returns"
   - "I need to speak to an agent"
   - "Show me the catalog"
4. **Use voice input** by clicking the microphone icon
5. **Track orders** by providing order numbers (e.g., ORD-2024-001)

### For Agents
1. **Visit** http://localhost:3000/agent-login
2. **Login** with agent credentials
3. **View waiting tickets** in the dashboard
4. **Chat with customers** in real-time
5. **Close tickets** when conversations are complete

### Available Commands
The chatbot responds instantly to these commands:
- **help** - Show available commands
- **catalog** - Browse product catalog
- **history** - View chat history
- **status** - Check current status
- **clear** - Clear chat history
- **agent** - Request human assistance

## 📁 Project Structure

```
├── src/
│   ├── config/          # Configuration files
│   ├── controllers/     # Route controllers
│   ├── middleware/      # Express middleware
│   ├── models/          # MongoDB models
│   ├── routes/          # API routes
│   ├── utils/           # Utility functions
│   ├── simple-server.js # Main server file
│   └── server-new.js    # Alternative server implementation
├── public/              # Static frontend files
│   ├── index.html       # Customer chat interface
│   ├── agent.html       # Agent dashboard
│   ├── analytics.html   # Analytics dashboard
│   ├── login.html       # Customer login
│   ├── agent-login.html # Agent login
│   └── uploads/         # File uploads directory
├── data/
│   └── orders.json      # Sample order data
├── logs/                # Application logs
└── test/                # Test files
```

## 🔧 API Endpoints

### Chat & Messaging
- `POST /api/chat` - Process customer messages and detect intents
- `POST /api/tickets/:id/user-message` - Add user message to ticket
- `POST /api/tickets/:id/agent-message` - Add agent message to ticket

### Ticket Management
- `GET /api/tickets?status=open` - Get open tickets for agents
- `GET /api/tickets/:id` - Get full ticket conversation
- `PUT /api/tickets/:id/close` - Close a ticket
- `GET /api/tickets/waiting` - Get waiting tickets count

### Order Tracking
- `GET /api/orders/:orderNumber` - Get order details by number

### Analytics
- `GET /api/analytics/summary` - Get analytics summary
- `GET /api/analytics/tickets` - Get ticket analytics

## 🎨 Customization

### Adding New Intents
Edit the `KNOWLEDGE_BASE` array in `src/simple-server.js`:

```javascript
{
  tag: 'new_intent',
  patterns: ['pattern1', 'pattern2'],
  responses: ['Response 1', 'Response 2']
}
```

### Modifying Commands
Update the `handleBasicCommands()` function in `public/index.html` to add new instant commands.

### Styling
- **Colors:** Edit CSS custom properties in each HTML file
- **Layout:** Modify responsive breakpoints and grid systems
- **Animations:** Adjust transition timings and effects

## 🔒 Security Features

- **Helmet.js** for security headers
- **Rate limiting** to prevent abuse
- **Input sanitization** and validation
- **JWT authentication** for agents
- **CORS configuration** for cross-origin requests
- **Environment variable** protection

## 📊 Monitoring & Logging

- **Winston logger** for structured logging
- **Error tracking** with detailed stack traces
- **Performance monitoring** with response times
- **Connection monitoring** for WebSocket health

## 🚀 Deployment

### Environment Setup
```bash
# Production environment variables
NODE_ENV=production
PORT=3000
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/chatbot_prod
JWT_SECRET=your_production_jwt_secret
ORIGIN=https://yourdomain.com
```

### PM2 Deployment
```bash
npm install -g pm2
pm2 start src/simple-server.js --name "chatbot"
pm2 startup
pm2 save
```

### Docker Deployment
```dockerfile
FROM node:16-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run with coverage
npm run test:coverage
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- **Socket.IO** for real-time communication
- **Web Speech API** for voice input features
- **MongoDB** for flexible data storage
- **Express.js** for robust API development

## 📞 Support

For support, email puneeth@example.com or create an issue in the repository.

---

**Built with ❤️ for better customer service experiences**
- `POST /api/chat` detects intent and replies. If the user asks for an agent, a ticket is created and subsequent messages are appended to that ticket.
- `POST /api/tickets/:ticketId/user-message` appends user messages after escalation.
- `POST /api/tickets/:ticketId/agent-message` appends agent messages from the agent UI.
- `GET /api/tickets?status=open` loads open tickets for the agent.
- `GET /api/tickets/:ticketId` fetches full conversation history.

## 🎨 UI Features

### Customer Interface
- **Modern glassmorphic design** with purple gradient theme
- **Real-time chat** with typing indicators
- **Voice input** with language selection
- **Responsive design** for all devices
- **Command shortcuts** for quick actions
- **Order tracking integration**

### Agent Dashboard
- **Professional ticket management** interface
- **Real-time notifications** with audio alerts
- **Live chat** with customers
- **Ticket filtering and search**
- **Status tracking** and queue management
- **Analytics integration**

## 🔧 Development

### Available Scripts
```bash
npm start          # Start production server
npm run dev        # Start development server (with nodemon)
npm test          # Run tests
npm run test:watch # Run tests in watch mode
npm run lint      # Lint code with ESLint
npm run format    # Format code with Prettier
```

### Environment Variables
```env
# Server Configuration
PORT=3000
NODE_ENV=development

# Database
MONGO_URI=mongodb://localhost:27017/chatbot_db

# Authentication
JWT_SECRET=your_super_secret_jwt_key_here

# CORS
ORIGIN=http://localhost:3000

# Optional: External APIs
OPENAI_API_KEY=your_openai_key_for_advanced_features
```

## 🐛 Troubleshooting

### Common Issues

**Server won't start:**
- Check if port 3000 is available
- Ensure MongoDB is running
- Verify environment variables are set

**Audio notifications not working:**
- Check browser permissions for audio
- Ensure notification.mp3 file exists in public/
- Audio fallbacks will show visual notifications

**WebSocket connection fails:**
- Check firewall settings
- Verify server is running on correct port
- Check browser console for connection errors

**Order tracking not working:**
- Verify orders.json file exists in data/
- Check order number format (ORD-YYYY-NNN)
- Ensure server can read the data file

## 📈 Performance

### Optimization Features
- **Connection pooling** for MongoDB
- **Gzip compression** for responses
- **Static file caching** headers
- **Rate limiting** to prevent abuse
- **Lazy loading** for large datasets

### Monitoring
- **Real-time connection count**
- **Response time tracking**
- **Error rate monitoring**
- **Memory usage alerts**

## 🔄 Recent Updates

### Version 2.0.0
- ✅ **Real-time WebSocket communication** (replaced polling)
- ✅ **Advanced command handling** (instant client-side responses)
- ✅ **Enhanced voice input features**
- ✅ **Professional UI redesign** with modern styling
- ✅ **Audio notifications** with multiple fallbacks
- ✅ **Improved error handling** and user feedback
- ✅ **Analytics dashboard** for insights
- ✅ **Security enhancements** with JWT and rate limiting
- ✅ **Comprehensive order tracking** system
- ✅ **Mobile-responsive design** for all devices

## 📚 Learning Resources

### Recommended Tutorials
- **Node.js Fundamentals:** Traversy Media — Express.js Crash Course
- **MongoDB/Mongoose:** MongoDB University courses
- **Real-time Apps:** Socket.IO documentation and tutorials
- **Voice Integration:** Web Speech API MDN docs
- **Modern CSS:** CSS Grid and Flexbox guides

### Advanced Topics
- **RAG/LLM Integration:** OpenAI API documentation
- **Microservices:** Breaking down monolithic apps
- **Containerization:** Docker for Node.js apps
- **CI/CD:** GitHub Actions for automated deployment

---

**🎉 Your AI Service Chatbot is ready to provide exceptional customer service!**

# AI-Service-Chatbot
