# Frontend Architecture (React + TypeScript)

## 1. Technology Stack

- **Core:** React 18+, TypeScript (strict mode), Vite
- **Styling & Components:** Tailwind CSS + `shadcn/ui` (Radix primitives, accessible & composable)
- **Routing:** React Router v6+
- **Server State:** TanStack Query (caching, background refetch, pagination, optimistic updates)
- **Visualizations:**
  - **Apache ECharts:** Time-series metrics (RPS, error rate, P50/P95/P99 latency), synchronized hover tooltips, anomaly threshold overlays.
  - **React Flow:** Interactive service dependency topology graph with custom service health nodes and error-weighted directed edges.
- **Forms & Validation:** React Hook Form + Zod
- **Testing:** Vitest + React Testing Library (unit/component), Playwright (end-to-end)

---

## 2. Feature-Sliced Directory Structure

```text
frontend/src/
├── app/
│   ├── App.tsx                     # Root providers (QueryClient, Auth, Theme, Router)
│   ├── router.tsx                  # Route tree + protected route guards
│   └── layouts/
│       ├── AuthLayout.tsx
│       └── WorkspaceLayout.tsx     # Sidebar, org/project switcher, global time-range picker
├── shared/
│   ├── api/
│   │   ├── client.ts               # Fetch/Axios wrapper with JWT injection & 401 refresh lock
│   │   ├── errors.ts               # Typed API error envelope parser
│   │   └── websocket.ts            # Reconnecting WS client pushing invalidations to QueryClient
│   ├── components/                 # shadcn/ui primitives + shared TimeRangePicker, StatusBadge, EmptyState
│   ├── hooks/                      # useTimeRangeParams, useDebounce, useProjectContext
│   └── types/                      # Shared domain types (UUID, ApiError, PaginatedResponse)
└── features/
    ├── auth/                       # Login, Register, token refresh flow
    ├── tenancy/                    # Org switcher, project creation, team RBAC, ingest keys
    ├── overview/                   # Project service health table, active incident banner, SLI summary
    ├── metrics/                    # ECharts dashboards (RPS, Error %, P50/P95/P99, anomaly bands)
    ├── traces/                     # Trace search, span waterfall timeline, span attribute inspector
    ├── logs/                       # Log search, severity/service facets, trace_id jump links
    ├── topology/                   # React Flow service dependency graph + side detail drawer
    ├── alerts/                     # Alert rule builder (RHF + Zod), notification channels
    ├── incidents/                  # Incident list, detail timeline, status transitions, evidence-based RCA panel
    └── demo-controls/              # Optional demo mode panel to trigger controlled fault scenarios
```

---

## 3. Routing & Navigation Map

- `/login`, `/register` — Public authentication pages.
- `/orgs` — Organization & project onboarding when user has no active workspace.
- `/projects/:projectId/overview` — Service health summary + active alerts/incidents.
- `/projects/:projectId/services/:serviceId` — Service detail view (Metrics ECharts, recent error traces, service logs, anomalies).
- `/projects/:projectId/topology` — Interactive React Flow dependency graph.
- `/projects/:projectId/traces` — Trace explorer; `/projects/:projectId/traces/:traceId` — Waterfall view.
- `/projects/:projectId/logs` — Structured log search with trace correlation drawer.
- `/projects/:projectId/alerts` — Alert rules & notification channels.
- `/projects/:projectId/incidents` — Incident queue; `/projects/:projectId/incidents/:incidentId` — Timeline & RCA evidence view.
- `/projects/:projectId/settings` — Project metadata, ingest keys, members & roles.

---

## 4. State Management Strategy

| State Kind | Owner | Rationale |
| :--- | :--- | :--- |
| **Server / Remote Data** | TanStack Query | Automatic deduplication, stale-while-revalidate, scoped cache keys `['project', projectId, 'metrics', serviceId, from, to]` |
| **Time Window & Filters** | React Router URL Search Params | Enables shareable deep links (`?from=1h&service=payment-service&severity=ERROR`) across traces, logs, and metrics |
| **Forms** | React Hook Form + Zod | Schema-first validation matching backend DRF contracts, minimal re-renders |
| **Auth Session** | Lightweight React Context + in-memory access token | Avoids storing long-lived access tokens in `localStorage`; relies on `HttpOnly` refresh cookie |
| **Realtime Events** | WebSocket subscription hook | Updates/invalidates specific TanStack Query keys (`incidents`, `alerts`, `services`) on server push |

---

## 5. Key Visualization Designs

### Apache ECharts (Metrics & Anomalies)
- Reusable `<MetricChart />` wrapper handling responsive resizing (`ResizeObserver`), dark/light theme tokens, loading/empty states, and synchronized `echarts.connect()` groups so hovering a timestamp on the RPS chart highlights the exact timestamp on Error Rate and Latency P50/P95/P99 charts.
- Statistical anomaly windows rendered as shaded `markArea` bands with hover annotations explaining the baseline deviation (e.g., Z-score and expected vs. observed value).

### Distributed Trace Waterfall
- Custom lightweight SVG/Flex waterfall component (faster and simpler to customize than heavy external Gantt libraries):
  - Displays hierarchical span tree indented by parent-child relationships.
  - Horizontal bar scaled to root trace duration (`start_offset_ms`, `duration_ms`), color-coded by service and highlighted in red on `status = ERROR`.
  - Clicking a span opens an inspector tab showing span attributes, exception events, and **correlated logs** filtered by `(trace_id, span_id)`.

### React Flow Service Topology
- Custom `ServiceNode` showing service name, health status indicator, RPS, error rate %, and P95 latency.
- Custom `DependencyEdge` displaying call rate and coloring edges amber/red when downstream call error rate exceeds thresholds.
- Layout computed deterministically with `dagre` (or lightweight topological layering) so the graph remains readable as services are added.

---

## 6. Testing Strategy

1. **Vitest + React Testing Library:**
   - API error parser, URL time-range hooks, RBAC UI guards, Zod form schemas, trace waterfall duration/nesting calculations.
2. **Playwright E2E:**
   - Auth flow + org/project creation.
   - Navigating from an open Incident -> Evidence-based RCA -> linked Trace Waterfall -> correlated Logs.
   - Creating and toggling an Alert Rule.
