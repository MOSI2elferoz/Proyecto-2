const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const sequelize = require('./db/database');
const User = require('./models/User');
const authRoutes = require('./routes/auth');

const app = express();
app.use(helmet());
app.use(express.json({ limit: '100kb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de autenticacion, intenta mas tarde' }
});

app.use('/auth', authLimiter, authRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'auth-service',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

const PORT = process.env.PORT || 4001;

if (require.main === module) {
  sequelize.authenticate()
    .then(() => sequelize.sync({ alter: true }))
    .then(() => {
      console.log('[auth-service] DB synced');
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`[auth-service] listening on :${PORT}`);
      });
    })
    .catch(err => console.error('[auth-service] DB error:', err));
}

module.exports = app;
