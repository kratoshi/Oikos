# Oikos

Oikos is a church first-timer integration and cell group management system.

## Phase 0 quick start

The only host requirement for the complete stack is Docker with Docker Compose:

```sh
docker compose up --build
```

Once all services are healthy:

- Frontend: <http://localhost:3000>
- Frontend health diagnostic: <http://localhost:3000/debug/health>
- Backend health API: <http://localhost:8000/api/health/>

The checked-in development defaults are safe only for local use. Copy `.env.example` to `.env` and replace secrets before deploying outside a local machine.

## Backend development

Backend dependencies and commands are managed exclusively with `uv`:

```sh
cd oikos_backend
uv sync
uv run python manage.py migrate
uv run python manage.py runserver
```

Run backend tests with:

```sh
uv run pytest
```

When dependencies change, update and commit both `pyproject.toml` and `uv.lock`.

Create the initial Oikos administrator by passing the required credentials directly:

```sh
uv run python manage.py seed_admin \
  --username admin \
  --email admin@example.com \
  --password 'replace-with-a-strong-admin-password'
```

Run the command manually after the database is available. Repeated runs do not
reset the existing administrator or create duplicates.

## Frontend development

```sh
cd oikos_frontend
npm install
npm run dev
```

Vite proxies `/api` requests to the backend at `http://localhost:8000` during local development.

Run frontend tests with:

```sh
npm test
```

Every backend and frontend behavior added in a build chunk must include automated tests before that chunk is marked complete.

## Project documentation

- [MVP build plan](docs/Oikos_MVP_Build_Plan.md)
- [MVP build checklist](docs/Oikos_MVP_Build_Checklist.md)
