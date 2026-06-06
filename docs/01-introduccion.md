# 1. Introducción

## Contexto

Este proyecto es la **entrega final** de la materia *Ingeniería de Software — Ingeniero Full-Stack*. Evoluciona el monolito entregado en la Actividad 3 (Express + React + SQLite en un solo proceso) hacia una arquitectura de **microservicios** con **comunicación en tiempo real** y **empaquetado en contenedores**.

El objetivo es demostrar, de forma medible y reproducible, las decisiones técnicas que se toman al pasar de un monolito a varios servicios independientes: cómo se autentican, cómo se descubren, cómo se comunican, cómo se monitorean y cómo se prueban bajo carga.

## Objetivo

Construir un sistema distribuido que cumpla los siguientes requisitos:

1. **Descomponer** la aplicación monolítica en 4 servicios backend con responsabilidades únicas.
2. **Notificar en tiempo real** a los clientes cuando hay cambios en proyectos o tareas, usando WebSockets.
3. **Centralizar** el acceso desde el cliente a través de un API Gateway.
4. **Empaquetar** todos los servicios en contenedores Docker con `docker-compose`.
5. **Probar** el sistema bajo carga con k6 y reportar métricas reales.

## Alcance

### Incluido

- 5 microservicios Node.js: `auth`, `projects`, `tasks`, `notifications`, `gateway`
- 1 base de datos Redis (Pub/Sub + caché)
- 1 frontend React 19 + Vite + socket.io-client
- 1 `docker-compose.yml` con 7 servicios y healthchecks
- 3 scripts de pruebas de carga con k6
- Documentación completa en `docs/`

### No incluido

- Orquestación en la nube (Kubernetes, ECS, etc.)
- CI/CD pipelines
- Observabilidad avanzada (Prometheus, OpenTelemetry)
- Autenticación OAuth / SSO
- Base de datos distribuida (cada servicio usa su propio SQLite local)

## Stack técnico

| Capa | Tecnología | Versión |
|------|-----------|---------|
| Runtime | Node.js | 20 LTS |
| Framework HTTP | Express | 5.x |
| ORM | Sequelize | 6.x |
| Base de datos | SQLite | 3 (better-sqlite3 / sqlite3) |
| Pub/Sub + caché | Redis | 7-alpine |
| WebSockets | socket.io | 4.x |
| Proxy inverso | http-proxy-middleware | 3.x |
| Frontend | React | 19 |
| Build tool | Vite | 5.x |
| Load testing | k6 | 0.50+ |
| Contenedores | Docker | 24+ |
| Orquestación | docker-compose | v2 |

## Estructura del repositorio

```
proyecto-2/
├── docker-compose.yml         # 7 servicios con healthchecks
├── .env.example               # Variables de entorno compartidas
├── .gitignore
├── README.md
├── docs/                      # Este directorio (7 archivos .md)
├── services/
│   ├── auth/                  # :4001 - registro, login, JWT
│   ├── projects/              # :4002 - CRUD de proyectos + caché Redis
│   ├── tasks/                 # :4003 - CRUD de tareas
│   ├── notifications/         # :4004 - WebSocket + Redis subscriber
│   └── gateway/               # :5000 - API Gateway + JWT verify
├── frontend/                  # React + Vite + nginx
└── load-tests/                # k6 (burst, crud, sustained)
```

## Decisiones de diseño de alto nivel

1. **Base de datos por servicio** — Cada microservicio tiene su propio SQLite (`auth.db`, `projects.db`, `tasks.db`). Esto fuerza contratos claros entre servicios y refleja el principio *Database per Service* de la arquitectura de microservicios.

2. **Redis como broker de Pub/Sub** — Los servicios `projects` y `tasks` publican eventos en canales Redis cuando hay cambios. El servicio `notifications` se suscribe y los retransmite vía WebSocket a los clientes interesados.

3. **Gateway como único punto de entrada** — Los clientes (frontend) solo hablan con `:5000`. El gateway valida el JWT, inyecta headers de usuario (`X-User-Id`) y redirige a los microservicios correctos.

4. **JWT stateless** — La autenticación usa JSON Web Tokens firmados con un secreto compartido. No hay sesión en servidor; cualquier servicio puede verificar la firma.

5. **Cache-Aside con Redis** — `projects` cachea el listado en Redis con TTL de 5 segundos. Cualquier escritura invalida la caché automáticamente. El header `X-Cache: HIT|MISS` se expone para depuración.

6. **SQLite por simplicidad** — El proyecto no necesita PostgreSQL para la entrega. SQLite permite cero configuración y persistencia real. La carga sintética es la que pone a prueba la concurrencia (se documenta en `06-pruebas-carga.md`).

## Cómo leer esta documentación

| Documento | Para quién | Qué cubre |
|-----------|-----------|-----------|
| `02-arquitectura.md` | Revisores técnicos | Diagrama, flujo de request, decisiones |
| `03-microservicios.md` | Desarrolladores | API de cada servicio, modelos |
| `04-notificaciones.md` | Desarrolladores | Flujo Pub/Sub y WebSocket |
| `05-docker.md` | DevOps | docker-compose, healthchecks, troubleshooting |
| `06-pruebas-carga.md` | QA / Revisores | Scripts k6 y resultados reales |
| `07-instrucciones.md` | Cualquiera | Cómo correr todo paso a paso |

## Glosario

- **JWT** — JSON Web Token, estándar para tokens firmados
- **Pub/Sub** — Patrón de mensajería donde publicadores y suscriptores no se conocen
- **Cache-Aside** — Estrategia donde la app consulta la caché primero, y si falla, va a la DB
- **API Gateway** — Componente que recibe todas las requests y las enruta a los servicios internos
- **VUs** — *Virtual Users* en k6, simulación de clientes concurrentes
- **RPS** — *Requests per second*, métrica de caudal
- **TTL** — *Time to live*, tiempo de expiración de una clave en Redis
