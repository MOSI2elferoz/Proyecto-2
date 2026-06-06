const { Server } = require('socket.io');
const { authSocketHandshake } = require('./auth');
const { subscriber } = require('./redis');

function attachSocketServer(httpServer, allowedOrigins) {
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true
    },
    path: '/socket.io'
  });

  io.use(authSocketHandshake);

  const connectedUsers = new Map();

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const room = `user:${user.id}`;
    socket.join(room);
    connectedUsers.set(socket.id, {
      userId: user.id,
      name: user.name,
      email: user.email,
      connectedAt: new Date()
    });

    console.log(`[notif] socket connected: ${user.email} (room=${room}, total=${connectedUsers.size})`);

    socket.emit('hello', {
      message: 'Conectado a notifications-service',
      userId: user.id,
      serverTime: new Date().toISOString()
    });

    socket.on('ping:test', () => {
      socket.emit('pong:test', { at: new Date().toISOString() });
    });

    socket.on('disconnect', (reason) => {
      connectedUsers.delete(socket.id);
      console.log(`[notif] socket disconnected: ${user.email} (reason=${reason}, total=${connectedUsers.size})`);
    });
  });

  subscriber.subscribe('project.events', 'task.events', (err) => {
    if (err) {
      console.error('[notif] redis subscribe error:', err.message);
      return;
    }
    console.log('[notif] subscribed to channels: project.events, task.events');
  });

  subscriber.on('message', (channel, rawMessage) => {
    let event;
    try {
      event = JSON.parse(rawMessage);
    } catch (err) {
      console.error('[notif] invalid event payload:', rawMessage);
      return;
    }

    const eventType = event.type || 'unknown';
    console.log(`[notif] event on ${channel}: ${eventType}`);

    if (channel === 'project.events') {
      if (event.userId) {
        io.to(`user:${event.userId}`).emit('project.event', event);
      }
      io.emit('project.broadcast', event);
    } else if (channel === 'task.events') {
      if (event.assignedToId) {
        io.to(`user:${event.assignedToId}`).emit('task.event', event);
      }
      io.emit('task.broadcast', event);
    }
  });

  return { io, connectedUsers };
}

module.exports = { attachSocketServer };
