const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
require('dotenv').config();

const { verifyJwtFromHeader, injectUserHeaders } = require('./jwt');
const {
  buildAuthProxy,
  buildProjectsProxy,
  buildTasksProxy,
  buildNotificationsProxy
} = require('./proxy');

const PORT = process.env.PORT || 5000;
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const PROJECTS_SERVICE_URL = process.env.PROJECTS_SERVICE_URL || 'http://localhost:4002';
const TASKS_SERVICE_URL = process.env.TASKS_SERVICE_URL || 'http://localhost:4003';
const NOTIFICATIONS_SERVICE_URL = process.env.NOTIFICATIONS_SERVICE_URL || 'http://localhost:4004';

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',').map(s => s.trim());

const app = express();
app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(morgan('dev'));

app.get('/', (req, res) => {
  res.json({
    service: 'api-gateway',
    routes: {
      'POST /api/auth/register': AUTH_SERVICE_URL,
      'POST /api/auth/login': AUTH_SERVICE_URL,
      'GET  /api/projects': PROJECTS_SERVICE_URL,
      'POST /api/projects': PROJECTS_SERVICE_URL,
      'GET  /api/tasks': TASKS_SERVICE_URL,
      'POST /api/tasks': TASKS_SERVICE_URL,
      'WS   /socket.io': NOTIFICATIONS_SERVICE_URL
    }
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'api-gateway', uptime: process.uptime() });
});

app.use('/api/auth/register', buildAuthProxy(AUTH_SERVICE_URL));
app.use('/api/auth/login', buildAuthProxy(AUTH_SERVICE_URL));

app.use('/api/projects',
  verifyJwtFromHeader,
  injectUserHeaders,
  buildProjectsProxy(PROJECTS_SERVICE_URL)
);

app.use('/api/tasks',
  verifyJwtFromHeader,
  injectUserHeaders,
  buildTasksProxy(TASKS_SERVICE_URL)
);

app.use('/socket.io', buildNotificationsProxy(NOTIFICATIONS_SERVICE_URL));
app.use('/stats', buildNotificationsProxy(NOTIFICATIONS_SERVICE_URL));

app.use((err, req, res, next) => {
  console.error('[gateway] error:', err.message);
  res.status(500).json({ error: 'Error interno del gateway' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[api-gateway] listening on :${PORT}`);
  console.log(`[api-gateway] auth      -> ${AUTH_SERVICE_URL}`);
  console.log(`[api-gateway] projects  -> ${PROJECTS_SERVICE_URL}`);
  console.log(`[api-gateway] tasks     -> ${TASKS_SERVICE_URL}`);
  console.log(`[api-gateway] notif WS  -> ${NOTIFICATIONS_SERVICE_URL}`);
  console.log(`[api-gateway] CORS allowed: ${allowedOrigins.join(', ')}`);
});
