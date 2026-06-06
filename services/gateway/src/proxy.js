const { createProxyMiddleware } = require('http-proxy-middleware');

function buildAuthProxy(target) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path) => `/auth${path}`,
    onProxyReq: (proxyReq, req) => {
      console.log(`[gateway] -> auth: ${req.method} ${req.originalUrl}`);
    },
    onError: (err, req, res) => {
      console.error('[gateway] auth proxy error:', err.message);
      res.status(502).json({ error: 'auth-service no disponible' });
    }
  });
}

function buildProjectsProxy(target) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path) => `/projects${path}`,
    onProxyReq: (proxyReq, req) => {
      if (req.headers['x-user-id']) {
        proxyReq.setHeader('X-User-Id', req.headers['x-user-id']);
      }
      if (req.headers['x-user-email']) {
        proxyReq.setHeader('X-User-Email', req.headers['x-user-email']);
      }
      console.log(`[gateway] -> projects: ${req.method} ${req.originalUrl}`);
    },
    onError: (err, req, res) => {
      console.error('[gateway] projects proxy error:', err.message);
      res.status(502).json({ error: 'projects-service no disponible' });
    }
  });
}

function buildTasksProxy(target) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path) => `/tasks${path}`,
    onProxyReq: (proxyReq, req) => {
      if (req.headers['x-user-id']) {
        proxyReq.setHeader('X-User-Id', req.headers['x-user-id']);
      }
      console.log(`[gateway] -> tasks: ${req.method} ${req.originalUrl}`);
    },
    onError: (err, req, res) => {
      console.error('[gateway] tasks proxy error:', err.message);
      res.status(502).json({ error: 'tasks-service no disponible' });
    }
  });
}

function buildNotificationsProxy(target, pathFilters) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    ws: true,
    pathFilter: pathFilters || ['/socket.io', '/stats', '/test-event'],
    onProxyReq: (proxyReq, req) => {
      console.log(`[gateway] -> notifications: ${req.method} ${req.originalUrl}`);
    },
    onError: (err, req, res) => {
      console.error('[gateway] notifications proxy error:', err.message);
      res.status(502).json({ error: 'notifications-service no disponible' });
    }
  });
}

module.exports = {
  buildAuthProxy,
  buildProjectsProxy,
  buildTasksProxy,
  buildNotificationsProxy
};
