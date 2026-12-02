# MeshOps

MeshOps is a developer-focused observability and incident-management SaaS platform built around OpenTelemetry (metrics, logs, and distributed traces), service dependency topology, alerting, incident workflows, statistical anomaly detection, and evidence-based root-cause suggestions.

## Current Project Status

- **Phase 0 (Architecture & Technical Planning):** Complete (`docs/architecture/` and `docs/decisions/`).
- **Phase 1 (Repository Foundation):** Monorepo layout, local Docker Compose PostgreSQL, Django REST API skeleton (`/health/`, `/api/v1/`), React + TypeScript + Vite application shell, and GitHub Actions CI.

## Technology Stack

- **Frontend (`apps/web`):** React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, Apache ECharts, React Flow, React Hook Form, Zod, Vitest, React Testing Library, ESLint, Prettier.
- **Backend (`apps/api`):** Python, Django, Django REST Framework, django-cors-headers, psycopg (PostgreSQL), pytest, pytest-django, Ruff.
- **Database (Local):** PostgreSQL 16 via Docker Compose.
- **CI:** GitHub Actions (`.github/workflows/ci.yml`).

## Repository Structure

```text
meshops/
├── apps/
│   ├── web/                # React + TypeScript + Vite SPA
│   ├── api/                # Django + DRF modular control plane
│   ├── workers/            # Telemetry consumers & background workers (upcoming phases)
│   └── demo-services/      # E-commerce demo services (upcoming phases)
├── infrastructure/
│   ├── docker/             # Service Dockerfiles & container configs (upcoming phases)
│   └── caddy/              # Reverse proxy configuration (upcoming phases)
├── docs/
│   ├── architecture/       # Phase 0 system, DB, security, telemetry, deployment docs
│   └── decisions/          # Architecture Decision Records (ADRs)
├── tests/                  # Cross-service integration & E2E suites (upcoming phases)
├── deploy/                 # Hosting deployment specs (upcoming phases)
├── scripts/                # Local dev & maintenance scripts
├── .github/workflows/      # GitHub Actions CI workflows
├── docker-compose.yml      # Local PostgreSQL 16 service
├── .env.example            # Root environment template
├── .gitignore
├── Makefile
└── README.md
```

> **Note on Phase 0 Docs:** Phase 0 architecture documents referenced `backend/`, `frontend/`, `telemetry/`, `demo/`, and `infra/`. Phase 1 formalizes the monorepo paths as `apps/api/`, `apps/web/`, `apps/workers/`, `apps/demo-services/`, and `infrastructure/` while keeping Phase 0 architectural boundaries unchanged.

## Prerequisites

- **Git**
- **Node.js** 20+ (tested with v22) and **npm**
- **Python** 3.12+ (tested with 3.14)
- **Docker** & **Docker Compose** v2+

## Windows + WSL2 Setup Instructions

1. Install **WSL2** (`wsl --install`) with Ubuntu and **Docker Desktop** with the WSL2 backend enabled.
2. Clone or open the repository inside a clean directory.
3. Note on port `5432`: If PostgreSQL is already installed natively on Windows, port `5432` may already be bound. Set `POSTGRES_HOST_PORT=5433` and `POSTGRES_PORT=5433` in your `.env` file so Docker Compose PostgreSQL does not conflict with the host service.
4. For Linux/WSL2 shells, you can use the `Makefile` targets directly (`make db-up`, `make api-migrate`, etc.). In Windows PowerShell, run the `docker compose`, `python`, and `npm` commands shown below.

## Environment Configuration

1. Copy the root environment template:

```bash
cp .env.example .env
```

2. Optionally copy app-specific templates if running apps independently:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

3. Update `POSTGRES_PASSWORD` and `DJANGO_SECRET_KEY` in `.env` with local development values. **Never commit `.env` files or real credentials.**

## Local Docker Setup (PostgreSQL 16)

Start PostgreSQL and verify it reports healthy:

```bash
docker compose up -d postgres
docker compose ps
```

Stop PostgreSQL (data persists in the `meshops_postgres_data` named volume):

```bash
docker compose down
```

## Backend Startup (`apps/api`)

Create and activate a virtual environment, install dependencies, migrate, and start Django:

```bash
cd apps/api
python -m venv .venv
```

Activate the virtual environment:
- **Linux/WSL2/macOS:** `source .venv/bin/activate`
- **Windows PowerShell:** `.\.venv\Scripts\Activate.ps1`

Install dependencies and run:

```bash
pip install -e ".[dev]"
python manage.py check
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
```

Verify endpoints:
- `GET http://127.0.0.1:8000/health/` -> `{"status":"ok","database":"ok"}`
- `GET http://127.0.0.1:8000/api/v1/` -> `{"service":"meshops-api","version":"v1","status":"ok"}`

## Frontend Startup (`apps/web`)

```bash
cd apps/web
npm ci
npm run dev
```

Open `http://localhost:5173`.

## Testing & Verification Commands

### Backend (`apps/api`)
```bash
cd apps/api
ruff check .
ruff format --check .
python manage.py check
pytest
```

### Frontend (`apps/web`)
```bash
cd apps/web
npm run lint
npm run typecheck
npm test
npm run build
```
