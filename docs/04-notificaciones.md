# 4. Notificaciones en tiempo real

## Objetivo

Cuando un usuario crea, actualiza o elimina un proyecto o tarea, **todos los clientes conectados de ese mismo usuario** deben recibir la actualización en tiempo real (latencia <100ms en local), sin necesidad de recargar la página o hacer polling.

## Arquitectura

```
┌─────────────────┐  POST /api/projects  ┌──────────────┐
│  Cliente A      │ ────────────────────▶│   Gateway    │
│ (browser)       │ ◀────────────────────│   :5000      │
└────────┬────────┘     { project }      └──────┬───────┘
         │                                     │
         │ WS: io.to(`user:1`)                 │ proxy
         │     .emit('project.event', ...)     ▼
         │                              ┌──────────────┐
         │                              │  projects    │
         │                              │   :4002      │
         │                              └──────┬───────┘
         │                                     │
         │                                     │ publish
         │                                     │ "project.events"
         │                                     ▼
         │                              ┌──────────────┐
         │                              │   Redis      │
         │                              │   :6379      │
         │                              │   Pub/Sub    │
         │                              └──────┬───────┘
         │                                     │ subscribe
         │                                     ▼
         │                              ┌──────────────┐
         │  on('project.event', ...)    │ notifications│
         │ ◀────────────────────────────│   :4004      │
         │     push to all user:1 rooms │  socket.io   │
         │                              └──────────────┘
         │
┌────────┴────────┐
│  Cliente B      │  (otra pestaña del mismo usuario)
│ (browser)       │ ◀── también recibe el evento
└─────────────────┘
```

## Flujo detallado paso a paso

### 1. Cliente abre la app

`frontend/src/context/NotificationsContext.jsx`:

```js
useEffect(() => {
  if (!token) return;
  const socket = io('/', {
    path: '/socket.io',
    auth: { token }
  });
  socket.on('connect', () => console.log('WS connected'));
  socket.on('project.event', (payload) => {
    setEvents(prev => [payload, ...prev].slice(0, 30));
    showToast(payload);
  });
  socket.on('task.event', (payload) => { /* mismo patrón */ });
  return () => socket.disconnect();
}, [token]);
```

### 2. Handshake del WebSocket

El `socket.io-client` envía:
```
GET /socket.io/?EIO=4&transport=websocket&token=<jwt>
```

El `http-proxy-middleware` del gateway, con `ws: true`, redirige esta conexión al `notifications-service` en `:4004`.

En el `notifications-service`, el middleware de socket.io (`auth.js`) corre:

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

Si el token es válido, la conexión se acepta y el socket se une a la room `user:<id>`.

### 3. Usuario crea un proyecto

Frontend → `POST /api/projects` con `Authorization: Bearer <jwt>` y `{ title, description }`.

### 4. Gateway valida y redirige

`services/gateway/src/index.js`:
- `verifyJwtFromHeader` decodifica el JWT.
- `injectUserHeaders` agrega `X-User-Id: 1` al request.
- Proxy a `http://projects:4002/projects` con `pathRewrite: '/projects' + path`.

### 5. projects-service persiste y publica

`services/projects/src/routes/projects.js` (POST /projects):

```js
const project = await Project.create({ title, description, userId, status: 'active' });

// 1. Invalidar caché
await redis.del(`cache:projects:user:${userId}`);

// 2. Publicar evento
await publishEvent('project.events', {
  type: 'project.created',
  userId,
  data: project.toJSON(),
  timestamp: new Date().toISOString()
});

res.status(201).json(project);
```

`services/projects/src/redis.js`:

```js
async function publishEvent(channel, payload) {
  const redis = getRedis();
  await redis.publish(channel, JSON.stringify(payload));
}
```

### 6. notifications-service recibe

`services/notifications/src/socket.js`:

```js
const subscriber = getRedis().duplicate();
await subscriber.subscribe('project.events', 'task.events');

subscriber.on('message', (channel, message) => {
  const payload = JSON.parse(message);
  const eventName = channel === 'project.events' ? 'project.event' : 'task.event';
  io.to(`user:${payload.userId}`).emit(eventName, payload);
});
```

### 7. Clientes reciben

Cada socket en la room `user:1` recibe:
```js
socket.on('project.event', (payload) => {
  // payload = { type: 'project.created', userId: 1, data: {...}, timestamp: '...' }
  console.log('New event:', payload);
});
```

El frontend agrega el evento al store y muestra un toast.

## Canales y eventos

| Canal | Productor | Consumidor | Evento al cliente |
|-------|-----------|-----------|-------------------|
| `project.events` | projects-service | notifications-service | `project.event` |
| `task.events` | tasks-service | notifications-service | `task.event` |

### Tipos de evento

```
project.created
project.updated
project.deleted
task.created
task.updated
task.deleted
```

## Pruebas manuales

### Verificar Pub/Sub en Redis

```bash
# Suscribirse a los eventos
docker exec -it proyecto_2-redis-1 redis-cli SUBSCRIBE project.events task.events

# En otra terminal, crear un proyecto
curl -X POST http://localhost:5000/api/projects \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"test","description":"foo"}'
```

El subscriber debería mostrar:
```
1) "message"
2) "project.events"
3) "{\"type\":\"project.created\",\"userId\":1,\"data\":{...},\"timestamp\":\"...\"}"
```

### Verificar WebSocket

Abrir DevTools → Network → WS en el navegador. Filtrar por `socket.io`. Ver los frames:
- `0{"sid":"...","upgrades":[],"pingInterval":25000,"pingTimeout":60000}` (connect)
- `40{"sid":"..."}` (CONNECTED)
- `40/socket.io/?EIO=4&transport=websocket&token=...` (request)
- `42["project.event",{...}]` (event)

### Health del notifications-service

```bash
curl http://localhost:4004/health
# → {"status":"ok","service":"notifications-service","uptime":12.5,"timestamp":"..."}

curl -H "X-Internal-Token: local-internal-secret" http://localhost:4004/stats
# → {"totalConnections":2,"users":{"1":2}}
```

## Configuración en Docker

El `docker-compose.yml` no requiere configuración especial para notificaciones. El servicio se conecta a Redis con `REDIS_URL=redis://redis:6379` y expone 4004 al gateway (no al cliente directamente).

## Trade-offs y posibles mejoras

### Lo que hicimos

- **Pub/Sub simple** con 2 canales (uno por dominio).
- **WebSocket autenticado en handshake** (más seguro que en query string).
- **Rooms por userId** para fan-out natural.
- **Reconexión automática** de socket.io-client en el frontend.

### Lo que NO hicimos (fuera de alcance)

- **Persistencia de eventos** — Si un cliente se desconecta, pierde los eventos que ocurrieron mientras estaba offline. Solución real: Redis Streams o un log persistente + read-by-offset al reconectar.
- **Filtros de eventos** — Un cliente recibe TODOS sus eventos. Solución: enviar el evento al room correcto y dejar que el cliente decida qué renderizar.
- **Notificaciones push del navegador** — Para cerrar el navegador del usuario, se necesitaría Service Workers + Push API. No aplica en esta entrega.
- **Backpressure** — Si un cliente está lento, los eventos se acumulan en el buffer del socket. Socket.io cierra la conexión si se acumulan muchos. Solución real: server-sent events con paginación.

## Diagrama de secuencia

```
Frontend   Gateway   projects   Redis Pub/Sub   notifications   Other clients
   │          │          │            │                │                │
   │─WS:open─▶│          │            │                │                │
   │          │          │            │                │◀─handshake────│
   │          │          │            │                │ join user:1    │
   │          │          │            │                │                │
   │─POST────▶│─verify──▶│            │                │                │
   │          │─proxy───▶│            │                │                │
   │          │          │─write DB──▶│                │                │
   │          │          │─invalidate▶│                │                │
   │          │          │─publish───▶│                │                │
   │          │          │            │─message───────▶│                │
   │          │          │            │                │─emit───────▶│
   │          │          │            │                │                │
   │◀─201────│◀─────────│            │                │                │
   │          │          │            │                │                │
   │                                          (ws message)              │
   │◀───────────────────────────────────────────────── project.event ───│
   │                                                                   │
```
