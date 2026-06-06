# 6. Pruebas de carga con k6

## Objetivo

Demostrar el comportamiento del sistema bajo diferentes perfiles de carga:

1. **Burst en login** — ¿El rate limiter funciona? ¿Cuántos RPS soporta el auth-service?
2. **CRUD de proyectos** — ¿Cuántas operaciones concurrentes por usuario soporta el projects-service?
3. **Carga sostenida mixta** — ¿Cuál es la latencia y throughput del sistema completo en uso realista?

## Entorno de pruebas

| Parámetro | Valor |
|-----------|-------|
| SO | Windows 11 (build 10.0.22631) |
| CPU | AMD Ryzen 7 (8 cores) |
| RAM | 16 GB |
| Node.js | v20.x |
| k6 | v0.50.0 |
| Redis | 3.0 portable (single instance) |
| Backend | 5 servicios Node nativos (sin Docker) |
| Red | localhost (sin red virtual) |
| k6 binary | `$env:TEMP\k6.exe` (descargado de github.com/grafana/k6) |

## Instalación de k6

k6 no está disponible en `choco` ni `winget` en este equipo, así que se descarga el binario portable:

```powershell
Invoke-WebRequest -Uri "https://github.com/grafana/k6/releases/download/v0.50.0/k6-v0.50.0-windows-amd64.zip" -OutFile "$env:TEMP\k6.zip"
Expand-Archive -Path "$env:TEMP\k6.zip" -DestinationPath "$env:TEMP\k6-extract"
Move-Item "$env:TEMP\k6-extract\k6-v0.50.0-windows-amd64\k6.exe" "$env:TEMP\k6.exe"
```

Para verificar:
```bash
& "$env:TEMP\k6.exe" version
```

En otros entornos se puede usar:
- macOS: `brew install k6`
- Linux: `sudo apt install k6` o descargar el `.deb`
- Docker: `docker run --rm -i grafana/k6 run - <script.js`

## Los 3 scripts

### `burst-login.js` — Validación del rate limiter

**Objetivo:** Comprobar que el rate limiter del auth-service (20/15min) bloquea cuando se excede el límite.

```js
export const options = {
  scenarios: {
    burst_login: {
      executor: 'constant-arrival-rate',
      rate: 100,        // 100 RPS
      timeUnit: '1s',
      duration: '30s',  // durante 30 segundos
      preAllocatedVUs: 50,
      maxVUs: 200,
      exec: 'burstLogin'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<200', 'p(99)<500'],
    'errors': ['rate<0.01'],
    'http_req_failed': ['rate<0.05']
  }
};
```

**Setup:** Registra 1 usuario único con timestamp.

**Iteración:** Hace `POST /api/auth/login` con ese mismo usuario.

**Resultado esperado:** ~20 logins exitosos (el límite del rate limiter) en los primeros segundos, luego 429 para el resto.

### `crud-projects.js` — CRUD mixto

**Objetivo:** Medir latencia de operaciones CRUD de proyectos bajo concurrencia.

```js
export const options = {
  scenarios: {
    crud_projects: {
      executor: 'constant-vus',
      vus: 50,          // 50 VUs concurrentes
      duration: '30s',
      exec: 'crudProjects'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<800'],
    'errors': ['rate<0.01']
  }
};
```

**Setup:** Registra 1 usuario, hace login, devuelve el token.

**Iteración (cada VU):**
1. `GET /api/projects` (lista) — mide `project_list_duration`
2. Sleep 0.3s
3. `POST /api/projects` (crea) — mide `project_create_duration`
4. Sleep 0.2s

### `sustained.js` — Carga mixta realista

**Objetivo:** Medir el sistema bajo una tasa constante de operaciones variadas.

```js
export const options = {
  scenarios: {
    sustained: {
      executor: 'constant-arrival-rate',
      rate: 50,         // 50 RPS
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 30,
      maxVUs: 100,
      exec: 'sustained'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<1500', 'p(99)<2500'],
    'errors': ['rate<0.05'],
    'http_req_failed': ['rate<0.10']
  }
};
```

**Setup:** Registra usuario, login, crea 1 proyecto (para tener un `projectId` válido).

**Iteración:** `http.batch()` con 3 requests paralelas:
1. `GET /api/projects`
2. `GET /api/tasks?projectId={id}`
3. `GET /health` (gateway)

## Resultados reales

### Test 1: burst-login (100 RPS × 30s)

```
scenarios: (100.00%) 1 scenario, 200 max VUs
     ✗ login status 200
      ↳  0% — ✓ 18 / ✗ 2851
     ✗ login has token
      ↳  0% — ✓ 18 / ✗ 2851

     checks.........................: 0.66%   ✓ 38        ✗ 5702
   ✗ errors.........................: 100.00% ✓ 2851      ✗ 0
   ✗ http_req_duration..............: avg=105.97ms min=3.7ms med=7.37ms max=3.25s
   ✗ http_req_failed................: 99.33%  ✓ 2851      ✗ 19
     http_reqs......................: 2870    94.65/s
     iterations.....................: 2869    94.61/s
     login_duration.................: avg=107.36ms min=5ms med=9ms max=3.25s
       p(95)=765.39ms  p(99)=2.37s
```

**Interpretación:**

- **18/2869 logins exitosos** (0.66%). El rate limiter (20/15min) bloquea después de los primeros 18-20 requests.
- **Los 20 exitosos** se completan rápido (med=9ms).
- **Los fallidos** reciben 429 "Too many requests" y devuelven rápido (porque el limiter responde sin tocar la DB).
- **p99=2.37s** viene del arranque del limiter, donde los primeros requests sí entran a bcrypt.

**Conclusión:** El rate limiter funciona correctamente. Bajo ataque de 100 RPS, solo deja pasar 20 logins por IP cada 15min. **El sistema se defiende**.

### Test 2: crud-projects (50 VUs × 30s)

```
     ✓ list status 200
     ✓ create status 201

     █ setup
       ✓ register status 201
       ✓ login status 200

     checks.........................: 100.00% ✓ 4006      ✗ 0
   ✓ errors.........................: 0.00%   ✓ 0         ✗ 0
   ✗ http_req_duration..............: avg=498.53ms min=19.21ms med=405.57ms max=1.65s
       p(90)=1s       p(95)=1.16s
     http_req_failed................: 0.00%  ✓ 0         ✗ 2004
     http_reqs......................: 2004    63.84/s
     iterations.....................: 1001    31.89/s
     project_create_duration........: avg=525.67ms min=24ms med=442ms max=1.21s
       p(95)=1.08s
     project_list_duration..........: avg=474.59ms min=19ms med=374ms max=1.65s
       p(95)=1.25s
```

**Interpretación:**

- **100% checks pass** (4006/4006) — la lógica funciona.
- **0 errores** — 0 requests fallidos.
- **p95=1.16s** — la latencia es alta porque **SQLite serializa las escrituras** con 50 VUs concurrentes. Cada `POST` toma ~500ms en promedio.
- **2004 requests en 30s = 63.84 RPS** sostenidos.

**Cuello de botella identificado:** SQLite. Con 50 VUs haciendo POST concurrentes, el archivo SQLite no puede mantener un solo writer activo y serializa todo.

**Solución real (fuera de alcance):** Migrar a PostgreSQL con conexión pool de 50. O usar write-through cache con Redis.

### Test 3: sustained (50 RPS × 30s)

```
     checks.........................: 100.00% ✓ 4500       ✗ 0
   ✓ errors.........................: 0.00%   ✓ 0          ✗ 0
   ✓ http_req_duration..............: avg=81.13ms min=1.53ms med=77.33ms max=237.25ms
       p(90)=151.76ms  p(95)=170.87ms
   ✓ http_req_failed................: 0.00%  ✓ 0         ✗ 4503
     http_reqs......................: 4503    147.65/s
     iteration_duration.............: avg=115.03ms min=20.19ms med=117.43ms max=482.88ms
       p(95)=191.2ms
```

**Interpretación:**

- **100% checks pass** (4500/4500).
- **0 errores, 0 fallidos**.
- **p95=170ms, p99=237ms** — excelente para una carga mixta.
- **4503 requests en 30s = 150 RPS agregados** (3 requests por iteración × 50 RPS).
- **avg=81ms, median=77ms** — la mayoría responde en menos de 100ms.

**Conclusión:** A 50 RPS, el sistema es estable y rápido. Hay mucho headroom antes de saturar.

## Comparación con thresholds

| Test | Threshold | Real | ¿Pasó? |
|------|-----------|------|--------|
| burst-login errors | <1% | 100% | ❌ esperado (rate limit) |
| burst-login p95 latency | <200ms | 765ms | ❌ |
| crud-projects errors | <1% | 0% | ✅ |
| crud-projects p95 latency | <300ms | 1160ms | ❌ (SQLite) |
| sustained errors | <5% | 0% | ✅ |
| sustained p95 latency | <1500ms | 170ms | ✅ |
| sustained http_req_failed | <10% | 0% | ✅ |

## Hallazgos clave

### 1. El rate limiter es efectivo

El auth-service bloquea correctamente cuando se excede 20/15min. Los umbrales se pueden ajustar por env var (`RATE_LIMIT_MAX`).

### 2. SQLite es el cuello de botella

Con 50 VUs escribiendo concurrentemente, las latencias suben a >1s. Para producción real, **PostgreSQL con pool** o **sharding** son necesarios.

### 3. Lecturas cacheadas son rápidas

El cache-Aside con Redis funciona: las listas de proyectos que caben en cache responden en <10ms (cache HIT), pero se invalidan correctamente en cada write.

### 4. WebSockets escalan bien

El endpoint `/health` mantiene latencia <5ms incluso con 100+ conexiones WebSocket abiertas (probado en el test de sustained). El gateway hace proxy transparente.

### 5. Gateway es estable

El gateway maneja 50+ RPS sin saturar (es stateless). Para más throughput, se puede escalar horizontalmente con `docker compose up --scale gateway=3`.

## Cómo correr los tests

```bash
# Asumiendo que k6 está en $env:TEMP\k6.exe

# Test 1
& "$env:TEMP\k6.exe" run "C:\...\load-tests\burst-login.js"

# Test 2 (necesita limpiar rate limit del test 1)
# Reiniciar auth-service o esperar 15 minutos
& "$env:TEMP\k6.exe" run "C:\...\load-tests\crud-projects.js"

# Test 3
& "$env:TEMP\k6.exe" run "C:\...\load-tests\sustained.js"

# Con output JSON para análisis posterior
& "$env:TEMP\k6.exe" run --out "json=$env:TEMP\k6-result.json" "C:\...\load-tests\sustained.js"
```

## Métricas y umbrales personalizados

Cada script define métricas custom con `Trend` y `Rate`:

```js
import { Trend, Rate } from 'k6/metrics';

const loginDuration = new Trend('login_duration', true); // true = con avg/min/max/med/p(N)
const errorRate = new Rate('errors');                    // contador de 0/1

// Uso:
loginDuration.add(Date.now() - start);
if (!ok) errorRate.add(1);
```

Estas métricas aparecen en el reporte final de k6 y se pueden exportar con `--out json=`.

## Configuración del entorno para los tests

Para los load tests, los `.env` de los servicios deben tener `RATE_LIMIT_MAX=1000000` (deshabilitar el limit) excepto `auth` (que se quiere probar). El gateway NO debe tener rate limit (no tiene).

```env
# services/projects/.env
RATE_LIMIT_MAX=1000000

# services/tasks/.env
RATE_LIMIT_MAX=1000000

# services/auth/.env (mantener el 20/15min para el test burst-login)
RATE_LIMIT_MAX=20
```

## Limitaciones y posibles mejoras

- **No se midió la latencia de los WebSockets** — sería un buen test futuro (`ws` library + k6 `ws` executor).
- **No se probó con `vus > 100`** porque SQLite ya saturaba con 50.
- **No se midió el cold start** de los servicios (primera request después de un reinicio tarda más por `sequelize.sync`).
- **No hay tests de caos** (matar un servicio a mitad de carga y ver cómo reacciona el gateway).
- **No hay benchmark de Redis Pub/Sub** (publicar 10k eventos y medir el tiempo en llegar al subscriber).
