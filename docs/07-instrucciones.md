# 7. Instrucciones de uso y guía para el video

Esta es la guía paso a paso para correr el proyecto. Está pensada como **guion del video** de la entrega: cada sección es un segmento de 1-3 minutos.

## Pre-requisitos

Para correr el proyecto necesitás:

| Herramienta | Versión | Cómo verificar |
|-------------|---------|----------------|
| Node.js | 20 LTS+ | `node --version` |
| npm | 10+ | `npm --version` |
| Redis | 7+ | `redis-server --version` |
| Docker (opcional) | 24+ | `docker --version` |
| k6 (solo para load tests) | 0.50+ | `k6 version` |
| Git | 2.40+ | `git --version` |

**No necesitás** PostgreSQL, MySQL ni ningún servicio cloud.

## Opción A: Con Docker (recomendado)

### 1. Clonar el repo

```bash
git clone https://github.com/MOSI2elferoz/proyecto-2.git
cd proyecto-2
```

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Editar `.env` y completar al menos:
```env
JWT_SECRET=un-secreto-muy-largo-de-al-menos-32-bytes-cambiame-ya
INTERNAL_TOKEN_SECRET=otro-secreto-interno-cambiame
```

### 3. Levantar todos los servicios

```bash
docker compose up -d
```

Esperar ~30 segundos a que todos los healthchecks pasen:

```bash
docker compose ps
```

Todos deben estar en estado `Up (healthy)`.

### 4. Verificar que funciona

```bash
# Health del gateway
curl http://localhost:5000/health

# Health del frontend
curl -I http://localhost/
```

### 5. Abrir en el navegador

- **Frontend:** http://localhost/
- **API Gateway:** http://localhost:5000/health

### 6. Crear cuenta y usar

1. Click en "Registrarse"
2. Llenar nombre, email, contraseña
3. Iniciar sesión
4. Crear un proyecto
5. Crear tareas en el proyecto
6. **Abrir otra pestaña del mismo usuario** y ver cómo las actualizaciones aparecen en tiempo real (toast en la esquina superior derecha)

### 7. Bajar todos los servicios

```bash
docker compose down           # mantiene datos
docker compose down -v        # borra datos también
```

---

## Opción B: Sin Docker (modo desarrollo)

Si no podés usar Docker, podés correr cada servicio por separado.

### 1. Levantar Redis

**Windows (portable):**
```bash
# Descargar redis para Windows
# https://github.com/microsoftarchive/redis/releases
# Extraer y correr:
redis-server.exe
```

**macOS:**
```bash
brew install redis
brew services start redis
```

**Linux:**
```bash
sudo apt install redis
sudo systemctl start redis
```

### 2. Clonar e instalar dependencias

```bash
git clone https://github.com/MOSI2elferoz/proyecto-2.git
cd proyecto-2

# Instalar todo (5 servicios + frontend + load-tests)
for dir in services/auth services/projects services/tasks services/notifications services/gateway frontend load-tests; do
  (cd "$dir" && npm install)
done
```

### 3. Configurar variables de entorno

```bash
for svc in auth projects tasks notifications gateway; do
  cp "services/$svc/.env.example" "services/$svc/.env"
done
```

Editar `services/auth/.env` y poner:
```env
JWT_SECRET=local-dev-secret
```

(El resto de los `.env` ya vienen con `JWT_SECRET=local-dev-secret` por default.)

### 4. Levantar los 5 servicios

Abrir 5 terminales y en cada una:

```bash
# Terminal 1
cd services/auth && node src/index.js
# → [auth-service] listening on :4001

# Terminal 2
cd services/projects && node src/index.js
# → [projects-service] listening on :4002

# Terminal 3
cd services/tasks && node src/index.js
# → [tasks-service] listening on :4003

# Terminal 4
cd services/notifications && node src/index.js
# → [notifications-service] listening on :4004

# Terminal 5
cd services/gateway && node src/index.js
# → [api-gateway] listening on :5000
```

### 5. Levantar el frontend

```bash
cd frontend
npm run dev
# → Local: http://localhost:5173/
```

Vite hace proxy automático de `/api/*` y `/socket.io/*` al gateway en `:5000`.

### 6. Probar

```bash
# Registrar
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Test","email":"test@test.com","password":"test1234"}'

# Login (guardar el token)
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"test1234"}'

# Listar proyectos (reemplazar TOKEN)
curl -H "Authorization: Bearer TOKEN" http://localhost:5000/api/projects
```

---

## Pruebas de carga

### Instalar k6

**Windows:** Descargar de https://github.com/grafana/k6/releases y poner `k6.exe` en el PATH.

**macOS:** `brew install k6`

**Linux:** Ver [instrucciones oficiales](https://k6.io/docs/getting-started/installation/).

### Correr los 3 tests

```bash
# Test 1: validar rate limiter de auth
cd load-tests
k6 run burst-login.js

# Test 2: CRUD de proyectos (necesita reiniciar auth para limpiar rate limit)
# Esperar 15 minutos o reiniciar el servicio
k6 run crud-projects.js

# Test 3: carga mixta sostenida
k6 run sustained.js
```

Para guardar resultados a JSON:
```bash
k6 run --out json=results/sustained.json sustained.js
```

---

## Guion sugerido para el video (15-20 min)

### Segmento 1: Introducción (1-2 min)

- Mostrar el repo en GitHub
- Explicar el objetivo: monolito → microservicios
- Diagrama de componentes (de `02-arquitectura.md`)

### Segmento 2: Estructura del proyecto (2 min)

```
proyecto-2/
├── services/        # 5 microservicios
├── frontend/        # React 19
├── load-tests/      # k6
├── docs/            # 7 archivos .md
└── docker-compose.yml
```

- Abrir VSCode en la raíz
- Mostrar el `docker-compose.yml` y contar los 7 servicios

### Segmento 3: Levantar con Docker (3 min)

```bash
docker compose up -d
docker compose ps
```

- Mostrar cómo todos los servicios quedan `Up (healthy)` después de ~30s
- Explicar el orden de arranque (Redis → backends → gateway → frontend)

### Segmento 4: Demo del frontend (3 min)

- Abrir http://localhost/ en el navegador
- Registrarse con un email
- Crear un proyecto
- Crear 2-3 tareas con distintos status (To Do / In Progress / Done)
- **Abrir una segunda pestaña del mismo usuario**
- En la primera pestaña, eliminar un proyecto
- Mostrar cómo en la segunda pestaña aparece el toast "project deleted" sin recargar

### Segmento 5: Inspeccionar Redis Pub/Sub (2 min)

```bash
docker exec -it syncflow-redis redis-cli SUBSCRIBE project.events task.events
```

- En el frontend, crear un proyecto
- Mostrar cómo el subscriber recibe el evento en tiempo real

### Segmento 6: Mostrar el gateway (1 min)

```bash
curl -H "Authorization: Bearer TOKEN" http://localhost:5000/api/projects
```

- Mostrar el header `X-Cache: HIT` en la segunda llamada (Redis cache)
- Mostrar el header `X-Cache: MISS` en la primera

### Segmento 7: WebSocket (1 min)

- Abrir DevTools → Network → WS
- Filtrar por `socket.io`
- Mostrar los frames CONNECTED y los eventos `project.event`

### Segmento 8: Load tests (3 min)

```bash
cd load-tests
k6 run burst-login.js
# Mostrar el 99% de failures → rate limit funcionando

k6 run sustained.js
# Mostrar 100% checks pass, p95 170ms
```

### Segmento 9: Documentación (1 min)

- Mostrar los 7 archivos en `docs/`
- Destacar `02-arquitectura.md` (decisiones) y `06-pruebas-carga.md` (resultados)

### Segmento 10: Conclusiones (1 min)

- Cumplimiento de objetivos
- Trabajo futuro: migrar SQLite a PostgreSQL, agregar observabilidad (Prometheus), CI/CD

---

## Verificación de salud (cheat sheet)

Si algo no anda, corré estos checks:

```bash
# 1. ¿Redis está vivo?
docker exec syncflow-redis redis-cli ping
# → PONG

# 2. ¿Auth responde?
curl http://localhost:5000/api/auth/health
# o si está expuesto: curl http://localhost:4001/health

# 3. ¿El gateway puede hablar con auth?
docker logs syncflow-gateway | tail -20

# 4. ¿El frontend está sirviendo?
curl -I http://localhost/

# 5. ¿Los volúmenes están ahí?
docker volume ls | grep proyecto

# 6. ¿Los eventos están fluyendo?
docker exec syncflow-redis redis-cli SUBSCRIBE project.events
# (en otra terminal, crear un proyecto desde el frontend)
```

## Variables de entorno (referencia)

| Variable | Default | Descripción |
|----------|---------|-------------|
| `JWT_SECRET` | `dev-secret-change-me` | Secreto para firmar JWT |
| `INTERNAL_TOKEN_SECRET` | `dev-internal` | Token para endpoints internos |
| `ALLOWED_ORIGINS` | `*` | CORS origins permitidos |
| `PORT` (cada servicio) | según servicio | Puerto de escucha |
| `DB_STORAGE` | `./data/<svc>.sqlite` | Path al archivo SQLite |
| `REDIS_URL` | `redis://localhost:6379` | URL de Redis |
| `CACHE_TTL_SECONDS` | `5` | TTL del cache de proyectos |
| `RATE_LIMIT_MAX` | `200` (projects/tasks) / `20` (auth) | Max requests por ventana |

## Comandos útiles

```bash
# Ver logs en tiempo real
docker compose logs -f

# Reiniciar un servicio (ej. projects)
docker compose restart projects

# Entrar a un container
docker exec -it syncflow-auth sh

# Escalar el gateway (stateless)
docker compose up -d --scale gateway=3

# Limpiar todo (¡borra datos!)
docker compose down -v

# Backup de una DB
docker run --rm -v proyecto_2_auth-data:/data -v $(pwd):/backup alpine tar czf /backup/auth-backup.tar.gz /data
```

## Troubleshooting

### "ECONNREFUSED 127.0.0.1:6379" al levantar un servicio

Redis no está corriendo. En Windows, descargar y correr el binario portable. En Mac/Linux, `brew services start redis` o `systemctl start redis`.

### 401 en todos los requests del gateway

El `JWT_SECRET` en `.env` de auth y gateway deben ser **exactamente iguales**. Verificá con:
```bash
docker exec syncflow-auth env | grep JWT
docker exec syncflow-gateway env | grep JWT
```

### WebSocket no conecta

1. Verificá que el token se está pasando: `socket.io-client` debe recibirlo en `auth: { token }`.
2. En DevTools → Network → WS, el primer frame debe ser `0{"sid":"..."}`.
3. En el log del `notifications-service`, debe haber `socket connected for user <id>`.

### "k6: command not found"

Descargá el binario desde https://github.com/grafana/k6/releases o usá `brew install k6` / `choco install k6`.

---

## Próximos pasos (mejoras posibles)

- **Migrar SQLite a PostgreSQL** con `pg` + `sequelize-pg`. Pool de 20 conexiones por servicio.
- **Agregar observabilidad**: Prometheus + Grafana para métricas, Jaeger para tracing distribuido.
- **CI/CD**: GitHub Actions para build + test de cada servicio en cada PR.
- **Service mesh** (Istio o Linkerd) si la cantidad de servicios crece.
- **Event sourcing**: reemplazar el CRUD directo por append-only log + projections.
- **gRPC** entre servicios en lugar de HTTP para menor latencia y tipado fuerte.
