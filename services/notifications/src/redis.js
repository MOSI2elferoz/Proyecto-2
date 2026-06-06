const Redis = require('ioredis');

const url = process.env.REDIS_URL || 'redis://localhost:6379';

const subscriber = new Redis(url, {
  maxRetriesPerRequest: null
});
const publisher = new Redis(url, {
  maxRetriesPerRequest: null
});

subscriber.on('error', (err) => console.error('[notif] redis sub error:', err.message));
publisher.on('error', (err) => console.error('[notif] redis pub error:', err.message));
subscriber.on('connect', () => console.log('[notif] redis subscriber connected'));
publisher.on('connect', () => console.log('[notif] redis publisher connected'));

module.exports = { subscriber, publisher };
