const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const sequelize = require('./db/database');
const Project = require('./models/Project');
const { getRedis } = require('./redis');
const projectRoutes = require('./routes/projects');

const app = express();
app.use(helmet());
app.use(express.json({ limit: '100kb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 200,
  standardHeaders: true,
  legacyHeaders: false
}));

app.use('/projects', projectRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'projects-service',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

const PORT = process.env.PORT || 4002;

if (require.main === module) {
  Promise.all([sequelize.authenticate().then(() => sequelize.sync({ alter: true }))])
    .then(() => {
      console.log('[projects-service] DB synced');
      getRedis();
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`[projects-service] listening on :${PORT}`);
      });
    })
    .catch(err => console.error('[projects-service] startup error:', err));
}

module.exports = app;
