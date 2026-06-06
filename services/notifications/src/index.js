const http = require('http');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
require('dotenv').config();

const { attachSocketServer } = require('./socket');
const { authHttpMiddleware } = require('./auth');
const { publisher } = require('./redis');

const PORT = process.env.PORT || 4004;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',').map(s => s.trim());

const app = express();
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(morgan('dev'));

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'notifications-service',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

app.get('/stats', authHttpMiddleware, (req, res) => {
  res.json({
    service: 'notifications-service',
    redisStatus: publisher.status,
    uptime: process.uptime(),
    channels: ['project.events', 'task.events']
  });
});

app.post('/test-event', authHttpMiddleware, async (req, res) => {
  const { type = 'test.event', channel = 'project.events' } = req.body;
  const event = {
    type,
    userId: req.user.id,
    payload: req.body.payload || {},
    at: new Date().toISOString()
  };
  await publisher.publish(channel, JSON.stringify(event));
  res.json({ published: true, event });
});

const server = http.createServer(app);
const { io, connectedUsers } = attachSocketServer(server, allowedOrigins);

app.get('/connections', (req, res) => {
  res.json({
    count: connectedUsers.size,
    users: Array.from(connectedUsers.values())
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[notifications-service] listening on :${PORT}`);
  console.log(`[notifications-service] CORS allowed: ${allowedOrigins.join(', ')}`);
});
