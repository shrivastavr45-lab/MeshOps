.PHONY: db-up db-down db-logs api-migrate api-run api-test api-lint api-check web-dev web-build web-test web-lint

db-up:
	docker compose up -d postgres

db-down:
	docker compose down

db-logs:
	docker compose logs -f postgres

api-migrate:
	cd apps/api && .venv/bin/python manage.py migrate

api-run:
	cd apps/api && .venv/bin/python manage.py runserver 0.0.0.0:8000

api-check:
	cd apps/api && .venv/bin/python manage.py check

api-test:
	cd apps/api && .venv/bin/pytest

api-lint:
	cd apps/api && .venv/bin/ruff check . && .venv/bin/ruff format --check .

web-dev:
	cd apps/web && npm run dev

web-build:
	cd apps/web && npm run build

web-test:
	cd apps/web && npm test

web-lint:
	cd apps/web && npm run lint && npm run typecheck
