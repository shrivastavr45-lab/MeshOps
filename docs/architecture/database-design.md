# Database Design

## 1. Storage Philosophy

MeshOps separates **Control Plane** state from **Analytical Telemetry** data:
- **PostgreSQL (Source of Truth):** Stores all users, organizations, memberships, projects, hashed ingest keys, service registry, alert rules, incidents, anomaly findings, root-cause suggestions, and audit logs.
- **ClickHouse (Target Analytical Store):** Stores high-volume OTLP traces, structured logs, and 1-minute metric rollups in the full local/self-hosted architecture.
- **Bounded PostgreSQL Telemetry Tables (Initial Free Hosted Mode):** Used strictly in the initial free-tier hosted demo where ClickHouse and Redpanda are not deployed, governed by tight retention windows and row/size caps to respect Neon's 0.5 GB free-tier ceiling.

---

## 2. Control-Plane Entity Relationships (PostgreSQL)

```mermaid
erDiagram
    User ||--o{ OrganizationMembership : "has"
    Organization ||--o{ OrganizationMembership : "includes"
    Organization ||--o{ Project : "owns"
    Organization ||--o{ AuditLog : "records"

    Project ||--o{ ProjectIngestKey : "authenticates via"
    Project ||--o{ Service : "registers"
    Project ||--o{ ServiceDependency : "tracks"
    Project ||--o{ AlertRule : "configures"
    Project ||--o{ NotificationChannel : "delivers to"
    Project ||--o{ Incident : "tracks"
    Project ||--o{ AnomalyFinding : "detects"

    Service ||--o{ ServiceDependency : "source or target"
    Service ||--o{ AlertRule : "optional target"
    Service ||--o{ AnomalyFinding : "exhibits"

    AlertRule }o--o{ NotificationChannel : "notifies"
    AlertRule ||--o{ AlertInstance : "fires"
    Incident }o--o{ AlertInstance : "groups"
    Incident ||--o{ IncidentEvent : "logs timeline"
    Incident ||--o{ RootCauseSuggestion : "ranks"
    AnomalyFinding ||--o{ RootCauseSuggestion : "supports"
```

---

## 3. Core Control-Plane Tables

All control-plane tables use `uuid` primary keys (`UUIDField(primary_key=True, default=uuid.uuid4, editable=False)`), `created_at` (`timestamptz`), and `updated_at` (`timestamptz`).

### Identity & Multi-Tenancy
1. **`accounts_user`**
   - `id` (UUID PK), `email` (unique CITEXT/lowercase), `full_name`, `password` (Argon2/PBKDF2 hash), `is_active`, `created_at`, `last_login`
2. **`tenancy_organization`**
   - `id` (UUID PK), `name`, `slug` (unique), `created_by_id` (FK `User`)
3. **`tenancy_organization_membership`**
   - `id` (UUID PK), `organization_id` (FK `Organization`), `user_id` (FK `User`), `role` (`owner`, `admin`, `member`, `viewer`), `invited_by_id` (nullable FK `User`)
   - Unique constraint: `(organization_id, user_id)`
4. **`tenancy_project`**
   - `id` (UUID PK), `organization_id` (FK `Organization`), `name`, `slug`, `environment` (`production`, `staging`, `demo`, `development`), `retention_hours` (int, bounded for demo)
   - Unique constraint: `(organization_id, slug)`
5. **`tenancy_project_ingest_key`**
   - `id` (UUID PK), `project_id` (FK `Project`), `name`, `key_prefix` (varchar 16, indexed), `key_hash` (SHA-256 hex, unique), `is_active` (bool), `last_used_at` (nullable), `revoked_at` (nullable), `created_by_id` (FK `User`)

### Service Catalog & Topology
6. **`catalog_service`**
   - `id` (UUID PK), `project_id` (FK `Project`), `name` (OTel `service.name`), `environment`, `owner_team`, `tier`, `health_status` (`healthy`, `degraded`, `critical`, `unknown`), `last_seen_at`
   - Unique constraint: `(project_id, name, environment)`
7. **`catalog_service_dependency`**
   - `id` (UUID PK), `project_id` (FK `Project`), `source_service_id` (FK `Service`), `target_service_id` (FK `Service`), `protocol` (`http`, `grpc`, `db`, `messaging`), `last_seen_at`
   - Unique constraint: `(project_id, source_service_id, target_service_id, protocol)`

### Alerting, Incidents & Intelligence
8. **`alerts_notification_channel`**
   - `id` (UUID PK), `project_id` (FK `Project`), `name`, `channel_type` (`webhook`, `email_log`), `config_encrypted_or_json` (webhook URL validated, no secrets logged), `is_enabled`
9. **`alerts_alert_rule`**
   - `id` (UUID PK), `project_id` (FK `Project`), `service_id` (nullable FK `Service`), `name`, `metric_type` (`error_rate`, `p95_latency_ms`, `p99_latency_ms`, `rps_drop`), `operator` (`gt`, `lt`), `threshold` (float), `window_minutes` (int), `cooldown_minutes` (int), `severity` (`critical`, `high`, `medium`, `low`), `is_enabled`
10. **`alerts_alert_instance`**
    - `id` (UUID PK), `project_id` (FK `Project`), `rule_id` (FK `AlertRule`), `service_id` (nullable FK `Service`), `status` (`firing`, `resolved`), `observed_value` (float), `fired_at`, `resolved_at`, `fingerprint` (varchar, indexed for deduplication)
11. **`incidents_incident`**
    - `id` (UUID PK), `project_id` (FK `Project`), `primary_service_id` (nullable FK `Service`), `title`, `summary`, `severity`, `status` (`open`, `acknowledged`, `mitigated`, `resolved`), `assigned_to_id` (nullable FK `User`), `opened_at`, `resolved_at`
12. **`incidents_incident_event`**
    - `id` (UUID PK), `incident_id` (FK `Incident`), `actor_id` (nullable FK `User`), `event_type` (`opened`, `alert_linked`, `acknowledged`, `mitigated`, `note_added`, `resolved`, `rca_generated`), `message`, `metadata_json`, `created_at`
13. **`incidents_incident_alert_link`**
    - `id` (UUID PK), `incident_id` (FK `Incident`), `alert_instance_id` (FK `AlertInstance`)
    - Unique constraint: `(incident_id, alert_instance_id)`
14. **`intelligence_anomaly_finding`**
    - `id` (UUID PK), `project_id` (FK `Project`), `service_id` (FK `Service`), `metric_name`, `window_start`, `window_end`, `baseline_mean` (float), `baseline_std` (float), `observed_value` (float), `z_score` (float), `severity`, `created_at`
15. **`intelligence_root_cause_suggestion`**
    - `id` (UUID PK), `project_id` (FK `Project`), `incident_id` (nullable FK `Incident`), `service_id` (FK `Service`), `confidence_score` (float 0..1), `summary`, `evidence_json` (explicit trace IDs, upstream/downstream error rates, log excerpts, anomaly IDs), `created_at`

### Audit Trail
16. **`audit_audit_log`**
    - `id` (UUID PK), `organization_id` (FK `Organization`), `project_id` (nullable FK `Project`), `actor_user_id` (nullable FK `User`), `action` (e.g. `ingest_key.created`, `alert_rule.updated`, `incident.resolved`), `resource_type`, `resource_id` (UUID), `metadata_json`, `ip_address`, `created_at`

---

## 4. Bounded PostgreSQL Demo Telemetry Tables (Initial Hosted Mode)

When running without ClickHouse (free-tier hosted demo), telemetry is stored in a dedicated schema/app (`telemetry_pg_*`) behind the `TelemetryReader`/`TelemetryWriter` abstraction:

1. **`telemetry_pg_metric_1m`**: `(id BigAutoField, project_id UUID, service_name, bucket_ts timestamptz, request_count int, error_count int, latency_p50_ms float, latency_p95_ms float, latency_p99_ms float)`
   - Unique index on `(project_id, service_name, bucket_ts)` for idempotent upserts.
2. **`telemetry_pg_span`**: `(id BigAutoField, project_id UUID, trace_id varchar(32), span_id varchar(16), parent_span_id varchar(16), service_name, span_name, span_kind, status_code, start_time timestamptz, duration_ms float, attributes_json jsonb)`
   - Unique index on `(project_id, trace_id, span_id)` for idempotent ingestion.
   - Index on `(project_id, service_name, start_time DESC)`.
3. **`telemetry_pg_log`**: `(id BigAutoField, project_id UUID, timestamp timestamptz, service_name, severity_text, body text, trace_id varchar(32), span_id varchar(16), attributes_json jsonb, dedup_hash varchar(64))`
   - Unique index on `(project_id, dedup_hash)` for at-least-once idempotency.
   - Index on `(project_id, trace_id)` and `(project_id, service_name, timestamp DESC)`.

### Free-Tier Storage Guardrails
- Retention pruning runs periodically to delete telemetry rows older than `project.retention_hours` (default `6` hours in hosted demo) and caps per-project span/log rows so Neon stays well below its 0.5 GB limit.

---

## 5. ClickHouse Target Schema (Local Full Stack & Scale-Out)

In the full pipeline (`telemetry/clickhouse/init.sql`), high-volume tables use `ReplacingMergeTree` / `MergeTree` partitioned daily (`PARTITION BY toYYYYMMDD(timestamp)`), ordered by `(project_id, service_name, timestamp)` with native `TTL timestamp + INTERVAL 7 DAY DELETE` (configurable), eliminating manual Postgres vacuum pressure.
