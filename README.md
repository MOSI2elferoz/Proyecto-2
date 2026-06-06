# SyncFlow - Proyecto 2 (Microservicios)

Aplicacion full-stack **SyncFlow** extendida a una arquitectura de microservicios con notificaciones en tiempo real, contenerizacion con Docker y orquestacion con Docker Compose.

## Stack

- **Backend:** 4 microservicios Node 20 + Express 5 + Sequelize
  - `auth-service` (puerto 4001) - registro, login, JWT
  - `projects-service` (puerto 4002) - CRUD de proyectos, publica eventos Redis
  - `tasks-service` (puerto 4003) - CRUD de tareas, publica eventos Redis
  - `notifications-service` (puerto 4004) - WebSockets + Redis Pub/Sub
  - `api-gateway` (puerto 5000) - entry point unico, JWT central, proxy
- **Frontend:** React 19 + Vite + socket.io-client (served by nginx)
- **Cache + Pub/Sub:** Redis 7
- **Tests de carga:** k6
- **Contenedores:** Docker multi-stage + docker compose

## Estructura

```
.
├── docker-compose.yml
├── .env.example
├── services/
│   ├── auth/           # port 4001
│   ├── projects/       # port 4002
│   ├── tasks/          # port 4003
│   ├── notifications/  # port 4004
│   └── gateway/        # port 5000
├── frontend/           # React + Vite + nginx
├── load-tests/         # k6 scripts
└── docs/               # documentacion Markdown
```

## Arranque rapido (Docker)

```bash
docker compose up -d
```

- Frontend: http://localhost
- Gateway: http://localhost:5000

## Arranque local (sin Docker)

Ver `docs/07-instrucciones.md`.
