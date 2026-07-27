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

### Invitation email

Oikos uses Google SMTP through Django's standard email backend. Use a dedicated
Google mailbox, enable 2-Step Verification, generate a Google App Password, and
add the SMTP settings to `oikos_backend/.env`:

```sh
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_HOST_USER=oikos.church@gmail.com
EMAIL_HOST_PASSWORD=replace-with-a-google-app-password
EMAIL_USE_TLS=true
DEFAULT_FROM_EMAIL=Oikos Church <oikos.church@gmail.com>
FRONTEND_URL=http://localhost:3000
```

Use the 16-character App Password only; never put the mailbox's normal password
in Oikos. When `EMAIL_HOST_PASSWORD` is empty and no explicit `EMAIL_BACKEND` is
set, Django prints invitation emails to the backend console instead of
contacting Google.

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
