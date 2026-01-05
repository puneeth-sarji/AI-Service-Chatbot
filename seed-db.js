require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/user.model');
const Customer = require('./src/models/customer.model');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ai_service_chatbot';

async function seed() {
    try {
        console.log('🌱 Connecting to MongoDB...');
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected');

        // 1. Seed Agent
        console.log('Creating sample Agent...');
        // Check if exists
        const existingAgent = await User.findOne({ email: 'agent@retail.com' });
        if (existingAgent) {
            console.log('ℹ️ Sample agent already exists');
        } else {
            const agent = new User({
                name: 'Agent Smith',
                email: 'agent@retail.com',
                password: 'password123',
                role: 'agent',
                isEmailVerified: true
            });
            await agent.save();
            console.log('✅ Created Agent: Agent Smith (agent@retail.com / password123)');
        }

        // 2. Seed Customer
        console.log('Creating sample Customer...');
        const existingCust = await Customer.findOne({ username: 'john@example.com' });
        if (existingCust) {
            console.log('ℹ️ Sample customer already exists');
        } else {
            await Customer.create({
                username: 'john@example.com',
                name: 'John Doe',
                email: 'john@example.com',
                lastLogin: new Date()
            });
            console.log('✅ Created Customer: John Doe (john@example.com)');
        }

        console.log('🎉 Database seeded successfully!');
        process.exit(0);

    } catch (err) {
        console.error('❌ Seeding failed:', err);
        process.exit(1);
    }
}

seed();
