const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

function authSocketHandshake(socket, next) {
  const token = socket.handshake.auth?.token
    || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '')
    || socket.handshake.query?.token;

  if (!token) {
    return next(new Error('Token requerido'));
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    socket.data.user = { id: payload.id, email: payload.email, name: payload.name };
    next();
  } catch (err) {
    next(new Error('Token invalido o expirado'));
  }
}

function authHttpMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token requerido' });
  }
  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.id, email: payload.email, name: payload.name };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token invalido o expirado' });
  }
}

module.exports = { authSocketHandshake, authHttpMiddleware, JWT_SECRET };
