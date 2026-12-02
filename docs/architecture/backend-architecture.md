# Backend Architecture (Django Modular Monolith)

## 1. Architectural Style

The MeshOps control plane is built as a **Django modular monolith** using Python, Django, Django REST Framework (DRF), Django Channels, and Celery (only when async execution is required outside simple periodic/request boundaries).

**Why a Modular Monolith:**
- Single deployable artifact for the control plane fits free-tier Render constraints cleanly.
- Transactional integrity across users, organizations, projects, alert rules, incidents, and audit logs within PostgreSQL.
- Strict internal app boundaries prevent spaghetti imports while avoiding distributed microservice RPC overhead for control-plane CRUD.

---

## 2. Django App Modules (`backend/apps/`)

| App | Responsibility | Key Models / Components |
| :--- | :--- | :--- |
| `core` | Shared primitives & cross-cutting infra | `UUIDModel`, `TimestampedModel`, standardized DRF exception handler, cursor pagination, `/api/v1/health/` & `/ready/` |
| `accounts` | User identity & authentication | Custom `User` (UUID PK, email login), JWT login/refresh/logout, user profile |
| `tenancy` | Multi-tenant hierarchy & access | `Organization`, `OrganizationMembership`, `Project`, `ProjectIngestKey` (hashed), RBAC permission classes |
| `catalog` | Service inventory & topology state | `Service`, `ServiceDependency`, service metadata & ownership updates |
| `telemetry_query` | Read-side telemetry facade & bounded demo ingest bridge | `TelemetryReader` protocol with `PostgresTelemetryReader` and `ClickHouseTelemetryReader` implementations |
| `alerts` | Alert definition & evaluation | `AlertRule`, `NotificationChannel`, `AlertInstance`, threshold evaluator service |
| `incidents` | Incident workflow & timeline | `Incident`, `IncidentEvent`, `IncidentAlertLink`, state machine transitions |
| `intelligence` | Statistical anomaly & RCA engine | Rolling baseline calculator (EWMA/Z-score), `AnomalyFinding`, `RootCauseSuggestion` with evidence links |
| `audit` | Security & operational audit log | `AuditLog` append helper called explicitly by mutation services |
| `realtime` | Live UI push updates | Django Channels ASGI consumers, project-scoped group broadcast helper |

### Module Boundary Rules
1. **No circular imports across apps.** Lower-level apps (`core`, `accounts`, `tenancy`, `audit`) must not import from higher-level apps (`alerts`, `incidents`, `intelligence`).
2. **Service layer for business logic.** Views/serializers handle HTTP validation and serialization only; domain logic lives in `services.py` inside each app.
3. **Avoid implicit Django signals for core workflows.** Incident creation, alert state transitions, and audit logging are invoked explicitly from service functions so execution order and transactions are traceable.
4. **Explicit `select_related` / `prefetch_related` and tenant scoping.** Every queryset on tenant data filters through a tenant-aware manager or helper requiring `organization` or `project`.

---

## 3. REST API Conventions

### Base URL & Versioning
- All REST endpoints are mounted under `/api/v1/`.
- OpenAPI 3.0 schema generated via `drf-spectacular` at `/api/v1/schema/` (disabled or auth-gated in production if desired).

### Resource Scoping & Identifiers
- All external resource identifiers are **UUIDs** (e.g., `org_id`, `project_id`, `service_id`, `incident_id`, `rule_id`). Sequential integer primary keys are never exposed in public URLs or JSON payloads.
- Tenant-owned resources are nested under `/api/v1/orgs/{org_id}/...` or `/api/v1/projects/{project_id}/...` so every request carries explicit tenant context that DRF permission classes verify before executing view logic.

### Pagination, Filtering & Time Windows
- **Control-plane lists** (orgs, projects, services, incidents): Cursor pagination (`?cursor=...&limit=25`, max `100`).
- **Telemetry queries** (logs, spans): Cursor/keyset pagination based on `(timestamp, id)` plus required bounded time window (`from`, `to` ISO-8601 UTC timestamps, capped to prevent unbounded scans).
- **Metric time series:** Accepts `from`, `to`, and `step` (`1m`, `5m`, `1h`).

### Standard Response & Error Envelope
Success payloads return clean JSON objects or `{ "results": [...], "next_cursor": ..., "previous_cursor": ... }`.

All 4xx/5xx errors use a uniform envelope produced by a custom DRF exception handler:

```json
{
  "error": {
    "code": "permission_denied",
    "message": "You do not have permission to modify alert rules in this project.",
    "details": {},
    "request_id": "9f2a7c4e-8d1b-4c23-9e4f-0123456789ab"
  }
}
```

### Idempotency
- State-changing endpoints susceptible to client retries (e.g., creating incidents, triggering notifications, ingesting batches in demo mode) accept an optional `Idempotency-Key` header cached/persisted for safe deduplication.

---

## 4. Representative Endpoint Contracts

### Authentication & Tenancy
- `POST /api/v1/auth/register/` — Create user account.
- `POST /api/v1/auth/login/` — Issue JWT access token + HttpOnly refresh cookie.
- `POST /api/v1/auth/refresh/` — Rotate refresh cookie and issue new access token.
- `POST /api/v1/auth/logout/` — Revoke/blacklist refresh token.
- `GET /api/v1/orgs/` — List organizations for authenticated user.
- `POST /api/v1/orgs/` — Create organization (caller becomes `owner`).
- `GET /api/v1/orgs/{org_id}/members/` — List members & roles.
- `POST /api/v1/orgs/{org_id}/projects/` — Create project (`owner`/`admin`).
- `POST /api/v1/projects/{project_id}/ingest-keys/` — Generate new `ProjectIngestKey` (returns secret **once**).
- `DELETE /api/v1/projects/{project_id}/ingest-keys/{key_id}/` — Revoke ingest key.

### Service Catalog, Topology & Telemetry Queries
- `GET /api/v1/projects/{project_id}/services/` — List discovered services with latest health summary (RPS, error rate, P95 latency, status).
- `GET /api/v1/projects/{project_id}/topology/?from=...&to=...` — Return service nodes and directed dependency edges `{ source, target, call_count, error_rate, p95_ms }`.
- `GET /api/v1/projects/{project_id}/services/{service_id}/metrics/?from=...&to=...&step=1m` — Time-series arrays for RPS, error rate %, P50, P95, P99 latency.
- `GET /api/v1/projects/{project_id}/traces/?service=...&status=error&min_duration_ms=...&from=...&to=...` — Search root/matching traces.
- `GET /api/v1/projects/{project_id}/traces/{trace_id}/` — Return full span list for waterfall rendering plus correlated log count.
- `GET /api/v1/projects/{project_id}/logs/?service=...&severity=...&trace_id=...&q=...&from=...&to=...` — Search structured logs with trace correlation fields.

### Alerts, Incidents, Anomalies & RCA
- `GET /api/v1/projects/{project_id}/alert-rules/` & `POST /api/v1/projects/{project_id}/alert-rules/`
- `PATCH /api/v1/projects/{project_id}/alert-rules/{rule_id}/`
- `GET /api/v1/projects/{project_id}/incidents/?status=open`
- `POST /api/v1/projects/{project_id}/incidents/{incident_id}/transition/` — Body `{ "action": "acknowledge" | "mitigate" | "resolve", "note": "..." }`.
- `GET /api/v1/projects/{project_id}/incidents/{incident_id}/rca/` — Returns ranked `RootCauseSuggestion` items with linked `AnomalyFinding` records, offending `trace_id` samples, and upstream/downstream error correlations.
- `GET /api/v1/projects/{project_id}/anomalies/?from=...&to=...` — List statistical SLI anomalies detected.

### Health & Readiness
- `GET /api/v1/health/` — Liveness check (process up, no DB dependency).
- `GET /api/v1/ready/` — Readiness check (verifies PostgreSQL connectivity and configured telemetry reader).

---

## 5. Background Processing Strategy

MeshOps avoids heavy worker fleets where unnecessary, while supporting Celery when async execution is required:
- **Local Docker Compose:** Dedicated lightweight worker runs periodic alert evaluation, anomaly baseline updates, and TTL pruning (for PG demo mode), or Celery + Redis when asynchronous webhook retries are enabled.
- **Free-Tier Hosted Mode:** Because Render free tier charges per extra background worker service, periodic alert/anomaly evaluation and bounded telemetry pruning can run via a lightweight scheduled trigger or in-process/management-command cron hook without needing a paid dedicated Celery worker, while keeping the task functions Celery-compatible for seamless scale-out later.

---

## 6. WebSocket Architecture (Planned for Phase 5)

### Transport & ASGI Stack
- Served via Django Channels over ASGI (`uvicorn` or `daphne`) sharing the same Django deployment.
- **Channel Layer:**
  - `channels_redis` when `REDIS_URL` is configured (local Docker Compose or Upstash Redis).
  - `InMemoryChannelLayer` fallback when `REDIS_URL` is unset (single-process free-tier deployment; documented limitation: single instance only).

### Authentication & Authorization
1. Client requests a short-lived single-use WebSocket ticket via `POST /api/v1/realtime/ticket/` (authenticated via JWT), or passes bearer token via subprotocol/initial auth frame (avoiding long-lived JWTs in server access logs).
2. `ProjectRealtimeConsumer` validates the ticket/user and verifies `OrganizationMembership` for the requested `project_id`.
3. Unauthorized connections are closed immediately with code `4403`.

### Channels & Message Envelope
- Group naming: `project_<project_uuid>_events`
- Event types pushed to connected project viewers:
  - `incident.created`, `incident.updated`
  - `alert.triggered`, `alert.resolved`
  - `anomaly.detected`
  - `service.health_updated`

```json
{
  "type": "incident.created",
  "project_id": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2026-12-01T10:15:30Z",
  "payload": {
    "incident_id": "a1b2c3d4-...",
    "title": "payment-service P99 latency > 1500ms",
    "severity": "high",
    "status": "open"
  }
}
```

### Reconnection & Consistency
- WebSockets act as **live invalidation and toast triggers**, never the sole source of truth.
- On reconnect, the frontend invalidates active TanStack Query keys (`incidents`, `services`, `alerts`) so missed events during a Render cold start or network drop are recovered cleanly via REST.
