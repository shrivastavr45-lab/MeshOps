# MeshOps System Overview

## 1. Product Vision & Boundaries

**MeshOps** is a developer-focused observability and incident-management SaaS platform. It helps engineering teams monitor distributed services, investigate production failures, and identify probable root causes by collecting and correlating **metrics**, **structured logs**, and **distributed traces** using OpenTelemetry.

### Core Capabilities

1. **Service Health Monitoring:** Automatic service discovery from telemetry resource attributes (`service.name`), tracking availability, throughput, error rate, and latency percentiles.
2. **Metrics Dashboards:** Time-series visualization for request rate (RPS), error rate (%), and latency percentiles (P50, P95, P99).
3. **Log Search & Trace Correlation:** Structured log filtering with `trace_id` and `span_id` cross-linking to jump directly from a failing log line to its distributed trace.
4. **Distributed Tracing & Waterfall Visualization:** End-to-end request waterfall across services showing span durations, status codes, errors, and span attributes.
5. **Automatic Service Dependency Topology:** Directed service graph derived automatically from parent-child client/server spans, annotated with traffic volume and error rates.
6. **Configurable Alerts:** Threshold and error-rate alert rules per project/service with cooldowns and webhook/email-style notification channels.
7. **Incident Management & Notifications:** Stateful incident lifecycle (`open`, `acknowledged`, `mitigated`, `resolved`), audit timeline, and alert-to-incident grouping.
8. **Statistical Anomaly Detection:** Rolling baseline comparisons (EWMA and Z-score) on service SLIs to surface sudden latency or error deviations without requiring ML GPU infrastructure.
9. **Evidence-Based Root-Cause Suggestions:** Deterministic correlation ranking candidate root causes using upstream/downstream error propagation, anomalous span attributes, and matching error logs—always citing observable evidence.

### Explicit Product Boundaries (Non-Goals)

To keep the platform maintainable, cost-efficient, and focused:
- **No custom telemetry wire protocol:** Ingestion strictly uses OpenTelemetry (OTLP/HTTP and OTLP/gRPC).
- **No host/kernel eBPF profiling:** MeshOps targets application-level OTel telemetry rather than replacing kernel/OS profilers or Kubernetes cluster managers.
- **No enterprise billing or SSO SAML suite in initial milestones:** Multi-tenancy focuses on Organizations, Projects, RBAC roles, and project ingest keys.
- **No speculative AI claims:** Root-cause suggestions report ranked, verifiable evidence (trace IDs, span error deltas, log samples) rather than opaque guesses.

---

## 2. Core Modules

MeshOps is organized into four cleanly separated subsystems:

1. **Web Client (`frontend/`):** React + TypeScript SPA providing dashboards, ECharts visualizations, React Flow topology, trace waterfalls, log search, alert rule builders, and incident timelines.
2. **Control Plane (`backend/`):** Django modular monolith managing authentication, multi-tenant RBAC, service catalog, alert rules, incidents, audit logs, anomaly/RCA evaluation, WebSocket push, and the read-side telemetry query API.
3. **Telemetry Data Plane (`telemetry/`):** OpenTelemetry Collector, Redpanda message broker (local/full profile), and standalone Python consumers that validate, normalize, deduplicate, and persist spans, metrics, and logs.
4. **E-Commerce Demo Suite (`demo/`):** A realistic multi-service application (`storefront`, `api-gateway`, `order-service`, `payment-service`, `inventory-service`) plus a controlled traffic & fault-injection runner.

---

## 3. Overall System Architecture

```mermaid
flowchart LR
    subgraph Demo["Demo / Monitored Services"]
        SF["storefront"]
        GW["api-gateway"]
        ORD["order-service"]
        PAY["payment-service"]
        INV["inventory-service"]
        SF --> GW
        GW --> ORD
        ORD --> PAY
        ORD --> INV
    end

    subgraph DataPlane["Telemetry Data Plane (Decoupled from Django HTTP)"]
        OTEL["OTel Collector (OTLP gRPC 4317 / HTTP 4318)"]
        RP["Redpanda Topics (otlp_traces, otlp_metrics, otlp_logs)"]
        CONS["Python Telemetry Consumers (Idempotent Batch Writers)"]
        CH["ClickHouse (Analytical Telemetry - Full Stack)"]
        PG_TEL["Bounded Telemetry Tables (Initial Free Demo Mode)"]
    end

    subgraph ControlPlane["Control Plane (Django Modular Monolith)"]
        API["DRF REST API (/api/v1)"]
        WS["Django Channels (WebSockets)"]
        EVAL["Alert, Anomaly & RCA Engine"]
        PG_CP["PostgreSQL (Source of Truth: Users, Orgs, Projects, Incidents, Audit)"]
        REDIS["Redis (Optional Cache & Channel Layer)"]
    end

    subgraph Client["Frontend SPA"]
        UI["React + Vite + ECharts + React Flow"]
    end

    Demo -- "OTLP Metrics, Logs, Traces" --> OTEL
    OTEL --> RP
    RP --> CONS
    CONS -- "Full / Local Architecture" --> CH
    CONS -- "Hosted Free-Tier Demo" --> PG_TEL

    UI -- "HTTPS JSON + JWT" --> API
    UI <-->|"WSS Realtime Events"| WS
    API --> PG_CP
    API -- "TelemetryReader Abstraction" --> CH
    API -- "TelemetryReader Abstraction" --> PG_TEL
    EVAL --> PG_CP
    EVAL --> CH
    EVAL --> PG_TEL
    EVAL --> WS
    API -. "Optional" .-> REDIS
    WS -. "Optional" .-> REDIS
```

---

## 4. Control-Plane vs. Data-Plane Separation

Separating the control plane from the telemetry data plane prevents high-volume telemetry bursts from starving user-facing API requests, incident workflows, or alert evaluations.

```mermaid
flowchart TB
    subgraph CP["Control Plane (Django Modular Monolith)"]
        direction TB
        CP1["Auth, Organizations, Projects & RBAC"]
        CP2["Ingest Key Management (Hashed Tokens)"]
        CP3["Service Catalog & Alert Rule Config"]
        CP4["Incident Management & Audit Trail"]
        CP5["Read-Only Telemetry Query Facade"]
        CP6["Periodic Alert / Anomaly / RCA Evaluator"]
    end

    subgraph DP["Data Plane (Independent Telemetry Pipeline)"]
        direction TB
        DP1["OTel Collector (Receives OTLP)"]
        DP2["Redpanda Broker (Buffer & Partitioning)"]
        DP3["Python Consumers (Validate, Deduplicate, Aggregate)"]
        DP4["Analytical Storage (ClickHouse / Bounded PG)"]
    end

    CP2 -- "Publishes active key hashes / validates ingest key" --> DP1
    DP1 --> DP2 --> DP3 --> DP4
    CP5 -- "Queries aggregated metrics, traces, logs, topology" --> DP4
    CP6 -- "Reads SLIs & anomalies, writes Incidents & Alerts" --> DP4
```

| Concern | Control Plane | Data Plane |
| :--- | :--- | :--- |
| **Primary Stack** | Django, DRF, Channels, PostgreSQL | OTel Collector, Redpanda, Python Consumers, ClickHouse |
| **Availability Priority** | Strong consistency for auth, RBAC, incidents, audit | High throughput, at-least-once delivery, backpressure buffering |
| **Failure Isolation** | Ingestion spike cannot lock user login or incident updates | Control-plane restart does not drop buffered Redpanda telemetry |
| **Data Ownership** | Users, orgs, projects, keys, rules, incidents, audit logs | Raw/rolled-up metrics, spans, logs, derived dependency edges |
| **Identifier Model** | UUIDs for all externally exposed entities | W3C `trace_id` (32 hex), `span_id` (16 hex), plus `project_id` UUID |

---

## 5. Development Milestones

| Phase | Milestone | Key Deliverables |
| :--- | :--- | :--- |
| **Phase 0** | Architecture & Planning | Complete architecture, database, security, pipeline, deployment, and ADR docs (current phase) |
| **Phase 1** | Repo Foundation & Local Infrastructure | Monorepo layout, `.env.example`, Docker Compose base (`postgres`, `redis`, `otel-collector`, `redpanda`, `clickhouse` profile), Django skeleton, React/Vite/Tailwind skeleton, healthcheck endpoints, CI lint/test workflow |
| **Phase 2** | Multi-Tenancy, Auth & Control Plane | Users, JWT auth, Orgs, Memberships, RBAC, Projects, hashed `ProjectIngestKey`, Service registry, AuditLog, React auth & org/project workspace shell |
| **Phase 3** | Telemetry Pipeline & Demo E-Commerce | OTel Collector config, Redpanda/Python consumers, bounded PG + ClickHouse storage adapter, e-commerce demo services (`api-gateway`, `order`, `payment`, `inventory`, `storefront`), fault-injection endpoints |
| **Phase 4** | Observability UI (Metrics, Logs, Traces, Topology) | Query APIs + ECharts dashboards (RPS, error %, P50/P95/P99), log search + trace correlation, trace waterfall viewer, React Flow dependency topology |
| **Phase 5** | Alerts, Incidents & Realtime | Alert rules, periodic evaluator, incident lifecycle & timeline, webhook notifications, Django Channels live updates, notification UI |
| **Phase 6** | Anomaly Detection, RCA & Hosted Demo | Statistical anomaly detector (EWMA/Z-score), evidence-based RCA engine, Playwright E2E suite, Render + Neon deployment config & bounded demo verification |

---

## 6. Proposed Repository Structure

```text
MeshOps/
├── .github/
│   └── workflows/
│       └── ci.yml                      # Backend pytest, frontend lint/typecheck/vitest, compose validation
├── docs/
│   ├── architecture/
│   │   ├── system-overview.md
│   │   ├── backend-architecture.md
│   │   ├── frontend-architecture.md
│   │   ├── telemetry-pipeline.md
│   │   ├── deployment.md
│   │   ├── database-design.md
│   │   └── security-model.md
│   └── decisions/
│       └── architecture-decisions.md
├── backend/
│   ├── pyproject.toml
│   ├── manage.py
│   ├── Dockerfile
│   ├── config/                         # Django settings (base, local, prod, test), urls, asgi, wsgi
│   └── apps/
│       ├── core/                       # UUID models, permissions base, error formatting, healthchecks
│       ├── accounts/                   # Users, JWT auth, profile
│       ├── tenancy/                    # Orgs, memberships, RBAC, projects, ingest keys
│       ├── catalog/                    # Services, ownership, dependency edges
│       ├── telemetry_query/            # TelemetryReader abstraction (Postgres + ClickHouse adapters)
│       ├── alerts/                     # Alert rules, evaluations, notification channels
│       ├── incidents/                  # Incidents, timeline events, alert linkage
│       ├── intelligence/               # Statistical anomaly detection & evidence-based RCA
│       ├── audit/                      # Immutable audit log recording & queries
│       └── realtime/                   # Django Channels WebSocket consumers & event broadcaster
├── telemetry/
│   ├── otel-collector/
│   │   └── otel-collector-config.yaml
│   ├── clickhouse/
│   │   └── init.sql                    # Analytical schemas (traces, logs, metrics_1m)
│   └── consumers/
│       ├── pyproject.toml
│       ├── Dockerfile
│       └── meshops_consumer/           # Independent Python OTLP/Redpanda consumers + idempotent writers
├── demo/
│   ├── docker-compose.demo.yml
│   ├── storefront/                     # Lightweight UI / checkout client
│   ├── api-gateway/                    # OTel-instrumented gateway service
│   ├── order-service/                  # OTel-instrumented order service
│   ├── payment-service/                # OTel-instrumented payment service with fault-injection hooks
│   ├── inventory-service/              # OTel-instrumented inventory service with fault-injection hooks
│   └── traffic-generator/              # Repeatable load + failure/recovery scenario runner
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── Dockerfile
│   └── src/
│       ├── app/                        # Router, providers, layouts
│       ├── shared/                     # API client, auth store, UI primitives, hooks, types
│       └── features/                   # Feature modules (auth, overview, metrics, traces, logs, topology, alerts, incidents, settings)
├── infra/
│   ├── docker-compose.yml              # Full local stack (Control Plane + Data Plane)
│   ├── docker-compose.lite.yml         # Lightweight local stack (Control Plane + PG bounded telemetry)
│   └── render/                         # Render blueprint / deployment scripts
├── .env.example
└── README.md
```

---

## 7. Key Cross-Cutting Risks

| Category | Risk | Architectural Mitigation |
| :--- | :--- | :--- |
| **Reliability** | Free-tier Render web service sleeps after inactivity; Neon suspends idle compute | Document cold-start expectations honestly; implement `/api/v1/health/` & `/api/v1/ready/`, connection retries, and graceful startup without blocking HTTP workers on background loops |
| **Scalability** | High-volume telemetry saturating Neon 0.5 GB free tier | Keep Postgres telemetry strictly bounded (1m rollups + short TTL pruning) for hosted demo; use `TelemetryReader` abstraction to swap in ClickHouse locally/in production |
| **Security** | Cross-tenant data leakage via crafted `project_id` or `service_id` queries | Enforce backend DRF permissions + query scoping on every endpoint; override ingested `project_id` server-side from validated `ProjectIngestKey` |
| **Cost** | Accidental paid add-ons (ClickHouse Cloud, managed Kafka, AWS/Azure) | Hard constraint: no K8s/AWS/Azure; Redpanda and ClickHouse run via local Docker Compose only; Redis is optional |
