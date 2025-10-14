const winston = require('winston');
const { combine, timestamp, printf, colorize, align, json } = winston.format;
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const config = require('../config/config');

// Create logs directory if it doesn't exist
const fs = require('fs');
if (!fs.existsSync(config.logs.directory)) {
  fs.mkdirSync(config.logs.directory, { recursive: true });
}

// Custom format for console output
const consoleFormat = printf(({ level, message, timestamp, stack }) => {
  const msg = stack || message;
  return `${timestamp} ${level}: ${msg}`;
});

// Create a format for file logging (JSON)
const fileFormat = combine(
  timestamp(),
  json(),
);

// Create a format for console logging (colored)
const consoleLogFormat = combine(
  colorize({ all: true }),
  timestamp({
    format: 'YYYY-MM-DD HH:mm:ss',
  }),
  align(),
  consoleFormat
);

// Create the logger
const logger = winston.createLogger({
  level: config.logs.level || 'info',
  format: fileFormat,
  defaultMeta: { service: 'chatbot-service' },
  transports: [
    // Write all logs with level `error` and below to `error.log`
    new DailyRotateFile({
      filename: path.join(config.logs.directory, 'error-%DATE%.log'),
      level: 'error',
      maxSize: '20m',
      maxFiles: '14d',
    }),
    // Write all logs with level `info` and below to `combined.log`
    new DailyRotateFile({
      filename: path.join(config.logs.directory, 'combined-%DATE%.log'),
      maxSize: '20m',
      maxFiles: '14d',
    }),
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(config.logs.directory, 'exceptions.log'),
    }),
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(config.logs.directory, 'rejections.log'),
    }),
  ],
});

// If we're not in production, log to the `console` with the format:
if (process.env.NODE_ENV !== 'production') {
  logger.add(
    new winston.transports.Console({
      format: consoleLogFormat,
      handleExceptions: true,
      handleRejections: true,
    })
  );
}

// Create a stream object with a 'write' function that will be used by `morgan`
logger.stream = {
  write: function (message) {
    logger.info(message.trim());
  },
};

// Custom logger methods
logger.requestLogger = (req, res, next) => {
  logger.info(`[${req.method}] ${req.originalUrl}`, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
    body: req.body,
    query: req.query,
    params: req.params,
  });
  next();
};

logger.errorLogger = (err, req, res, next) => {
  logger.error(err.stack || err.message, {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    body: req.body,
  });
  next(err);
};

module.exports = logger;
