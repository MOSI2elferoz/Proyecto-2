# Entregable — Proyecto 2

> Microservicios con notificaciones en tiempo real
> Curso: Ingeniería de Software / Ingeniero Full-Stack
> Fecha: 2026-06-06
> Autor: MOSI2elferoz

## 1. Repositorio

- **GitHub:** https://github.com/MOSI2elferoz/Proyecto-2
- **Default branch:** `develop`
- **Tags semánticos:**
  - `v0.1.0` (3a2f232) — estructura inicial
  - `v0.5.0` (2dd0b3c) — backend completo + load tests pasando
  - `v1.0.0` (3d97438) — release final con documentación

## 2. Estructura

```
Proyecto 2/
├── services/
│   ├── auth/             puerto 4001  — registro/login + JWT
│   ├── projects/         puerto 4002  — CRUD + cache Redis + Pub/Sub
│   ├── tasks/            puerto 4003  — CRUD + Pub/Sub
│   ├── notifications/    puerto 4004  — socket.io + Redis subscriber
│   └── gateway/          puerto 5000  — proxy + JWT verify
├── frontend/             React 19 + Vite + socket.io-client + nginx
├── load-tests/           3 scripts k6
├── docs/                 7 documentos Markdown (reporte técnico)
├── docker-compose.yml    7 servicios (5 backend + redis + frontend)
├── README.md
└── ENTREGABLE.md         (este archivo)
```

## 3. Stack

| Capa | Tecnología |
|------|-----------|
| Frontend | React 19, Vite 6, socket.io-client 4, nginx 1.27 |
| Backend | Node 20, Express 5, Sequelize 6, http-proxy-middleware 3 |
| DB | SQLite por servicio (sin DB central, sin migraciones externas) |
| Cache / Pub/Sub | Redis 7 (cache HTTP en projects + broker de eventos) |
| Realtime | socket.io 4 (solo en notifications-service) |
| Auth | JWT (HS256) + bcrypt |
| Contenedores | Docker + docker-compose |
| Load testing | k6 v0.50.0 |

## 4. Servicios

| Servicio | Puerto | Responsabilidad |
|----------|--------|----------------|
| `auth` | 4001 | bcrypt hash, JWT firma/verifica, rate limit 20 req/15min |
| `projects` | 4002 | CRUD, cache Redis TTL 5s, publica en `project.events` |
| `tasks` | 4003 | CRUD, publica en `task.events` |
| `notifications` | 4004 | WebSocket rooms `user:{id}`, escucha `project.events` + `task.events` |
| `gateway` | 5000 | proxy reverso, JWT verify, inyecta `X-User-Id`/`X-User-Email` |
| `frontend` | 80 | nginx + Vite build, proxy /api y /socket.io a gateway |
| `redis` | 6379 | cache HTTP + broker Pub/Sub |

## 5. Endpoints (vía gateway :5000)

```
POST   /api/auth/register         → auth-service
POST   /api/auth/login            → auth-service
GET    /api/auth/me               → auth-service (requiere JWT)

POST   /api/projects              → projects-service (publish: project.created)
GET    /api/projects              → projects-service (cache HIT/MISS)
GET    /api/projects/:id          → projects-service
PUT    /api/projects/:id          → projects-service (publish: project.updated)
DELETE /api/projects/:id          → projects-service (publish: project.deleted)

POST   /api/tasks                 → tasks-service (publish: task.created)
GET    /api/tasks                 → tasks-service
GET    /api/tasks/:id             → tasks-service
PUT    /api/tasks/:id             → tasks-service (publish: task.updated)
DELETE /api/tasks/:id             → tasks-service (publish: task.deleted)

GET    /api/notifications/stats       → notifications-service (auth)
POST   /api/notifications/test-event  → notifications-service (auth)

WS     /socket.io/               → notifications-service (auth via handshake JWT)
GET    /health                   → todos los servicios
```

## 6. Pruebas de carga (k6)

| Script | Config | Resultado |
|--------|--------|-----------|
| `burst-login.js` | 100 RPS × 30s | 18 OK / 2869 total — rate limiter 20/15min funciona ✓ |
| `crud-projects.js` | 50 VUs × 30s | 100% checks pass (4006/4006), 0 errores, p95=1.16s |
| `sustained.js` | 50 RPS × 30s | 100% checks pass (4500/4500), 0 errores, p95=170ms, p90=151ms ✓ |

Detalle completo: `docs/06-pruebas-carga.md`

## 7. Cómo correr

### Opción A — Docker (recomendado)

```bash
git clone https://github.com/MOSI2elferoz/Proyecto-2.git
cd Proyecto-2
docker compose up -d
# Frontend: http://localhost/
# Gateway API: http://localhost:5000/
```

### Opción B — Sin Docker

Necesitás: Node 20+, Redis 7+ en localhost:6379

```bash
# En una terminal: redis-server
# En 5 terminales (o con un runner):
cd services/auth && npm install && npm start
cd services/projects && npm install && npm start
cd services/tasks && npm install && npm start
cd services/notifications && npm install && npm start
cd services/gateway && npm install && npm start
# Frontend (opcional, dev server):
cd frontend && npm install && npm run dev
```

### Opción C — Load tests

```bash
# Bajá k6 desde https://k6.io/docs/getting-started/installation
# O usá el que dejé en $env:TEMP\k6.exe
cd load-tests
k6 run burst-login.js
k6 run crud-projects.js
k6 run sustained.js
```

## 8. Documentación

Todos los docs en `docs/`:

1. `01-introduccion.md` — Contexto, objetivo, alcance, stack, glosario
2. `02-arquitectura.md` — Diagrama, 5 ADRs, patrones, seguridad, performance
3. `03-microservicios.md` — Detalle por servicio (endpoints, modelos, env vars)
4. `04-notificaciones.md` — Flujo Pub/Sub + WebSocket, sequence diagram, trade-offs
5. `05-docker.md` — Compose, healthchecks, Dockerfile patterns, troubleshooting
6. `06-pruebas-carga.md` — Scripts k6, resultados reales, hallazgos
7. `07-instrucciones.md` — Install A/B, cheat sheet, guion de video, troubleshooting

## 9. Decisiones de diseño clave

| Decisión | Por qué |
|----------|---------|
| SQLite per-service | Sin DB central, sin migraciones, simple, portable |
| Redis Pub/Sub | Un solo container sirve para cache + broker de eventos |
| socket.io solo en notifications | Separación clara: WebSocket ≠ HTTP CRUD |
| JWT en gateway | Microservicios no se preocupan por auth, solo leen headers |
| Rate limit 20/15min en auth | Anti-bruteforce, comprobado en `burst-login.js` |
| `RATE_LIMIT_MAX` configurable | Default 200, 1000000 para load tests |
| 6 branches feature retroactivas | Visibilidad de features sin reescribir historia |
| 3 tags semánticos | Evolución clara: estructura → funcional → release |

## 10. Bugs encontrados y resueltos durante desarrollo

1. **Express stripping mount path**: `pathRewrite: { '^/api/auth': '/auth' }` nunca matcheaba porque Express quita el mount path antes de pasar al proxy. Fix: usar `pathRewrite: (path) => '/auth' + path` como función.
2. **k6 setup no validaba token**: login podía fallar silenciosamente y k6 seguía con `token=undefined`. Fix: `check` + `throw` si el token es undefined.
3. **Rate limit bloqueaba k6**: `max: 200` en projects/tasks causaba 429s bajo 50 VUs. Fix: `RATE_LIMIT_MAX` configurable vía env.
4. **k6 a 200 RPS saturaba gateway**: `dial: connection refused` para /health. Reducido a 50 RPS.

## 11. Estado del proyecto

✅ Backend completo y funcional
✅ Frontend completo con notificaciones en tiempo real
✅ Docker compose con 7 servicios
✅ Load tests con k6 y resultados documentados
✅ 7 documentos Markdown de reporte técnico
✅ Repo en GitHub con branches y tags
✅ Probado end-to-end (registro → login → CRUD → cache HIT → evento Pub/Sub → WebSocket)
