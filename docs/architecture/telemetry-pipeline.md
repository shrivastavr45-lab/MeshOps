# Telemetry Ingestion Pipeline & Demo E-Commerce Flow

## 1. OpenTelemetry-First Design

MeshOps strictly uses **OpenTelemetry (OTLP)** rather than a custom wire protocol. Any service instrumented with standard OpenTelemetry SDKs can send metrics, logs, and traces to MeshOps over OTLP/gRPC (`4317`) or OTLP/HTTP (`4318`) with an `X-MeshOps-Ingest-Key` (or `Authorization: Bearer`) header.

---

## 2. Full Telemetry Ingestion & Processing Pipeline

```mermaid
flowchart LR
    subgraph Producers["Instrumented Services"]
        SVC1["OTel SDK (Traces, Metrics, Logs)"]
    end

    subgraph Collector["OTel Collector"]
        REC["OTLP Receiver (4317 gRPC / 4318 HTTP)"]
        PROC["Processors (Batch, Memory Limiter, PII Scrub)"]
    end

    subgraph Stream["Event Streaming (Local / Full Stack)"]
        RP_T["Redpanda: otlp_traces"]
        RP_M["Redpanda: otlp_metrics"]
        RP_L["Redpanda: otlp_logs"]
    end

    subgraph Consumers["Independent Python Consumers"]
        C_T["Trace & Topology Consumer"]
        C_M["Metric Rollup Consumer"]
        C_L["Log Consumer"]
    end

    subgraph Storage["Telemetry Storage Backends"]
        CH["ClickHouse (Traces, Logs, Metrics 1m)"]
        PG_CAT["PostgreSQL (Service & Dependency Catalog)"]
        PG_DEMO["Bounded PG Telemetry (Free Hosted Demo Only)"]
    end

    SVC1 --> REC --> PROC
    PROC -- "Kafka Exporter (Full Stack)" --> RP_T & RP_M & RP_L
    RP_T --> C_T
    RP_M --> C_M
    RP_L --> C_L

    C_T & C_M & C_L -- "Idempotent Batch Insert" --> CH
    C_T -- "Upsert discovered services & edges" --> PG_CAT
    PROC -. "OTLP/HTTP Direct Demo Bridge (No Redpanda/CH)" .-> PG_DEMO
```

### Stage Responsibilities
1. **OTel Collector:**
   - Receives OTLP from instrumented apps.
   - Enforces `memory_limiter` and `batch` processors to smooth burst traffic.
   - Strips sensitive headers/attributes (`http.request.header.authorization`, `password`, `credit_card`).
   - Exports to Redpanda topics (`otlp_traces`, `otlp_metrics`, `otlp_logs`) in the full Docker Compose architecture.
2. **Redpanda (Kafka-Compatible Broker):**
   - Buffers spikes between collector ingestion and downstream storage writers.
   - Partitioned by `project_id` so all telemetry for a project preserves ordering within partitions and scales horizontally per consumer group.
3. **Independent Python Consumers (`telemetry/consumers/`):**
   - Completely decoupled from Django's HTTP request lifecycle.
   - Resolve and cache valid `ProjectIngestKey` hashes against PostgreSQL (short TTL cache) to bind `project_id` authoritatively.
   - Derive `Service` discovery and `ServiceDependency` edges (`client` -> `server` parent-child span pairs) and upsert into PostgreSQL catalog.
   - Roll up raw span durations / metric histograms into 1-minute SLI buckets (request count, error count, P50/P95/P99).

---

## 3. At-Least-Once Delivery & Idempotency

Network retries, collector restarts, or consumer rebalances can deliver the same OTLP batch more than once. MeshOps ensures idempotent processing:

- **Traces / Spans:** Deterministic uniqueness key `(project_id, trace_id, span_id)`.
  - ClickHouse uses `ReplacingMergeTree` ordered by `(project_id, trace_id, span_id)` (and query-time deduplication / `FINAL` on bounded trace lookups).
  - Bounded Postgres uses `INSERT ... ON CONFLICT (project_id, trace_id, span_id) DO NOTHING`.
- **Logs:** Deterministic `dedup_hash = SHA256(project_id | timestamp_ns | trace_id | span_id | severity | body)`.
  - Postgres uses `ON CONFLICT (project_id, dedup_hash) DO NOTHING`.
- **1-Minute Metric Buckets:** Deterministic key `(project_id, service_name, bucket_ts)` updated via atomic batch merge or idempotent batch window commits after consumer offset checkpointing.
- **Offset Commit Discipline:** Consumer commits Redpanda offsets **only after** the storage batch write succeeds.

---

## 4. Transition: Initial Bounded PostgreSQL to ClickHouse

Because free-tier hosting (Render + Neon) cannot run Redpanda and ClickHouse without paid infrastructure, Phase 3–6 support two storage implementations behind one backend interface:

```text
TelemetryReader / TelemetryWriter (Python Protocol in backend/apps/telemetry_query/)
 ├── PostgresTelemetryAdapter   --> Used in Free Hosted Demo & docker-compose.lite.yml
 └── ClickHouseTelemetryAdapter --> Used in Full Local Docker Compose & Scale-Out
```

### Why This Transition Is Clean
1. **Identical API contracts:** The React frontend, DRF REST endpoints, Alert evaluator, and Anomaly/RCA engine call `TelemetryReader` methods (`get_service_metrics()`, `search_traces()`, `get_trace_detail()`, `search_logs()`, `get_topology_stats()`), never raw SQL directly in views.
2. **Honest hosted-demo bounds:** In `PostgresTelemetryAdapter`, an ingestion consumer/endpoint accepts bounded OTLP/HTTP payloads from the demo services, stores 1-minute rollups and recent spans/logs (e.g., 6-hour rolling TTL, hard row cap), and prunes old rows automatically.
3. **Zero rewrite to enable ClickHouse:** Switching `TELEMETRY_BACKEND=clickhouse` in Docker Compose routes reads to `ClickHouseTelemetryAdapter` and writes through OTel Collector -> Redpanda -> Python Consumer -> ClickHouse.

---

## 5. Demo E-Commerce System & Telemetry Flow

To prove real distributed observability rather than mocked charts, MeshOps includes a runnable 5-service e-commerce demo system under `demo/`.

```mermaid
flowchart LR
    GEN["Traffic & Fault Runner"] -- "Checkout & Browse HTTP" --> SF["storefront"]
    SF -- "HTTP + traceparent" --> GW["api-gateway"]
    GW -- "POST /orders" --> ORD["order-service"]
    ORD -- "POST /reserve" --> INV["inventory-service"]
    ORD -- "POST /charge" --> PAY["payment-service"]

    SF -. "OTLP" .-> COL["OTel Collector"]
    GW -. "OTLP" .-> COL
    ORD -. "OTLP" .-> COL
    INV -. "OTLP" .-> COL
    PAY -. "OTLP" .-> COL
```

### Service Responsibilities
- **`storefront`:** Calls `api-gateway` for product browsing and checkout flows.
- **`api-gateway`:** Edge router, request validation, propagates W3C `traceparent` header, emits HTTP server/client spans and access logs.
- **`order-service`:** Orchestrates order creation by calling `inventory-service` to reserve stock and `payment-service` to authorize payment.
- **`inventory-service`:** Tracks simulated SKU stock; supports controlled failure injection (e.g., `503 Service Unavailable` / DB lock error burst).
- **`payment-service`:** Processes simulated payments; supports controlled latency spike injection (e.g., `+1800ms` p99 delay causing `order-service` timeouts).

### Controlled Failure & Recovery Scenarios
1. **Baseline Healthy Traffic:** Steady checkout requests (~5–15 RPS), ~0.5% noise errors, P95 < 150ms.
2. **Scenario A — Payment Latency Spike:** Fault endpoint activates 1.5–2.5s delay in `payment-service`. `order-service` and `api-gateway` P95/P99 latency spikes, upstream timeout errors appear, anomaly detector flags `payment-service` first, and RCA links `order-service` timeout traces directly to slow `payment-service` child spans.
3. **Scenario B — Inventory Dependency Outage:** Fault endpoint triggers `503` failures in `inventory-service`. Alert rule fires -> Incident opens -> RCA identifies `inventory-service` as downstream root cause with correlated `trace_id` logs.
4. **Scenario C — Recovery:** Fault flags disabled -> error rates and latencies return to baseline -> alert auto-resolves and incident timeline records recovery metrics.
