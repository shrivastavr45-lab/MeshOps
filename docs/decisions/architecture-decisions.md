# Architecture Decision Records (ADRs)

## ADR-001: Django Modular Monolith for the Control Plane
- **Status:** Accepted
- **Context:** MeshOps needs user auth, multi-tenant organizations/projects, service catalog, alert rules, incident workflows, anomaly/RCA logic, and audit logs.
- **Decision:** Implement the control plane as a single Django + DRF modular monolith (`backend/apps/*`) with strict app boundaries and service layers.
- **Consequences:**
  - *Pros:* ACID transactions across incidents/alerts/audit logs, simple local testing, single Render deployment unit fitting ₹0 free-tier constraints.
  - *Cons:* Requires discipline (explicit service-layer boundaries, avoiding cross-app signal spaghetti) so modules stay decoupled.

## ADR-002: OpenTelemetry (OTLP) Over Custom Telemetry Protocol
- **Status:** Accepted
- **Context:** Building a proprietary SDK and ingestion wire format would lock users in and duplicate mature standards.
- **Decision:** Adopt OpenTelemetry (OTLP/HTTP and OTLP/gRPC) and W3C `traceparent` propagation for all telemetry.
- **Consequences:**
  - *Pros:* Any standard OTel-instrumented service works out of the box; demo services use real OTel SDKs.
  - *Cons:* Consumer normalization must handle OTLP protobuf/JSON attribute structures cleanly.

## ADR-003: Separate Telemetry Ingestion from Django HTTP Request Lifecycle
- **Status:** Accepted
- **Context:** High-throughput spans, logs, and metrics can spike unexpectedly and degrade user-facing REST APIs if processed synchronously inside Django views.
- **Decision:** Run OpenTelemetry Collector + Redpanda + standalone Python consumers (`telemetry/consumers/`) independently from Django's HTTP request path in the full architecture.
- **Consequences:**
  - *Pros:* Backpressure isolation, batch writes, at-least-once consumer offset management.
  - *Cons:* Requires an explicit `TelemetryReader` facade in Django to query the analytical store. (In free-tier hosted demo mode without Redpanda/ClickHouse, a strictly bounded OTLP/HTTP bridge writes capped demo data behind the same abstraction.)

## ADR-004: PostgreSQL Control Plane + Dual-Backend Telemetry Strategy
- **Status:** Accepted
- **Context:** PostgreSQL is ideal for transactional control-plane entities, while ClickHouse is ideal for analytical telemetry queries. However, free-tier hosting (Neon + Render) cannot host ClickHouse for ₹0.
- **Decision:** Keep PostgreSQL as the permanent source of truth for control-plane entities, and place all telemetry reads/writes behind a `TelemetryReader`/`TelemetryWriter` abstraction supporting `ClickHouseTelemetryAdapter` (local full stack & scale-out) and `PostgresTelemetryAdapter` (bounded free-tier hosted demo).
- **Consequences:**
  - *Pros:* Clean path from free hosted demo to full analytical ClickHouse without rewriting frontend or control-plane APIs.
  - *Cons:* Maintaining two adapter implementations requires shared contract tests to prevent query behavior drift.

## ADR-005: Redpanda Excluded from Initial Free Hosted Tier
- **Status:** Accepted
- **Context:** Redpanda provides Kafka-compatible buffering locally via Docker Compose, but managed Kafka/Redpanda has no viable zero-cost continuous free tier without credit-card or ephemeral trial risks.
- **Decision:** Use Redpanda in local Docker Compose (`infra/docker-compose.yml`), and omit Redpanda and ClickHouse from the initial Render + Neon hosted deployment.
- **Consequences:**
  - *Pros:* True ₹0 hosted baseline; zero surprise cloud bills.
  - *Cons:* Hosted demo throughput is intentionally bounded and documented honestly.

## ADR-006: Free-Tier Hosting Without Kubernetes, AWS, or Azure
- **Status:** Accepted
- **Context:** Project constraints prohibit Kubernetes, AWS, and Azure and require keeping initial hosted cost near ₹0.
- **Decision:** Deploy Frontend as a Render Static Site, Backend as a Render Free Web Service, PostgreSQL on Neon Free Tier, and Redis optionally on Upstash Free Tier.
- **Consequences:**
  - *Pros:* Zero orchestration overhead, ₹0 starting cost.
  - *Cons:* Cold starts after inactivity, 512 MB RAM limit on Render web service, 0.5 GB storage cap on Neon.

## ADR-007: UUID Identifiers & Backend-Enforced Multi-Tenancy
- **Status:** Accepted
- **Context:** Multi-tenant SaaS platforms must prevent ID enumeration and cross-tenant data leaks.
- **Decision:** Use UUIDs for all externally exposed resource IDs, enforce `OrganizationMembership` + RBAC on every backend endpoint, and bind `project_id` server-side from hashed `ProjectIngestKey` tokens during ingestion.
- **Consequences:**
  - *Pros:* Strong tenant isolation regardless of client tampering.
  - *Cons:* Slightly larger index footprint on control-plane PKs (negligible at control-plane scale).

## ADR-008: Statistical Anomaly Detection & Evidence-Based RCA
- **Status:** Accepted
- **Context:** Heavy ML/LLM pipelines add cost, latency, and opaque hallucinations.
- **Decision:** Use deterministic statistical methods (rolling EWMA / Z-score baselines on 1-minute service SLIs) for anomaly detection, paired with rule- and graph-based correlation across `ServiceDependency` edges, anomalous spans, and error logs for Root-Cause Suggestions—always citing concrete evidence (`trace_id`, latency delta, error rate jump).
- **Consequences:**
  - *Pros:* Fast, explainable, testable, zero external LLM API cost.
  - *Cons:* Focused on operational telemetry patterns rather than natural-language prose generation.

## ADR-009: Django Channels with Graceful Single-Node Fallback
- **Status:** Accepted
- **Context:** Live incident and alert updates improve operator experience, but Redis may be omitted on minimal free deployments.
- **Decision:** Use Django Channels for WebSockets with `channels_redis` when `REDIS_URL` is set and `InMemoryChannelLayer` fallback for single-process deployments; treat WebSockets as query invalidation triggers backed by REST resync.
- **Consequences:**
  - *Pros:* Works cleanly both locally (with Redis) and on free-tier single-worker Render (with or without Upstash).
  - *Cons:* `InMemoryChannelLayer` is restricted to `WEB_CONCURRENCY=1`.

## ADR-010: Controlled-Fault E-Commerce Demo Suite
- **Status:** Accepted
- **Context:** Observability features must be verified against real distributed traces, logs, and metrics—not static mock JSON.
- **Decision:** Build a 5-service e-commerce demo (`storefront`, `api-gateway`, `order-service`, `payment-service`, `inventory-service`) instrumented with OpenTelemetry SDKs plus fault-injection toggles (latency spike, downstream 503 error burst, recovery).
- **Consequences:**
  - *Pros:* End-to-end verification of waterfall traces, dependency topology, alerts, incidents, anomaly detection, and RCA.
  - *Cons:* Requires maintaining demo service Dockerfiles alongside the core platform.
