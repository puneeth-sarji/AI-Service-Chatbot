const dotenv = require('dotenv');
const path = require('path');

// Load environment variables from .env file
dotenv.config({ path: path.join(__dirname, '../../.env') });

const config = {
  env: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 5000,
  origin: process.env.ORIGIN || 'http://localhost:3000',
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  
  // Database
  mongoose: {
    url: process.env.MONGO_URI + (process.env.NODE_ENV === 'test' ? '-test' : ''),
    options: {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    },
  },

  // JWT
  jwt: {
    secret: process.env.JWT_SECRET || 'your_jwt_secret_key',
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
    cookieExpires: parseInt(process.env.JWT_COOKIE_EXPIRES || '30', 10),
  },

  // Session
  session: {
    secret: process.env.SESSION_SECRET || 'your_session_secret',
    maxAge: parseInt(process.env.SESSION_MAX_AGE || '2592000000', 10), // 30 days in ms
    resave: false,
    saveUninitialized: false,
  },

  // Rate limiting
  rateLimit: {
    windowMs: eval(process.env.RATE_LIMIT_WINDOW_MS || '15 * 60 * 1000'), // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX || '100', 10), // limit each IP to 100 requests per windowMs
  },

  // Email
  email: {
    smtp: {
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT || 587,
      auth: {
        user: process.env.SMTP_USERNAME,
        pass: process.env.SMTP_PASSWORD,
      },
    },
    from: process.env.EMAIL_FROM || 'Chatbot Support <noreply@example.com>',
  },

  // File uploads
  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_UPLOAD || '5', 10) * 1024 * 1024, // 5MB
    directory: process.env.FILE_UPLOAD_PATH || path.join(__dirname, '../../public/uploads'),
  },

  // Logging
  logs: {
    level: process.env.LOG_LEVEL || 'info',
    directory: path.join(__dirname, '../../logs'),
  },

  // External services
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
  },

  // Feature flags
  features: {
    emailVerification: process.env.FEATURE_EMAIL_VERIFICATION === 'true',
    rateLimiting: process.env.FEATURE_RATE_LIMITING !== 'false',
    analytics: process.env.FEATURE_ANALYTICS !== 'false',
  },
};

// Ensure upload directory exists
const fs = require('fs');
if (!fs.existsSync(config.upload.directory)) {
  fs.mkdirSync(config.upload.directory, { recursive: true });
}

// Ensure logs directory exists
if (!fs.existsSync(config.logs.directory)) {
  fs.mkdirSync(config.logs.directory, { recursive: true });
}

module.exports = config;
