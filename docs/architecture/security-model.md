# Security & Multi-Tenant Authorization Model

## 1. Security Principles

1. **Zero trust of client-supplied tenant identifiers:** Every request's `org_id` and `project_id` must be verified against the authenticated actor's membership or ingest key binding on the backend.
2. **No hardcoded secrets:** All signing keys, database credentials, Redis URLs, and webhook signing secrets come from environment variables (`os.environ`). `.env` files are gitignored; only `.env.example` with placeholders is committed.
3. **UUIDs for external resources:** Prevents sequential ID enumeration (`.../projects/1`, `.../incidents/2`).
4. **Least privilege:** Separate human RBAC roles from machine-only `ProjectIngestKey` tokens.

---

## 2. Authentication Mechanisms

### Human Users (Control Plane API & UI)
- **Password storage:** Django's Argon2 (preferred) or PBKDF2-SHA256 password hasher.
- **Access tokens:** Short-lived JWT (e.g., 15 minutes) sent via `Authorization: Bearer <token>`, stored in memory on the React client (not `localStorage`).
- **Refresh tokens:** Longer-lived JWT (e.g., 7 days) stored in an `HttpOnly`, `Secure` (in HTTPS environments), `SameSite=Lax` cookie scoped to `/api/v1/auth/`, with token rotation and blacklisting on logout/reuse detection.
- **CSRF protection:** Cookie-based refresh/logout endpoints enforce `SameSite` + origin check / CSRF token validation.

### Telemetry Producers (Data Plane Ingestion)
- **Ingest Keys (`ProjectIngestKey`):**
  - Format: `mo_ingest_<8-char-prefix>_<32-char-random>`
  - Only the prefix (`key_prefix`) and `SHA-256(full_key)` (`key_hash`) are stored in PostgreSQL.
  - Plaintext secret is returned **exactly once** upon creation.
  - Producers authenticate OTLP requests via `Authorization: Bearer <ingest_key>` or `X-MeshOps-Ingest-Key: <ingest_key>`.
  - An ingest key grants **write-only telemetry ingestion** for its single bound `Project`—it cannot read data, list users, or mutate control-plane resources.

---

## 3. Organization, Project & Service Ownership

- **Organization:** Top-level billing/tenant boundary owning `OrganizationMembership` records and `Project`s.
- **Project:** Operational environment boundary (e.g., `ecommerce-demo-prod`) owning `ProjectIngestKey`s, discovered `Service`s, `AlertRule`s, `Incident`s, and telemetry partitions.
- **Service:** Logical application component discovered automatically from telemetry (`service.name`) or pre-registered, owned by a `Project` with optional `owner_team` metadata.

---

## 4. RBAC Permission Matrix

| Capability | Owner | Admin | Member | Viewer |
| :--- | :---: | :---: | :---: | :---: |
| View dashboards, metrics, traces, logs, topology | Yes | Yes | Yes | Yes |
| View incidents, alerts, RCA suggestions | Yes | Yes | Yes | Yes |
| Acknowledge, mitigate, resolve, comment on incidents | Yes | Yes | Yes | No |
| Create / edit / disable alert rules & channels | Yes | Yes | Yes | No |
| Create / revoke `ProjectIngestKey` | Yes | Yes | No | No |
| Create / delete `Project` | Yes | Yes | No | No |
| Invite / remove members, change roles | Yes | Yes | No* | No |
| Delete `Organization` or transfer ownership | Yes | No | No | No |
| View `AuditLog` | Yes | Yes | No | No |

*\*Only `owner` can promote/demote another `owner` or remove an `owner`.*

---

## 5. Backend Multi-Tenant Enforcement

1. **DRF Permission Classes:**
   - `IsOrganizationMember`: Resolves `org_id` from URL kwargs (or from `project_id -> project.organization_id`), verifies an active `OrganizationMembership` for `request.user`, and attaches `request.tenant_context` (`organization`, `membership`, optional `project`).
   - `HasOrganizationRole(allowed_roles)`: Checks `membership.role in allowed_roles`.
2. **Scoped Querysets:**
   - All service/repository queries require `project_id` (and verify `service.project_id == project.id`, `incident.project_id == project.id`, etc.) so passing a foreign UUID returns `404 Not Found` rather than leaking existence across tenants.
3. **Telemetry Ingestion Isolation:**
   - The OTel ingestion pipeline extracts the `ProjectIngestKey`, resolves `project_id` server-side, and **overwrites/sets** `meshops.project_id` on every ingested metric, span, and log. Client-provided `project_id` attributes are never trusted.
4. **ClickHouse / SQL Query Safety:**
   - All telemetry read queries use parameterized queries with mandatory `project_id = %(project_id)s` predicates—never string interpolation from user input.

---

## 6. Security Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Log injection / XSS in log viewer** | React escapes rendered text by default; never use `dangerouslySetInnerHTML` for log bodies or span attributes |
| **PII or secrets accidentally logged by monitored apps** | Document OTel Collector `attributes`/`transform` processor redaction rules; strip `authorization`/`cookie`/`password` keys before storage |
| **SSRF via Alert Notification Webhooks** | Validate webhook URLs (`https://` only in prod), block loopback/private CIDR ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`) before dispatching outbound HTTP |
| **Ingest flooding / DoS** | Enforce payload size limits, per-ingest-key rate limiting, and bounded time-range limits on query endpoints |
| **Audit tampering** | `AuditLog` exposes read-only API endpoints; no update/delete endpoints exist |
