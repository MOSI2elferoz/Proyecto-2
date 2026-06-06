# 5. Docker

## docker-compose.yml

El `docker-compose.yml` orquesta los 7 servicios. La red interna se llama `syncflow-net` y los volúmenes nombrados persisten las DBs SQLite.

```yaml
version: "3.9"

services:
  redis:
    image: redis:7-alpine
    container_name: syncflow-redis
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5
    volumes:
      - redis-data:/data
    networks:
      - syncflow-net

  auth:
    build: ./services/auth
    container_name: syncflow-auth
    restart: unless-stopped
    environment:
      PORT: 4001
      DB_STORAGE: /data/auth.sqlite
      JWT_SECRET: ${JWT_SECRET}
      RATE_LIMIT_MAX: 200
    volumes:
      - auth-data:/data
    depends_on:
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:4001/health"]
      interval: 15s
      timeout: 3s
      retries: 5
      start_period: 10s
    networks:
      - syncflow-net

  projects:
    # (similar a auth pero con REDIS_URL=redis://redis:6379 y CACHE_TTL_SECONDS=5)
    ...

  tasks:
    # (similar a projects)
    ...

  notifications:
    # (sin DB, solo REDIS_URL y JWT_SECRET)
    ...

  gateway:
    build: ./services/gateway
    container_name: syncflow-gateway
    restart: unless-stopped
    ports:
      - "5000:5000"
    environment:
      PORT: 5000
      JWT_SECRET: ${JWT_SECRET}
      AUTH_SERVICE_URL: http://auth:4001
      PROJECTS_SERVICE_URL: http://projects:4002
      TASKS_SERVICE_URL: http://tasks:4003
      NOTIFICATIONS_SERVICE_URL: http://notifications:4004
    depends_on:
      auth:
        condition: service_healthy
      projects:
        condition: service_healthy
      tasks:
        condition: service_healthy
      notifications:
        condition: service_healthy
    networks:
      - syncflow-net

  frontend:
    build: ./frontend
    container_name: syncflow-frontend
    restart: unless-stopped
    ports:
      - "80:80"
    depends_on:
      - gateway
    networks:
      - syncflow-net

volumes:
  redis-data:
  auth-data:
  projects-data:
  tasks-data:

networks:
  syncflow-net:
    driver: bridge
```

## Puertos expuestos al host

| Servicio | Puerto host | Puerto container | Notas |
|----------|-------------|------------------|-------|
| frontend | 80 | 80 | nginx |
| gateway | 5000 | 5000 | **única entrada API** |
| redis | (no expuesto) | 6379 | interno |
| auth | (no expuesto) | 4001 | via gateway |
| projects | (no expuesto) | 4002 | via gateway |
| tasks | (no expuesto) | 4003 | via gateway |
| notifications | (no expuesto) | 4004 | via gateway |

## Healthchecks

Cada servicio backend expone `/health` y Docker lo consulta cada 15s. Redis usa `redis-cli ping`. Los servicios con DB (auth, projects, tasks) usan `wget --spider` (la imagen base `node:20-alpine` no trae `curl` por defecto, pero sí `wget`).

```yaml
healthcheck:
  test: ["CMD", "wget", "-q", "--spider", "http://localhost:4001/health"]
  interval: 15s      # cada cuánto se ejecuta
  timeout: 3s        # timeout por intento
  retries: 5         # cuántos fallos antes de marcar unhealthy
  start_period: 10s  # margen inicial para que el servicio arranque
```

### Secuencia de arranque

```
redis (healthy)
  └─> auth, projects, tasks, notifications (inician en paralelo)
        └─> gateway (espera a que los 4 estén healthy)
              └─> frontend (no espera a nadie, solo a gateway por depends_on)
```

`start_period: 10s` es importante porque Sequelize tarda en hacer `sync({alter:true})` la primera vez. En la práctica, los servicios tardan ~5s en arrancar. Si `start_period` es muy corto (<5s), Docker puede marcar el servicio como unhealthy antes de que tenga chance de responder.

### Probar healthcheck manualmente

```bash
docker inspect --format='{{.State.Health.Status}}' syncflow-auth
docker inspect --format='{{json .State.Health}}' syncflow-auth
```

## Dockerfile (servicios backend)

Patrón común para los 5 servicios:

```dockerfile
FROM node:20-alpine
WORKDIR /app

# Instalar solo deps de producción
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copiar código
COPY . .

# Usuario no-root por seguridad
RUN addgroup -g 1001 -S nodejs && \
    adduser -S -u 1001 -G nodejs nodejs
USER nodejs

EXPOSE 4001
CMD ["node", "src/index.js"]
```

Cada servicio tiene su propio `Dockerfile` con el `EXPOSE` correspondiente.

### .dockerignore

```gitignore
node_modules
npm-debug.log
.git
.gitignore
.env
.env.*
data
*.sqlite
*.log
coverage
.nyc_output
dist
```

## Dockerfile (frontend)

Multi-stage: build con Node, servir con nginx.

```dockerfile
# Etapa 1: build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Etapa 2: serve
FROM nginx:1.27-alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### nginx.conf

```nginx
server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;

  gzip on;
  gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

  # API: proxy al gateway
  location /api/ {
    proxy_pass http://gateway:5000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  # WebSocket: proxy al gateway (que lo redirige a notifications)
  location /socket.io/ {
    proxy_pass http://gateway:5000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  # SPA fallback
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

## Volúmenes

Los volúmenes nombrados persisten entre `docker compose down` y `docker compose up`:

```bash
docker volume ls | grep proyecto
# auth-data
# projects-data
# tasks-data
# redis-data

docker volume inspect proyecto_2_auth-data
```

Para **borrar todo** (incluyendo datos):

```bash
docker compose down -v
```

## Troubleshooting

### "Connection refused" al gateway

```bash
docker compose ps                  # ver estado de los servicios
docker compose logs gateway        # ver logs del gateway
docker compose logs notifications  # WS solo funciona si notifications está arriba
```

### Healthcheck stuck en "starting"

Probablemente el servicio está tardando más de `start_period` en arrancar. Soluciones:

1. Subir `start_period: 20s` en el `docker-compose.yml`.
2. Verificar logs: `docker compose logs auth | head -50`.

### "ECONNREFUSED redis:6379"

Redis no está healthy cuando el servicio intenta conectar. Verificar:

```bash
docker compose ps redis
docker exec -it syncflow-redis redis-cli ping
```

### 401 en todo

El `JWT_SECRET` en `.env` no es el mismo entre servicios, o no se está pasando al gateway. Verificar:

```bash
docker exec syncflow-gateway env | grep JWT
docker exec syncflow-auth env | grep JWT
```

### WebSocket no conecta desde el navegador

1. Verificar que nginx está pasando el header `Upgrade` (en `nginx.conf`).
2. Verificar que el gateway tiene `ws: true` en el proxy de `/socket.io`.
3. En DevTools → Network → WS, ver el frame `0{"sid":"..."}` (debe aparecer).
4. Verificar el token en el handshake:

```js
const socket = io({ auth: { token } });
socket.on('connect_error', (err) => console.error('WS error:', err.message));
```

## Comandos útiles

```bash
# Levantar todo
docker compose up -d

# Ver logs en tiempo real
docker compose logs -f

# Ver logs de un servicio específico
docker compose logs -f gateway

# Reiniciar un servicio
docker compose restart projects

# Escalar un servicio (stateless, ej. gateway)
docker compose up -d --scale gateway=3

# Entrar a un container
docker exec -it syncflow-auth sh

# Limpiar todo
docker compose down -v --remove-orphans

# Ver uso de recursos
docker stats
```

## Sin Docker (modo desarrollo)

Si no tenés Docker, podés correr los servicios directamente con `node`. Esto es lo que usamos para el desarrollo local:

1. Levantar Redis (puerto 6379) — binario portable o `redis-server` instalado.
2. En cada servicio:
   ```bash
   cd services/auth
   cp .env.example .env
   npm install
   node src/index.js
   ```
3. Para el frontend:
   ```bash
   cd frontend
   npm install
   npm run dev  # usa Vite dev server con proxy a :5000
   ```

Los `.env` apuntan a `localhost:6379` y los servicios escuchan en sus puertos locales.
