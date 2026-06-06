const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

function verifyJwtFromHeader(req, res, next) {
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

function injectUserHeaders(req, res, next) {
  if (req.user) {
    req.headers['x-user-id'] = String(req.user.id);
    req.headers['x-user-email'] = req.user.email;
    req.headers['x-user-name'] = req.user.name;
  }
  next();
}

module.exports = { verifyJwtFromHeader, injectUserHeaders, JWT_SECRET };
