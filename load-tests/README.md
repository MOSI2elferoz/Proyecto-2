# Pruebas de Carga y Rendimiento (k6)

3 escenarios usando [k6](https://k6.io).

## Instalacion de k6

### Windows (Chocolatey)
```powershell
choco install k6
```

### Windows (winget)
```powershell
winget install k6 --source winget
```

### Docker
```bash
docker run --rm -i grafana/k6 run - <burst-login.js
```

## Escenarios

| Archivo | Carga | Duracion | Umbrales |
|---------|-------|----------|----------|
| `burst-login.js` | 100 RPS login | 30s | p95<200ms, p99<500ms, errores<1% |
| `crud-projects.js` | 50 VUs GET+POST projects | 30s | p95<300ms, p99<800ms, errores<1% |
| `sustained.js` | 200 RPS mixto (3 endpoints) | 60s | p95<400ms, p99<1000ms, errores<2% |

## Ejecucion

Con la aplicacion ya corriendo (Docker o local):

```powershell
k6 run load-tests/burst-login.js
k6 run load-tests/crud-projects.js
k6 run load-tests/sustained.js
```

Variable de entorno opcional: `BASE_URL` (default `http://localhost:5000`).

## Metricas clave a observar

- `http_req_duration` (p50, p95, p99)
- `http_req_failed` (% fallos HTTP)
- `http_reqs` (throughput total)
- `iterations` (iteraciones del script)
- `vus` (VUs activos)
- `data_received` / `data_sent` (throughput de red)
