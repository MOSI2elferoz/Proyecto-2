# 3. Microservicios

Los 5 microservicios siguen una estructura de directorios uniforme:

```
services/<nombre>/
├── package.json
├── Dockerfile
├── .env.example
├── .dockerignore
└── src/
    ├── index.js              # entry point (Express app)
    ├── db/database.js        # Sequelize + SQLite (excepto gateway, notifications)
    ├── models/*.js           # Modelos Sequelize (excepto gateway, notifications)
    ├── routes/*.js           # Definición de endpoints
    ├── redis.js              # Cliente ioredis (projects, tasks, notifications)
    ├── jwt.js                # sign/verify JWT (auth, gateway)
    ├── socket.js             # socket.io setup (notifications)
    └── middleware/*.js       # auth helpers
```

Cada servicio es **independiente**: tiene su propio `package.json`, su propio `Dockerfile` y su propio proceso. No comparten código entre sí (la única excepción conceptual es el secreto JWT, que está en variables de entorno).

---

## 1. auth-service (puerto 4001)

### Responsabilidad

- Registrar usuarios (bcrypt password hashing).
- Validar credenciales en login y emitir JWT.
- Verificar JWT cuando se llama a `/auth/me`.
- Exponer un endpoint para que el gateway valide tokens internamente.

### Endpoints

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| `POST` | `/auth/register` | No | `{ name, email, password }` → `{ id, name, email, token }` |
| `POST` | `/auth/login` | No | `{ email, password }` → `{ id, name, email, token }` |
| `GET`  | `/auth/me` | Sí (Bearer) | Devuelve el usuario del token |
| `GET`  | `/health` | No | Uptime + timestamp |

### Modelo `User`

```js
{
  id:        INTEGER (PK, auto),
  name:      STRING(80),
  email:     STRING(120, UNIQUE),
  password:  STRING(255),  // bcrypt hash, nunca se devuelve
  createdAt: DATE,
  updatedAt: DATE
}
```

### Seguridad

- **bcrypt** con 10 rounds (configurable vía `BCRYPT_ROUNDS`).
- **JWT** firmado con `JWT_SECRET`, expiración 8h.
- **Rate limit** estricto: 20 requests por IP cada 15 minutos en `/auth/*` (configurable con `RATE_LIMIT_MAX`).
- **Helmet** con defaults sensatos.

### Variables de entorno

```env
PORT=4001
DB_STORAGE=./data/auth.sqlite
JWT_SECRET=local-dev-secret
BCRYPT_ROUNDS=10
RATE_LIMIT_MAX=20
```

### Notas de implementación

- El login retorna tanto el usuario como el token en una sola respuesta, simplificando el frontend.
- El middleware `jwt.js` exporta `signUserToken`, `verifyUserToken` y `JWT_SECRET` para que cualquier servicio pueda reusarlo.
- En Docker, `DB_STORAGE` apunta a `/data/auth.sqlite` y se monta como volumen.

---

## 2. projects-service (puerto 4002)

### Responsabilidad

- CRUD de proyectos por usuario.
- Cache-Aside con Redis (TTL 5s por usuario).
- Publicar eventos en Redis Pub/Sub en cada escritura.

### Endpoints

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| `GET`    | `/projects` | Sí | Lista proyectos del usuario (usa caché) |
| `GET`    | `/projects/:id` | Sí | Devuelve un proyecto (no cacheado) |
| `POST`   | `/projects` | Sí | Crea proyecto. Body: `{ title, description, status? }` |
| `PUT`    | `/projects/:id` | Sí | Actualiza. Body: `{ title?, description?, status? }` |
| `DELETE` | `/projects/:id` | Sí | Elimina |
| `GET`    | `/health` | No | Uptime + timestamp |

### Modelo `Project`

```js
{
  id:          INTEGER (PK, auto),
  title:       STRING(200),
  description: TEXT,
  userId:      INTEGER,         // índice
  status:      ENUM('active','archived'),
  createdAt:   DATE,
  updatedAt:   DATE
}
```

### Cache-Aside con Redis

```
GET /projects
  └─> cacheKey = `cache:projects:user:${userId}`
      └─> if exists → return cached (X-Cache: HIT)
      └─> else query DB → setex cacheKey 5s → return (X-Cache: MISS)

POST/PUT/DELETE /projects[/:id]
  └─> write DB
  └─> del cacheKey
  └─> publishEvent('project.events', { type, userId, data })
```

### Variables de entorno

```env
PORT=4002
DB_STORAGE=./data/projects.sqlite
REDIS_URL=redis://redis:6379
INTERNAL_TOKEN_SECRET=internal-hmac-shared
CACHE_TTL_SECONDS=5
RATE_LIMIT_MAX=200
```

### Eventos publicados

Canal: `project.events`

```json
{
  "type": "project.created" | "project.updated" | "project.deleted",
  "userId": 1,
  "data": { /* proyecto completo o solo id */ },
  "timestamp": "2026-06-06T13:29:53.962Z"
}
```

### Notas de implementación

- El header `X-User-Id` lo inyecta el gateway después de verificar el JWT.
- Si el header no está presente, la request viene de un bypass y se rechaza con 401.
- Cache-Aside se eligió sobre Write-Through porque las lecturas >> escrituras y queremos invalidación explícita en cada write.

---

## 3. tasks-service (puerto 4003)

### Responsabilidad

- CRUD de tareas asociadas a proyectos.
- Validar que la tarea pertenezca a un proyecto del usuario (en este proyecto, se confía en el header `X-User-Id`).
- Publicar eventos en Redis Pub/Sub.

### Endpoints

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| `GET`    | `/tasks` | Sí | Lista. Query: `?projectId=X` filtra por proyecto |
| `GET`    | `/tasks/:id` | Sí | Devuelve una tarea |
| `POST`   | `/tasks` | Sí | Crea. Body: `{ title, projectId, status? }` |
| `PUT`    | `/tasks/:id` | Sí | Actualiza. Body: `{ title?, status? }` |
| `DELETE` | `/tasks/:id` | Sí | Elimina |
| `GET`    | `/health` | No | Uptime + timestamp |

### Modelo `Task`

```js
{
  id:        INTEGER (PK, auto),
  title:     STRING(200),
  status:    ENUM('To Do', 'In Progress', 'Done'),
  projectId: INTEGER,         // índice
  createdAt: DATE,
  updatedAt: DATE
}
```

### Variables de entorno

```env
PORT=4003
DB_STORAGE=./data/tasks.sqlite
REDIS_URL=redis://redis:6379
INTERNAL_TOKEN_SECRET=internal-hmac-shared
RATE_LIMIT_MAX=200
```

### Eventos publicados

Canal: `task.events`

```json
{
  "type": "task.created" | "task.updated" | "task.deleted",
  "userId": 1,
  "data": { /* tarea */ },
  "timestamp": "..."
}
```

### Notas de implementación

- No hay verificación cruzada con `projects` (en este proyecto se asume que el `projectId` es válido y pertenece al usuario del JWT).
- En un sistema real, se podría llamar a `projects` para verificar o usar un evento de integración. Para esta entrega, se omite.
- Cache no es necesario: las tareas se consultan en bloque por `projectId`, no son tan hot-path como el listado de proyectos.

---

## 4. notifications-service (puerto 4004)

### Responsabilidad

- Mantener conexiones WebSocket autenticadas.
- Suscribirse a `project.events` y `task.events` de Redis.
- Retransmitir eventos relevantes al cliente correcto vía socket.io rooms.

### Endpoints

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| `GET` | `/health` | No | Uptime + timestamp + status |
| `GET` | `/stats` | Internal | Conexiones activas por userId |
| `GET` | `/connections` | Internal | Detalle de conexiones |
| `POST` | `/test-event` | Internal | Publica un evento fake (debug) |
| `WS`  | `/socket.io/` | Bearer en handshake | Conexión WebSocket principal |

### Autenticación WebSocket

```js
io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  try {
    const payload = verifyUserToken(token);
    socket.data.userId = payload.id;
    socket.join(`user:${payload.id}`);
    next();
  } catch (err) {
    next(new Error('Unauthorized'));
  }
});
```

El cliente envía el JWT en el handshake de socket.io:

```js
const socket = io('http://localhost:5000', {
  auth: { token: localStorage.getItem('syncflow_auth').token }
});
```

### Variables de entorno

```env
PORT=4004
JWT_SECRET=local-dev-secret
INTERNAL_TOKEN_SECRET=internal-hmac-shared
REDIS_URL=redis://redis:6379
ALLOWED_ORIGINS=*
```

### Notas de implementación

- El servicio mantiene una **sola** conexión HTTP+WebSocket (mismo puerto).
- Se suscribe a Redis con `subscribe('project.events', 'task.events')`.
- Cuando llega un mensaje, parsea el JSON, ve el `userId` y emite a `io.to(`user:${userId}`)`.
- El `hello` event se emite al cliente al conectar, con el userId del JWT (debug/confirmación).

### `internal token` para endpoints protegidos

Los endpoints `/stats`, `/connections`, `/test-event` requieren `X-Internal-Token: <INTERNAL_TOKEN_SECRET>`. Esto simula un canal de administración que no está expuesto al frontend.

---

## 5. gateway-service (puerto 5000)

### Responsabilidad

- Punto único de entrada para el cliente.
- Validar JWT antes de redirigir.
- Inyectar `X-User-Id` y `X-User-Email` en cada request interna.
- Proxy transparente de WebSockets hacia `notifications`.

### Middleware (orden de ejecución)

```
1. morgan        → log cada request
2. helmet        → headers de seguridad
3. express.json  → parsear body
4. /api/auth/*   → proxy a :4001 (SIN verify, porque /register y /login son públicos)
5. /api/projects → verifyJwtFromHeader → injectUserHeaders → proxy a :4002
6. /api/tasks    → verifyJwtFromHeader → injectUserHeaders → proxy a :4003
7. /socket.io/   → proxy a :4004 (con ws:true, sin verify adicional, el handshake ya validó)
8. /health       → responde el gateway con su propio estado
```

### `verifyJwtFromHeader`

```js
function verifyJwtFromHeader(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'Missing Authorization header' });
  const [scheme, token] = auth.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Invalid Authorization scheme' });
  }
  try {
    const payload = verifyUserToken(token);
    req.headers['x-user-id'] = payload.id;
    req.headers['x-user-email'] = payload.email;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
```

### `injectUserHeaders`

```js
function injectUserHeaders(proxyReq, req) {
  if (req.headers['x-user-id']) {
    proxyReq.setHeader('X-User-Id', req.headers['x-user-id']);
  }
  if (req.headers['x-user-email']) {
    proxyReq.setHeader('X-User-Email', req.headers['x-user-email']);
  }
}
```

### Proxy builders

```js
buildAuthProxy()       → target :4001, pathRewrite '/api/auth' → '/auth'
buildProjectsProxy()   → target :4002, pathRewrite '/api/projects' → '/projects'
buildTasksProxy()      → target :4003, pathRewrite '/api/tasks' → '/tasks'
buildNotificationsProxy() → target :4004, pathRewrite '/api/notifications' → ''
buildSocketProxy()     → target :4004, ws:true, sin pathRewrite (deja /socket.io/)
```

### Bugfix: `pathRewrite` como función

Inicialmente usamos `pathRewrite: { '^/api/auth': '/auth' }` y daba 404. La razón: cuando Express monta `app.use('/api/auth', proxy)`, quita ese prefijo antes de pasar al proxy, así que `req.url` ya viene como `/login`, no como `/api/auth/login`. La regex nunca matcheaba. La solución fue usar una función:

```js
pathRewrite: (path) => `/auth${path}`
```

Esto agrega `/auth` a cualquier path que llegue, que ya está sin el prefijo `/api/auth`.

### Variables de entorno

```env
PORT=5000
JWT_SECRET=local-dev-secret
AUTH_SERVICE_URL=http://auth:4001
PROJECTS_SERVICE_URL=http://projects:4002
TASKS_SERVICE_URL=http://tasks:4003
NOTIFICATIONS_SERVICE_URL=http://notifications:4004
```

### Notas de implementación

- El gateway NO tiene base de datos.
- El gateway NO publica ni se suscribe a Redis.
- El gateway es **stateless**: cualquier número de instancias puede correr detrás de un load balancer.
- El proxy se configura con `changeOrigin: true` para que el `Host` header se reescriba al servicio destino.

---

## Resumen de puertos

| Servicio | Puerto interno | Puerto al cliente |
|----------|---------------|-------------------|
| auth | 4001 | (vía gateway 5000) |
| projects | 4002 | (vía gateway 5000) |
| tasks | 4003 | (vía gateway 5000) |
| notifications | 4004 | (vía gateway 5000) + WebSocket |
| gateway | 5000 | **5000** (único expuesto) |
| redis | 6379 | (interno) |
| frontend | 80 (nginx) | **80** |
