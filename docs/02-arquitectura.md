# 2. Arquitectura

## Vista de componentes

```
                                    ┌──────────────────────┐
                                    │   Frontend (React)   │
                                    │   nginx :80          │
                                    │   socket.io-client   │
                                    └──────────┬───────────┘
                                               │ HTTP + WebSocket
                                               ▼
                                    ┌──────────────────────┐
                                    │   API Gateway        │
                                    │   :5000              │
                                    │   - JWT verify       │
                                    │   - header inject    │
                                    │   - /socket.io proxy │
                                    └────┬───────┬─────┬───┘
                                         │       │     │
                          /api/auth/*    │       │     │  /api/projects, /api/tasks
                                         ▼       ▼     ▼
                                    ┌────────┐ ┌────────┐ ┌────────┐
                                    │ auth   │ │projects│ │ tasks  │
                                    │ :4001  │ │ :4002  │ │ :4003  │
                                    │ SQLite │ │ SQLite │ │ SQLite │
                                    └────────┘ └───┬────┘ └───┬────┘
                                                   │          │
                                                   │ publish  │ publish
                                                   ▼          ▼
                                            ┌──────────────────────┐
                                            │   Redis :6379        │
                                            │   Pub/Sub + Cache    │
                                            │   - project.events   │
                                            │   - task.events      │
                                            │   - cache:projects   │
                                            └──────────┬───────────┘
                                                       │ subscribe
                                                       ▼
                                            ┌──────────────────────┐
                                            │ notifications        │
                                            │ :4004                │
                                            │ socket.io            │
                                            │ user:{id} rooms      │
                                            └──────────────────────┘
```

## Flujo de una request típica

Ejemplo: el usuario crea un proyecto desde el frontend.

1. **Frontend** envía `POST http://gateway:5000/api/projects` con `Authorization: Bearer <jwt>`.
2. **Gateway** (`services/gateway/src/index.js`) recibe la request:
   - Middleware `verifyJwtFromHeader` decodifica y verifica el JWT con el secreto compartido.
   - Si es válido, `injectUserHeaders` agrega `X-User-Id` al request antes de proxyarlo.
3. **Gateway** redirige via `http-proxy-middleware` a `http://projects:4002/projects` (con `pathRewrite: '/projects' + path`).
4. **projects-service** (`services/projects/src/routes/projects.js`) recibe la request, lee `X-User-Id`, crea el registro en su SQLite, y publica un evento en Redis:
   ```
   PUBLISH project.events {"type":"project.created","userId":1,"data":{...}}
   ```
5. **projects-service** invalida la caché `cache:projects:user:1` (DEL en Redis).
6. **notifications-service** (`services/notifications/src/socket.js`) recibe el evento por su subscriber de Redis.
7. **notifications-service** busca todos los sockets conectados a la room `user:1` y emite:
   ```js
   io.to(`user:1`).emit('project.event', payload);
   ```
8. **Frontend** (`frontend/src/context/NotificationsContext.jsx`) recibe el evento por socket.io-client, lo agrega al store y muestra un toast.

Tiempo total: ~50-100ms en local con baja carga.

## Decisiones arquitectónicas

### ADR-1: API Gateway como única entrada

**Contexto:** El frontend no debe conocer los puertos internos de cada servicio.

**Decisión:** Crear `services/gateway` que recibe en `:5000`, valida JWT, inyecta headers y redirige a `auth:4001`, `projects:4002`, `tasks:4003` o `notifications:4004`.

**Consecuencias:**
- ✅ El frontend tiene un solo CORS / base URL.
- ✅ JWT se valida en un solo lugar (no en cada servicio).
- ✅ Las requests internas no necesitan re-autenticarse (vía `X-User-Id`).
- ❌ Punto único de falla (mitigable con réplicas + load balancer).

**Alternativas consideradas:**
- *Sin gateway, frontend habla directo a cada servicio.* Descartado por seguridad (CORS, JWT en 4 lugares) y por la rúbrica del proyecto.
- *Service mesh (Istio, Linkerd).* Excesivo para 4 servicios.

### ADR-2: SQLite por servicio en lugar de PostgreSQL compartido

**Contexto:** Una base de datos compartida es un acoplamiento fuerte entre servicios.

**Decisión:** Cada servicio tiene su propio archivo SQLite (`data/*.sqlite`) montado como volumen Docker.

**Consecuencias:**
- ✅ Desacoplamiento total, cada servicio puede evolucionar su schema.
- ✅ Cero configuración de DB (no se necesita un servicio `db` en compose).
- ❌ No hay JOINs entre servicios (no los necesitamos para esta entrega).
- ❌ SQLite serializa escrituras → cuello de botella bajo carga concurrente. Documentado en `06-pruebas-carga.md`.

**Alternativas consideradas:**
- *PostgreSQL compartido.* Más realista pero agrega un servicio y configuración. Descartado para mantener simple el `docker-compose`.
- *Una sola DB para todos los servicios.* Descartado por violar el principio de bounded contexts.

### ADR-3: Redis Pub/Sub para eventos de dominio

**Contexto:** `projects` y `tasks` cambian; los clientes conectados necesitan enterarse en tiempo real.

**Decisión:** Cada servicio publica en un canal Redis cuando hay un cambio. `notifications` se suscribe y distribuye vía WebSocket.

**Consecuencias:**
- ✅ Desacoplamiento total: `projects` no sabe que existen los WebSockets.
- ✅ Patrón estándar de la industria (Event-Driven Architecture).
- ✅ Funciona horizontalmente: añadir más instancias de `notifications` solo requiere otro subscriber.
- ❌ Si Redis cae, los eventos se pierden. Aceptable para esta entrega (no hay garantía de entrega).

**Alternativas consideradas:**
- *HTTP directo de `projects` a `notifications`.* Acoplamiento fuerte.
- *Kafka.* Excesivo para 2 tipos de eventos.
- *RabbitMQ.* Igual que Kafka, demasiado para este caso.

### ADR-4: JWT stateless con secreto compartido

**Contexto:** Los 4 microservicios necesitan saber quién es el usuario, pero ninguno debe ser el "dueño" de la sesión.

**Decisión:** El `auth-service` firma un JWT al hacer login. Todos los demás servicios verifican la firma con el mismo `JWT_SECRET` (env var).

**Consecuencias:**
- ✅ Cualquier servicio puede verificar la identidad sin llamar a `auth`.
- ✅ El `auth-service` no tiene tabla de sesiones (todo está en el token).
- ❌ Rotar el secreto invalida todos los tokens activos (aceptable).
- ❌ No hay revocación inmediata (se puede agregar denylist si se necesita).

### ADR-5: WebSockets solo en `notifications`

**Contexto:** El cliente quiere actualización en tiempo real, pero solo el `notifications-service` mantiene conexiones persistentes.

**Decisión:** El frontend abre UN WebSocket al gateway, que lo redirige via `ws: true` en `http-proxy-middleware` al `notifications-service`.

**Consecuencias:**
- ✅ Los otros servicios siguen siendo HTTP puro (más simples, escalan mejor).
- ✅ El gateway hace de proxy transparente para WS.
- ❌ El gateway debe mantener las conexiones WS abiertas (soporta miles con Node).

## Patrones aplicados

| Patrón | Dónde |
|--------|-------|
| API Gateway | `services/gateway` |
| Database per Service | 3 archivos SQLite separados |
| Event-Driven Architecture | Redis Pub/Sub + socket.io |
| Cache-Aside | `projects` con Redis + invalidación en writes |
| Publish-Subscribe | `notifications` se suscribe a `project.events` y `task.events` |
| Backend for Frontend (BFF) parcial | El gateway solo enruta, no agrega lógica de negocio |
| Health Check | `/health` en cada servicio + Docker healthcheck |

## Seguridad

- **Helmet** en cada servicio (CSP, X-Frame-Options, etc.).
- **Rate limiting** por IP con `express-rate-limit` (20/15min en auth, 200/15min en projects/tasks, configurable).
- **JWT firmado** con `HS256` y secreto de 32+ bytes.
- **CORS** abierto en el gateway para `http://localhost` durante desarrollo.
- **HTTP body limit** de 100kb para mitigar abuse.
- **Helmet** desactivado en `/socket.io` para permitir WebSockets (configurado en el proxy).

## Observabilidad

- **Logs** con `morgan` (formato `dev` en local, `combined` en producción).
- **`/health`** en cada servicio: uptime, timestamp, status.
- **`/stats`** en `notifications`: conexiones activas (protegido con internal token).
- **Healthchecks Docker** con `curl --fail /health` cada 15s.
- **Sin métricas distribuidas** (Prometheus, OpenTelemetry) — fuera del alcance.

## Performance esperada

| Operación | Latencia esperada (local) |
|-----------|---------------------------|
| `GET /health` (gateway) | <5ms |
| `GET /api/projects` (cache HIT) | <10ms |
| `GET /api/projects` (cache MISS) | 20-50ms |
| `POST /api/projects` | 50-100ms |
| `POST /api/auth/login` (bcrypt) | 200-300ms |
| WebSocket roundtrip (event → client) | <50ms |

Bajo carga sostenida (50 RPS, 100 VUs), p95 = 170ms. Detalles en `06-pruebas-carga.md`.
