const Redis = require('ioredis');

let client = null;

function getRedis() {
  if (client) return client;
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  client = new Redis(url, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false
  });
  client.on('error', (err) => console.error('[tasks-service] redis error:', err.message));
  client.on('connect', () => console.log('[tasks-service] redis connected'));
  return client;
}

async function publishEvent(channel, event) {
  try {
    const redis = getRedis();
    await redis.publish(channel, JSON.stringify(event));
  } catch (err) {
    console.error('[tasks-service] publish error:', err.message);
  }
}

module.exports = { getRedis, publishEvent };
