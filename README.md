# AI Service Chatbot (Node/Express/Mongo)

AI-powered customer service chatbot for a retail company with smooth human handoff. Built with Node.js, Express, and MongoDB.

## Features
- Rule-based intent detection for common queries (order status, returns, greeting)
- Escalation to a human agent on explicit request ("agent", "human", etc.)
- Ticketing model with message transcripts stored in MongoDB
- Customer chat UI (`public/index.html`)
- Agent dashboard (`public/agent.html`) to view open tickets and reply

## Tech Stack
- Node.js + Express
- MongoDB + Mongoose
- Vanilla HTML/CSS/JS frontend

## Quick Start

1. Install Node.js (v18+ recommended) and MongoDB (local) or create a MongoDB Atlas cluster.

2. Install dependencies:
```bash
npm install
```

3. Configure environment variables:
- Copy `.env.example` to `.env`
- Update values if needed
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/retail_chatbot
ORIGIN=http://localhost:5000
```

4. Start MongoDB:
- Local: ensure the `mongod` service is running
- Atlas: put your connection string into `MONGO_URI`

5. Run the server:
```bash
npm run dev
# or
npm start
```

6. Open the app:
- Customer chat: http://localhost:5000/
- Agent dashboard: http://localhost:5000/agent

## How It Works
- `POST /api/chat` detects intent and replies. If the user asks for an agent, a ticket is created and subsequent messages are appended to that ticket.
- `POST /api/tickets/:ticketId/user-message` appends user messages after escalation.
- `POST /api/tickets/:ticketId/agent-message` appends agent messages from the agent UI.
- `GET /api/tickets?status=open` loads open tickets for the agent.
- `GET /api/tickets/:ticketId` fetches full conversation history.

## Customize Intents
Edit `server.js` and modify the `KNOWLEDGE_BASE` array. You can add new `tag`, `patterns`, and `responses`.

## Production Notes
- Add authentication for the agent dashboard.
- Replace polling with WebSockets (Socket.IO) for real-time updates.
- Add proper logging/monitoring and rate limiting.
- Connect to your CRM/order APIs for real order lookup.

## Learning Resources (YouTube)
- Node/Express fundamentals: Traversy Media — Express.js Crash Course
- MongoDB/Mongoose: MongoDB — Mongoose Crash Course / MongoDB University
- Building chat apps with Node: Fireship — Socket.io in 100 Seconds + full chat app tutorial
- Full-stack Node series: NetNinja — Node.js/Express playlist
- RAG/LLM bots (optional advanced): OpenAI Dev Day talks, Pinecone RAG tutorials

