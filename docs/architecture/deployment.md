# Deployment & Infrastructure Architecture

## 1. Cost & Infrastructure Constraints

- **No Kubernetes, AWS, or Azure.**
- **Target initial hosted cost:** As close to **₹0 / free tier** as possible.
- **No paid services** introduced without explicit approval.
- **Redpanda and ClickHouse run locally via Docker Compose**—they are explicitly excluded from the initial free-tier hosted deployment.

---

## 2. Deployment Topology

```mermaid
flowchart TB
    subgraph Local["Local Full-Stack Docker Compose"]
        direction TB
        L_FE["Frontend (Vite / Nginx)"]
        L_API["Django API + Channels (ASGI)"]
        L_WRK["Periodic Eval / Celery Worker"]
        L_PG["PostgreSQL 16 (Control Plane)"]
        L_RED["Redis 7 (Cache + Channels + Celery)"]
        L_COL["OTel Collector (4317 / 4318)"]
        L_RP["Redpanda (Kafka Topics)"]
        L_CONS["Python Telemetry Consumers"]
        L_CH["ClickHouse (Traces, Logs, Metrics)"]
        L_DEMO["E-Commerce Demo Suite (5 Services)"]

        L_FE --> L_API
        L_API --> L_PG & L_RED & L_CH
        L_WRK --> L_PG & L_RED & L_CH
        L_DEMO --> L_COL --> L_RP --> L_CONS --> L_CH
        L_CONS --> L_PG
    end

    subgraph Hosted["Free-Tier Hosted Demo (Render + Neon + Optional Upstash)"]
        direction TB
        H_FE["Render Static Site (React SPA)"]
        H_API["Render Free Web Service (Django + Channels ASGI)"]
        H_NEON["Neon PostgreSQL (Control Plane + Bounded Demo Telemetry)"]
        H_UP["Upstash Redis (Optional Cache / Channels)"]
        H_DEMO["Bounded Demo Traffic / OTLP HTTP Bridge"]

        H_FE -- "HTTPS + WSS" --> H_API
        H_API --> H_NEON
        H_API -. "Optional" .-> H_UP
        H_DEMO -- "Bounded OTLP/HTTP" --> H_API
    end
```

---

## 3. Local Docker Compose Architecture

Two Compose configurations keep local development fast and flexible:

1. **Full Observability Stack (`infra/docker-compose.yml`):**
   - `postgres`: PostgreSQL 16 for control plane.
   - `redis`: Redis 7 for cache, Channels layer, and Celery broker.
   - `redpanda`: Single-node Redpanda (`--mode dev-container`) for OTLP topic buffering.
   - `clickhouse`: ClickHouse server for analytical telemetry (`telemetry/clickhouse/init.sql`).
   - `otel-collector`: Official `otel/opentelemetry-collector-contrib` receiving OTLP `4317`/`4318` and exporting to Redpanda.
   - `telemetry-consumer`: Python consumer container reading Redpanda topics and batch-writing to ClickHouse + updating PostgreSQL service/dependency catalog.
   - `backend`: Django ASGI (`uvicorn`) API & WebSocket server.
   - `worker`: Alert evaluator, anomaly detector, and RCA correlation runner.
   - `frontend`: Vite dev server (or built Nginx container).
   - `demo` profile (`demo/docker-compose.demo.yml`): `storefront`, `api-gateway`, `order-service`, `payment-service`, `inventory-service`, `traffic-generator`.

2. **Lightweight Stack (`infra/docker-compose.lite.yml`):**
   - Runs only `postgres`, `backend`, `frontend` (and optional `redis`) using `TELEMETRY_BACKEND=postgres` for low-RAM laptops or quick control-plane UI iteration.

### Healthchecks & Startup Ordering
- Every stateful container defines a `healthcheck` (`pg_isready`, `redis-cli ping`, ClickHouse `/ping`, Redpanda `rpk cluster health`).
- Application containers declare `depends_on: condition: service_healthy`.

---

## 4. Free-Tier Hosted Architecture (Render + Neon + Upstash)

### Service Mapping
- **Frontend:** Render Static Site (free tier) serving Vite production bundle with SPA rewrite rule (`/* -> /index.html`).
- **Backend Control Plane:** Render Free Web Service running Django ASGI (`uvicorn`) with `WEB_CONCURRENCY=1` (fits 512 MB RAM).
- **Database:** Neon PostgreSQL Free Tier using pooled connection string (`-pooler`) for app traffic and direct URL for migrations, with `CONN_MAX_AGE` tuned for Neon auto-suspend.
- **Redis (Optional):** Upstash Redis Free Tier (`rediss://...`). If omitted, Django automatically falls back to `LocMemCache` and `InMemoryChannelLayer`.

### Honest Free-Tier Limitations & Guardrails
1. **Cold Starts & Idle Sleep:** Render free web services spin down after ~15 minutes without HTTP traffic; the next request takes ~30–60 seconds to wake. Neon free compute also auto-suspends after inactivity.
2. **No Continuous 24/7 Guarantee:** Free hosting is suitable for a live portfolio/evaluator demo—not continuous production SLA monitoring.
3. **No Hosted Redpanda or ClickHouse:** Free tiers do not cover stateful Kafka + ClickHouse clusters. Hosted demo mode uses `TELEMETRY_BACKEND=postgres` with bounded retention (e.g., 6-hour rolling window and max row cap pruned periodically) to stay safely under Neon's 0.5 GB limit.
4. **Single-Worker WebSocket Scope:** Without Upstash Redis, `InMemoryChannelLayer` works for a single Render instance (`WEB_CONCURRENCY=1`), which matches Render free tier's 512 MB RAM budget.
5. **Bounded Demo Execution:** On Render free tier, running 5 separate demo microservices simultaneously would exceed free service allowances; instead, the hosted demo can either run a lightweight in-process demo scenario runner or accept OTLP/HTTP telemetry from a user's local Docker demo pointed at the hosted endpoint.

---

## 5. CI/CD Pipeline (GitHub Actions)

`ci.yml` runs on pull requests and pushes using standard free GitHub-hosted runners:
- **Backend checks:** `ruff` lint/format check, `mypy` (optional/scoped), `pytest` against a PostgreSQL service container.
- **Frontend checks:** `npm ci`, `tsc --noEmit`, ESLint, `vitest run`, `vite build`, and Playwright smoke tests on core flows.
- **Infra checks:** `docker compose -f infra/docker-compose.yml config` validation.
- **Deployment:** Render auto-deploys only when explicitly configured by the user; no secrets committed to repo.

---

## 6. Reliability, Security, Scalability & Cost Risks

| Risk Area | Risk Description | Mitigation |
| :--- | :--- | :--- |
| **Reliability** | Cold-start timeouts between Render API and suspended Neon DB | Configure DB connection retry/backoff on startup, `/api/v1/health/` independent of DB, `/api/v1/ready/` checks DB |
| **Scalability** | Postgres table bloat from span/log writes in hosted demo | Strict TTL pruning + per-project row cap in `PostgresTelemetryAdapter`; ClickHouse used for high-volume local/scale-out |
| **Security** | Exposed OTLP demo endpoint abused for storage exhaustion | Mandatory `ProjectIngestKey`, request body size cap, per-key rate limiting, and row cap per project |
| **Cost** | Exceeding Neon 0.5 GB storage or Upstash daily command limit | Aggressive demo TTL (6h), 1m pre-aggregated metrics, make Upstash optional (`LocMem` fallback), never auto-provision paid tiers |
