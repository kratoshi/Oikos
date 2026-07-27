# Oikos — First Timer Management & Integration System
## Phased MVP Build Plan

**Stack:** Django (DRF) backend · `uv` backend dependency management · Vite + React frontend · PostgreSQL · Docker / docker-compose
**Target:** Working prototype deployable to a single church campus, demoable end-to-end (first-timer capture → follow-up → cell group integration → reporting)

---

## 0. Confirmed MVP Scope

The following decisions are confirmed for the MVP:

- **Single church/campus per deployment** (no multi-tenancy in MVP — can be added later as a Phase 2+ hardening item)
- **Roles and hierarchy:**
  - **Admin** — full system access. The bootstrap Admin is created only through the `seed_admin` management command; no API or ordinary admin form may create or invite another Admin. The Admin invites all other platform roles through the protected invitation API.
  - **Coordinator** (Kay's role) — created by an Admin invitation; has full access to Cell Group ministry, creates cell groups, invites Area Leaders and Cell Leaders, assigns/revokes Area Leaders and Cell Leaders for any cell, and sees church-wide reports
  - **Membership Lead** — sits outside the cell-ministry hierarchy; manages first-timers and their pipeline progress, can invite Call Centre Members, and has read-only access to basic Cell Group information for assignment, but does not administer cell groups, rosters, or leadership assignments. After a first-timer is assigned to a cell, the Membership Lead retains read-only access to that person's cell activity (attendance, status, and welfare check-ins) through the next four submitted meetings for that cell. This access is person-scoped and does not grant access to the rest of the cell roster.
  - **Call Centre Member** — invited only by an Admin or Membership Lead and uses the same invitation acceptance/profile/login flow as every other non-Admin account. Assists the Membership Lead by viewing the full first-timer pipeline, adding follow-up notes, moving ordinary pipeline stages, reading basic Cell Group information, and assigning/reassigning first-timers to cells. They cannot mark a person Integrated, invite users, administer Cell Groups/rosters/leadership, or view broader cell activity and reporting.
  - **Area Leader** — assigned one or more Cell Groups by a Coordinator; has Coordinator-equivalent read/report access, but scoped only to their supervised cells; can revoke and reassign the Cell Leader for any cell under them. Within every supervised cell, they can perform every action available to that cell's Cell Leader, including roster management, attendance, and welfare check-ins. They can view assigned first-timers and append follow-up notes across those cells, but cannot move pipeline stages. An Area Leader may also be recorded as the Cell Leader only for a cell they supervise, but their operational access no longer depends on personally holding that Cell Leader assignment.
  - **Cell Leader** — may lead one or more cells and manages the roster, attendance, and check-ins for every cell they lead. They can view first-timers assigned to those cells and append follow-up notes, but cannot move pipeline stages.
- **Core entities:** User Invitation, First Timer, Cell Group, Cell Member, Cell Membership, Follow-Up Record, Attendance Record, Care Check-In, Notification
- **Invitation-based onboarding:** all non-Admin platform accounts are created by accepting a single-use email invitation. Admin may invite any non-Admin role; Coordinator may invite Area Leaders or Cell Leaders only; Membership Lead may invite Call Centre Members only. Admin sees and manages all invitations, Coordinator sees and manages every Area/Cell Leader invitation, and Membership Lead sees and manages every Call Centre Member invitation regardless of who created it. Invitees complete their own name, username, and password, while the invited email address and role remain fixed. Invitations expire after 7 days and may be resent or revoked while pending.
- **Terminology:** "Cell Group" is used throughout in place of the generic "Small Group" to match how the church refers to it
- **Follow-up pipeline stages:** New → Contacted → Visited/Called → Assigned to Cell → Integrated → Inactive/Lost
- **Overdue follow-up:** a record is overdue once it has spent 7 full days in either the `New` or `Contacted` stage. Stage age is measured from the time the record entered its current stage, not from the last note or unrelated edit.
- **First Timer → Member conversion:** once a `FollowUpRecord` reaches `Integrated`, that person is treated as a regular Cell Member going forward — no longer surfaced as a "First Timer" in cell-facing UI or ongoing member reporting. The original FirstTimer/FollowUp record is retained for historical pipeline analytics only, not shown in day-to-day cell views.
- **First-timer retention:** an assigned first-timer is considered retained once they are recorded present at a minimum of 50% of any four consecutive, chronologically submitted cell meetings after assignment. Every submitted regular, special, or makeup meeting counts independently. Until a qualifying rolling four-meeting window exists, the person remains not retained; once achieved, retention is permanent for that assignment epoch. Reassigning the first-timer to another cell starts a new retention window, while the previous cell's meeting history remains preserved and visible to the new cell ministry leadership.
- **Member status states:** Active → At-Risk (3 consecutive submitted absence records) → Critical (6 consecutive submitted absence records). Only explicitly submitted absence records count; a week or meeting with no submitted attendance record is not inferred as an absence. Any recorded presence resets a member back to Active.
- **Inactive members:** inactive members remain on their cell roster and retain their history so that leaders can reactivate them later.
- **Status-change alerts:** whenever a Cell Member's status changes to At-Risk or Critical, the Cell Leader, the Area Leader assigned to that cell, and all Coordinators/Admins are alerted (in-app + email) so follow-up can happen quickly. If one user is both Cell Leader and Area Leader for that cell, they receive one deduplicated notification/email, not two.
- **Leadership revocation/reassignment:** a Coordinator can revoke and reassign the leader of any Cell Group or Area Leader assignment; an Area Leader can revoke and reassign the Cell Leader only for cells assigned to them. Revoking means unlinking that user from that cell/area, not deleting their account or removing access to other cells they still lead. If an Area Leader also leads a cell, changing that cell's Area Leader is blocked until a compatible Cell Leader is assigned, preserving the supervision invariant.
- **Area Leader cell expansion and transfers:** an Area Leader may create a new Cell Group only under their own supervision and must select its Cell Leader during creation; they may select themselves or an eligible Cell Leader. They may bulk-transfer existing members and assigned first-timers only between cells they supervise. Each person has one current cell membership; previous assignment, attendance, and care history remains attached to its original cell context. Transferring a first-timer restarts retention and notifies the new cell's leaders.
- **Cell capacity:** capacity is advisory in the MVP. The API/UI warns when an assignment or transfer reaches or exceeds capacity but never blocks the operation.
- **Integration authority:** only Admin, Coordinator, and Membership Lead may mark a linked active first-timer as Integrated. Call Centre Members, Cell Leaders, and Area Leaders cannot perform this transition.
- **"Offline check-in" clarified:** this is a pastoral welfare check — a Cell Leader (or Coordinator) reaching out to a member by call/visit/other means outside the weekly meeting, logged into the system afterward. It is not an app-offline-mode feature; no offline-sync architecture is required for MVP.
- **First Timers are tracked identically to existing cell members** once assigned to a cell — same attendance, status, and check-in logic applies to both, until Integrated (see conversion rule above).
- **Notifications:** MVP ships with in-app + email only. SMS/WhatsApp integration is explicitly a post-MVP stretch phase (Phase 6) since it introduces third-party cost/API dependencies.
- **Public usher intake:** the MVP includes a public-facing, mobile-friendly page that ushers can use to submit first-timer details without registering or logging in. `POST /api/firsttimers/` is unauthenticated (`AllowAny`) and create-only for this purpose. "Unrestricted" means no account or authentication is required; server-side field validation and lightweight abuse protection still apply. All list, detail, follow-up, and reporting operations remain protected, and the public API never exposes existing first-timer data.

---

## Phase 0 — Project Foundation & Infrastructure

Nothing product-related gets built until this phase is green. This phase exists so every later chunk has a working, containerized, runnable skeleton to build into.

### Backend chunk 0.1 — Django project scaffold
**Work:**
- Initialize Django project (`oikos_backend`) with DRF, `django-environ` for config, `psycopg2` for Postgres
- Use `uv` as the sole backend Python dependency manager and command runner; define dependencies in `pyproject.toml` and commit the generated `uv.lock`
- App structure: `accounts`, `firsttimers`, `cellgroups`, `followup`, `core` (shared models/utils)
- Configure settings split: `settings/base.py`, `settings/dev.py`, `settings/prod.py`
- Health check endpoint: `GET /api/health/` → `{"status": "ok"}`

**Acceptance criteria:**
- `uv sync` installs the locked backend environment without errors
- `uv run python manage.py runserver` boots with no errors
- `/api/health/` returns 200 with expected payload
- Automated backend tests verify the health response and configured CORS behavior
- Apps are registered and migrate cleanly (`uv run python manage.py makemigrations` + `uv run python manage.py migrate` run with zero errors on an empty DB)

**Gate:** ✅ Required before any backend chunk in Phase 1 starts.

### Backend chunk 0.2 — Dockerization (backend)
**Work:**
- `Dockerfile` for Django app (multi-stage: install locked dependencies with `uv sync --frozen` → slim runtime)
- `docker-compose.yml` with services: `backend`, `db` (Postgres 15), `redis` (reserved for later Celery use, not required to be active in MVP)
- `.env.example` documenting all required env vars
- Entrypoint script running migrations automatically on container start

**Acceptance criteria:**
- `docker compose up` brings up backend + db with no manual steps
- Backend container connects to Postgres container successfully
- The container build uses the committed `uv.lock` and fails rather than silently resolving dependency versions that differ from the lockfile
- `/api/health/` reachable from host machine through the container

**Gate:** ✅ Required before backend chunk 1.1 starts.

### Frontend chunk 0.1 — Vite project scaffold
**Work:**
- Initialize Vite + React + TypeScript project (`oikos_frontend`)
- Install: React Router, TanStack Query (for API state), Axios, a component/styling approach (Tailwind recommended for speed)
- Folder structure: `src/pages`, `src/components`, `src/api`, `src/hooks`, `src/context`
- Base API client (`src/api/client.ts`) reading backend URL from `import.meta.env.VITE_API_URL`
- Placeholder routed pages: `/login`, `/dashboard` (empty shells)

**Acceptance criteria:**
- `npm run dev` boots, `/login` and `/dashboard` render placeholder content
- API client successfully calls backend `/api/health/` and displays result on a debug page
- Frontend tests verify the placeholder routes, health API client, and rendered health success/error states

**Gate:** ✅ Required before any frontend chunk in Phase 1 starts.

### Frontend chunk 0.2 — Dockerization (frontend)
**Work:**
- `Dockerfile` for frontend (build stage with Node → serve stage with Nginx, or `vite preview` for simplicity in MVP)
- Add `frontend` service to root `docker-compose.yml`
- Nginx config (if used) proxies `/api/*` to backend service

**Acceptance criteria:**
- `docker compose up` brings up backend + db + frontend together
- Full stack reachable from a single `docker compose up` with no host-level dependency beyond Docker itself

**Gate:** ✅ Required before Phase 1 is considered "environment-ready." This is the milestone where a new developer should be able to clone the repo and run one command to get a working stack.

---

## Phase 1 — Auth & User Roles

### Backend chunk 1.1 — User model & roles
**Work:**
- Extend Django's `AbstractUser` while retaining username/password login; require a unique email address for future notification delivery
- Add a required `role` field (`admin`, `coordinator`, `membership_lead`, `call_centre_member`, `area_leader`, `cell_leader`) with form/model choices and a database check constraint
- Use a custom user manager that requires email and role for ordinary users and assigns the `admin` role to superusers
- Keep the Oikos `admin` business role separate from Django's `is_staff`/`is_superuser` privileges; only the seeded initial administrator receives all three automatically
- Migration + customized Django admin registration for user search, display, filtering, and account maintenance; ordinary user onboarding does not bypass the invitation flow
- Add the idempotent, manually invoked `seed_admin` command with required `--username`, `--email`, and `--password` CLI arguments; do not read Admin credentials from environment variables or seed automatically during container startup
- Make `seed_admin` the only supported Admin-creation path. Override and disable Django's built-in `createsuperuser` command, and disable direct user creation in Django admin so all non-Admin accounts must complete the invitation flow; existing accepted accounts remain manageable there. Admin is not an allowed role in invitation/user-creation APIs or ordinary promotion workflows.

**Acceptance criteria:**
- The bootstrap Admin can be created only with `seed_admin`; no API or ordinary Django admin form can create or promote an Admin
- Django admin cannot directly create non-Admin accounts; every normal platform user originates from a valid invitation acceptance
- Email and role are required for platform users, and email is unique
- Role values are enforced by forms/model validation and a database constraint (invalid values are rejected)
- Ordinary users are not silently granted Django staff/superuser privileges; `create_superuser` always produces an Admin-role staff superuser
- The seed command creates exactly one initial administrator, is safe to rerun, never resets an existing password, and rejects conflicting accounts clearly
- Model, manager, Django admin restrictions, database-constraint, and seed-command behavior are covered by automated tests

**Gate:** ✅ Required before 1.2 starts.

### Backend chunk 1.2 — Auth API (JWT)
**Work:**
- Install `djangorestframework-simplejwt`
- Endpoints: `POST /api/auth/login/`, `POST /api/auth/refresh/`, `GET /api/auth/me/`
- Role-level permission classes (custom DRF permissions used across future endpoints):
  - `IsAdmin`
  - `IsCoordinatorOrAdmin`
  - `IsMembershipLeadOrAbove` — Membership Lead, Coordinator, Admin
  - `CanManageInvitations` — Admin, Coordinator, and Membership Lead, with serializer/queryset scope limiting each inviter to the roles they manage
  - `CanManageFirstTimerPipeline` — Call Centre Member, Membership Lead, Coordinator, and Admin; relationship-dependent Assigned/Integrated transitions remain separately enforced
- Implement model-dependent permissions with the models and querysets they protect rather than guessing future relationships in this chunk:
  - `IsAreaLeaderForCell`, `IsLeaderForCell`, and `IsLeaderForAssignedFirstTimer` in Phase 3
  - `CanViewFirstTimerCellActivity` with attendance in Phase 4; enforce the Membership Lead's four-meeting response cap in the cell-activity queryset/serializer, not in a permission predicate alone

**Acceptance criteria:**
- Valid login returns access + refresh token
- `/api/auth/me/` returns correct user + role when authenticated, 401 when not
- Invalid credentials return 400/401 with clear error message
- Invitation and first-timer capabilities are enforced independently: Call Centre Members receive pipeline management but no elevated invitation, cell-administration, or reporting access; inactive and anonymous users receive no protected access

**Gate:** ✅ Required before any protected endpoint in Phase 2+ can be built or tested.

### Frontend chunk 1.1 — Login flow
**Work:**
- Login page wired to `/api/auth/login/`
- Store the JWT access and refresh tokens in `localStorage` for the MVP, attach the access token through the shared API client, and refresh/retry once after an authenticated request returns 401
- Treat `localStorage` token exposure as an accepted MVP security tradeoff: avoid rendering unsanitized HTML or introducing untrusted scripts, clear both tokens whenever refresh fails or the user logs out, and revisit an httpOnly-cookie session design before a higher-risk production rollout
- Auth context/provider wrapping the app; redirect unauthenticated users to `/login`
- Explicitly exempt the public usher intake (`/first-timer-intake`) and invitation acceptance (`/accept-invite`) routes from the authentication redirect

**Acceptance criteria:**
- User can log in with valid credentials and land on `/dashboard`
- Invalid credentials show inline error, no redirect
- Refreshing the page preserves session (until token expiry)
- Logging out clears session and redirects to `/login`
- An unauthenticated visitor can open `/first-timer-intake` and `/accept-invite`; all protected application routes still redirect to `/login`
- Frontend tests cover valid and invalid login, token persistence, session restoration, refresh/retry, refresh failure, protected/public routing, and logout

**Gate:** ✅ Required before any authenticated page in Phase 2+ can be built.

### Frontend chunk 1.2 — Role-based routing shell
**Work:**
- App shell/layout (nav sidebar, header) that adjusts visible menu items by role
- Route guards: Cell Leader cannot access Admin-only routes (redirect or 403 page)
- Area Leaders receive both area-oversight navigation and all Cell Leader actions, scoped to every cell they supervise
- Centralize the role matrix so navigation visibility and route guards use the same rules. Frontend checks are a usability boundary only; every API continues to enforce authorization server-side.
- Area Leader navigation includes Cell Leader work such as attendance because supervision itself grants those actions; no separate `cell_leadership` capability is required

**Acceptance criteria:**
- Logging in as each of the six roles shows correct nav items only
- Manually navigating to a restricted URL as the wrong role shows a 403 page, not a crash
- Automated frontend tests cover the six-role navigation matrix, restricted direct URLs, supervising Area Leader access, responsive navigation, identity display, and logout

**Gate:** ✅ Required before the protected invitation-management UI in frontend chunk 1.3.

### Backend chunk 1.3 — User invitation & onboarding API
**Work:**
- `UserInvitation` model: email, intended role, invited_by, hashed single-use token, status (`pending`/`accepted`/`revoked`/`expired`), created_at, expires_at, accepted_at; default expiry is 7 days
- Protected endpoints:
  - `POST/GET /api/user-invitations/` — create/list invitations within the caller's scope
  - `POST /api/user-invitations/{id}/resend/` — rotate the token, reset the 7-day expiry, and resend while pending
  - `POST /api/user-invitations/{id}/revoke/` — revoke a pending invitation
- Public endpoints:
  - `GET /api/user-invitations/validate/?token=` — return only validity and invited email/role needed by the acceptance page
  - `POST /api/user-invitations/accept/` — accept a valid token and create the active user after profile/password completion
- Role matrix: Admin can invite every non-Admin role; Coordinator can invite Area Leaders or Cell Leaders only; Membership Lead can invite Call Centre Members only; no other role can invite users
- Invitation scope: Admin can list, resend, and revoke every invitation. Coordinator can manage every Area Leader or Cell Leader invitation, and Membership Lead can manage every Call Centre Member invitation, regardless of who created it; neither role sees invitations outside that role scope.
- No general `POST /api/users/` account-creation endpoint and no invitation may use the `admin` role
- Send invitation email synchronously with a link to `/accept-invite`; store only a cryptographic hash of the token. Use Google SMTP through Django's standard email backend in deployed environments, the console backend when no SMTP App Password is configured locally, and the in-memory backend in tests.

**Acceptance criteria:**
- An Admin can invite every non-Admin role, a Coordinator can invite only Area Leaders and Cell Leaders, and a Membership Lead can invite only Call Centre Members
- Attempts to create/invite an Admin through any API are rejected, including forged role values
- Accepting a valid invitation once creates exactly one active user with fixed email/role and invitee-supplied name, username, and password
- Expired, revoked, malformed, tampered, or already-used tokens cannot create an account
- Duplicate pending invitations and emails already belonging to a user are rejected clearly
- Resending invalidates the previous token; revocation and invitation-list scope are enforced server-side
- A Coordinator sees and may resend/revoke all Area Leader and Cell Leader invitations, including invitations created by an Admin or another Coordinator, while higher-role invitations remain outside their scope
- A Membership Lead sees and may resend/revoke all Call Centre Member invitations, including invitations created by an Admin or another Membership Lead, while every other role remains outside their scope
- Invitation email delivery and the full permission/token lifecycle are covered by automated tests

**Gate:** ✅ Required before frontend chunk 1.3 can be integrated.

### Frontend chunk 1.3 — Invitation management & acceptance
**Work:**
- Admin invitation UI supporting Coordinator, Membership Lead, Call Centre Member, Area Leader, and Cell Leader roles
- Coordinator invitation UI supporting Area Leader and Cell Leader roles only
- Membership Lead invitation UI supporting Call Centre Member only
- Scoped pending-invitation list with resend and revoke actions
- Public `/accept-invite` route that validates the token and collects first name, last name, username, and password; email and role display as read-only
- Use a token-free public API client for validation and acceptance so stale local authentication cannot interfere with onboarding
- After successful acceptance, hand the chosen username to the login page while still requiring the invitee to authenticate with their new password
- Explicit states for loading, sent, accepted, invalid, expired, revoked, already-used, duplicate, and email-delivery errors

**Acceptance criteria:**
- Admin, Coordinator, and Membership Lead role selectors contain only the roles each is allowed to invite
- A successful invitation sends email and appears immediately in the caller's scoped list
- Resend and revoke update the UI and invalidate the relevant token as expected
- A valid invitee can complete their profile, set a password, and then log in
- Invalid/expired/revoked/used tokens display a safe explanatory state without exposing other user data
- Invitation management, permission rendering, form validation, token states, and acceptance are covered by frontend tests
- The accepted username is prefilled on login, and backend integration coverage proves the newly accepted credentials can obtain JWT access and refresh tokens

**Gate:** ✅ Phase 1 complete once authentication, role-scoped navigation, invitation management, email delivery, acceptance, and first login are verified end to end. Phase 2 backend and frontend can then proceed in parallel.

---

## Phase 2 — First-Timer Capture & Follow-Up Pipeline

This is the core value proposition of Oikos — build it carefully.

### Backend chunk 2.1 — First Timer & Follow-Up models
**Work:**
- `FirstTimer` model: non-sensitive UUID submission reference, name, phone, email (optional), address (optional), service_date, how_heard (optional), invited_by (optional free-text name), `created_by` (nullable FK to User for authenticated submissions), `intake_source` (`public_usher` / `authenticated_staff`)
- `FollowUpRecord` model: one-to-one link to FirstTimer, `stage` (choices: `new`/`contacted`/`visited_called`/`assigned`/`integrated`/`inactive`, with `visited_called` displayed as "Visited/Called" and `inactive` displayed as "Inactive/Lost"), `stage_changed_at`, `created_at`, `updated_at`
- `FollowUpNote` model (separate from FollowUpRecord): timestamped notes tied to a follow-up record, authored by a user — gives a proper activity timeline instead of one overwritable notes field
- A first-timer is assigned to a Cell Group, not to an individual follow-up owner. That relationship is introduced through `CellMember` in Phase 3; there is no `assigned_to` user field on `FollowUpRecord`.

**Acceptance criteria:**
- Creating a `FirstTimer` auto-creates a `FollowUpRecord` in `New` stage (via signal or service-layer call, not silently in the model's `save()`)
- An anonymous usher submission stores `created_by=null` and `intake_source=public_usher`; an authenticated submission records the user and `intake_source=authenticated_staff`
- Stage transitions are restricted to the defined set (invalid stage values rejected)
- `stage_changed_at` changes only when the stage changes, allowing accurate days-in-stage and 7-day overdue calculations
- Migrations run cleanly on top of Phase 1 schema

**Gate:** ✅ Required before 2.2 starts.

### Backend chunk 2.2 — First Timer & Follow-Up API
**Work:**
- `POST /api/firsttimers/` — unauthenticated create (`AllowAny`) for the public usher form; authenticated Call Centre Members/Membership Leads/Coordinators/Admins may use the same endpoint
- The public create serializer requires name and phone, defaults a missing `service_date` to the current local date, and strictly rejects undeclared/internal input.
- `GET /api/firsttimers/` — paginated list with total count and filters for stage, service-date range, and overdue state; Cell Group filtering is added once assignment exists in Phase 3
- `GET /api/firsttimers/{reference}/` — UUID-based detail, includes follow-up record + notes timeline
- `PATCH /api/followup/{id}/` — update ordinary follow-up stages. Direct transitions to `Assigned` are rejected until the Phase 3 Cell Group assignment endpoint can create the linked member atomically; `Integrated` always requires a linked active member.
- `POST /api/followup/{id}/notes/` — add a note

**Acceptance criteria:**
- `POST /api/firsttimers/` requires no account or token and accepts only intake fields. It must not accept client-supplied workflow or ownership fields such as `stage`, `created_by`, `intake_source`, or `reference`.
- All non-create operations remain protected. Ordinary stage changes enforce `CanManageFirstTimerPipeline`. Note creation initially uses the same management roles; Phase 3 extends it to the assigned Cell Leader and supervising Area Leader through object-level Cell Group scope.
- The create response contains only a generic success message and a non-sensitive submission reference; it never returns or reveals another first-timer's data
- Anonymous callers cannot list, retrieve, update, or delete first-timer or follow-up records
- Until Phase 3 creates the assignment relationship, Cell Leaders and Area Leaders receive an empty list and cannot retrieve individual records. After assignment, a Cell Leader can view and append notes only for first-timers in cells they lead, while an Area Leader can do the same for every cell they supervise. Neither role can change pipeline stages.
- List endpoint supports filtering by stage and returns correct counts
- The general follow-up update endpoint cannot mark an unassigned person `Assigned` or `Integrated`; those relationship-dependent transitions are enforced through the Phase 3 assignment/integration flow
- Overdue filtering includes records at the 7-full-day boundary in `New` or `Contacted`, based on `stage_changed_at`
- Adding a note appends to timeline without overwriting previous notes
- Automated tests cover anonymous creation, validation failures, forbidden internal fields, protected read/update operations, authenticated management flows, filtering, notes, and role permissions (this module is the product's core — do not skip test coverage here)

**Gate:** ✅ Required before frontend chunk 2.1/2.2 can be meaningfully tested end-to-end (frontend build can start against mocked API in parallel, but integration testing waits on this).

### Frontend chunk 2.1 — Public usher first-timer intake form
**Work:**
- Public page at `/first-timer-intake`, accessible without authentication, for ushers to register a new first-timer
- Mobile-first form suitable for use on a phone immediately after a service
- Client-side validation (required: name, phone)
- Optional email, address, how-heard, inviter, and service-date fields; service date is prefilled with the current local date while remaining backend-defaultable
- Success state clears the form and shows a generic confirmation without displaying stored first-timer data
- Authenticated Call Centre Members/Membership Leads/Coordinators/Admins may use the same form; their session is attached automatically when present

**Acceptance criteria:**
- An usher without an Oikos account can open the page and submit successfully
- Valid submission creates a first-timer and `New` follow-up record visible immediately to authorized users in the pipeline view (chunk 2.2)
- Invalid submission (missing required fields) blocks submit with inline errors
- Duplicate phone numbers remain allowed because first-timers may share a household phone. The public response must not reveal whether a matching person already exists; an authenticated pipeline user may see a possible-duplicate warning after intake.
- The public page provides no route or UI for browsing, searching, or retrieving submitted records

**Gate:** ✅ Required before 2.2 (pipeline view needs data to display, so this can be built first or in parallel using seed data).

### Frontend chunk 2.2 — Follow-up pipeline (Kanban-style board)
**Work:**
- Use `/follow-up` as the canonical pipeline route, redirect the previous `/first-timers` route there for management roles, and expose one non-duplicated navigation entry
- Board view with columns per stage: New → Contacted → Visited/Called → Assigned → Integrated → Inactive/Lost
- Cards show first-timer name, phone, current Cell Group when assigned, and days-in-stage
- Accessible button/select-based stage transition, suitable for keyboard and mobile use
- Click into card → detail panel with notes timeline + "add note" input
- Desktop uses horizontally scrollable columns; mobile uses stage tabs and one readable column at a time

**Acceptance criteria:**
- Moving a card updates stage via API and persists on page refresh
- Notes added in detail panel appear in timeline immediately and after refresh
- Cell Leaders can view the board and append notes only for first-timers assigned to cells they lead. Area Leaders receive the same note-writing access across every supervised cell. Both roles remain read-only for stage movement, and unassigned or out-of-scope first-timers are never returned by the API.

**Gate:** ✅ Phase 2 complete once this, chunk 2.1, and both backend chunks are green together (full create → board visibility → move stage → add note → detail reload flow tested end-to-end, not just unit-tested in isolation). Cell/Area Leader data activation remains a Phase 3 relationship test.

---

## Phase 3 — Cell Group Management & Integration

### Backend chunk 3.1 — Cell Group & Cell Member models
**Work:**
- `CellGroup` model: name, required leader (non-unique FK to User; eligible roles are `cell_leader` or the same `area_leader` assigned to this cell, allowing one user to lead multiple cells), area_leader (FK to User, role=`area_leader`, nullable — set by Coordinator/Admin; no uniqueness constraint, so one Area Leader can oversee multiple cells), meeting_day, meeting_time, location/address, capacity (optional)
- `CellMember` model: person-level name, phone (optional), `source` (choices: `existing_member` / `first_timer`), `first_timer` (FK to FirstTimer, nullable — set only when source is `first_timer`), joined_date, `status` (choices: `active`/`at_risk`/`critical`/`inactive`), `status_updated_at`
- `CellMembership` model: assignment-history row linking a CellMember to a CellGroup with `started_at`, nullable `ended_at`, and transfer metadata. Enforce at most one open/current membership per member. Reassignment closes the current row and creates a new one, rather than overwriting historical cell context; Phase 4 attendance and care records reference the applicable membership row.
- `CellMember` is the single source of truth for anyone attending a cell — both members a Cell Leader adds directly and First Timers once assigned. This avoids maintaining two parallel person-records for attendance/status purposes.
- A `FollowUpRecord` reaching `Assigned` or `Integrated` stage requires a corresponding `CellMember` (with `source=first_timer`) — enforced at API layer, not convention
- Store the start of the current assignment/retention epoch so the four-meeting retention window can restart after a first-timer transfer without deleting earlier meeting history

**Acceptance criteria:**
- Cell Leader can create a `CellMember` with `source=existing_member` directly — no FirstTimer or FollowUpRecord involved
- Assigning a FirstTimer to a cell auto-creates a linked `CellMember` with `source=first_timer`
- Each member has exactly one current Cell Membership; transfers preserve closed membership rows and the attendance/care history tied to them
- A first-timer cannot be marked `Integrated` without a linked, active `CellMember`
- Cell Leaders can create/view `CellMember` records in every cell they lead. Area Leaders receive every equivalent read/write action across all cells they supervise; all scope is permission-tested.
- Assigning an Area Leader as Cell Leader is valid only when `CellGroup.area_leader` is that same user; an Area Leader can never lead a cell outside their supervision
- Inactive members remain queryable on the normal roster and can be explicitly reactivated without losing attendance or check-in history

**Gate:** ✅ Required before 3.2.

### Backend chunk 3.2 — Cell Group & Member API
**Work:**
- Implement `IsAreaLeaderForCell` and `IsLeaderForCell` against the real `CellGroup` relationships, plus `IsLeaderForAssignedFirstTimer` against the linked first-timer member relationship
- `POST/GET /api/cellgroups/` — create/list. Admin/Coordinator may create any valid cell; Area Leaders may create only a cell assigned to their own supervision and must select an eligible Cell Leader in the same request (including themselves). Membership Leads and Call Centre Members receive basic read-only cell metadata for assignment pickers, never roster data.
- `GET /api/cellgroups/leadership-options/` — scoped Cell Leader candidates for creation. Admin/Coordinator receive active Cell/Area Leaders; an Area Leader receives active Cell Leaders plus themselves. This is not a general user-directory API.
- `GET /api/cellgroups/{id}/members/` — list members (Cell Leader sees all cells they lead; Area Leader sees all supervised cells; Admin/Coordinator see any)
- `POST /api/cellgroups/{id}/members/` — Cell Leader adds an existing member by name/phone; the supervising Area Leader can perform the same action even when another user is the assigned Cell Leader
- `POST /api/cellgroups/{id}/assign-first-timer/` — assigns a FirstTimer to this cell (creates the linked `CellMember` and transitions `FollowUpRecord.stage` to `Assigned` in the same call)
- Extend `GET /api/firsttimers/` with a validated `cell_group_id` filter that matches only the person's current Cell Membership and composes with the existing stage, service-date, and overdue filters without bypassing role scope.
- Only Call Centre Members, Membership Leads, Coordinators, and Admins may assign or reassign a FirstTimer to a Cell Group. Cell Leaders and Area Leaders receive the assigned person's scoped follow-up access, but cannot perform pipeline assignment.
- `POST /api/cellgroups/{id}/transfer-members/` — an Area Leader may bulk-transfer selected existing members and assigned first-timers from another cell only when both source and target cells are under that Area Leader's supervision. Admin/Coordinator retain church-wide authority.
- Reassignment/transfer closes the prior current CellMembership and opens a new one atomically. A first-timer transfer resets the retention epoch and notifies the new cell's leaders; all old membership, attendance, and care history remains immutable and queryable in its original cell context.
- Capacity never rejects creation, assignment, or transfer. Responses expose a capacity warning for the frontend when the target is at/over its configured capacity.
- The assignment transaction writes one email-outbox entry for each current Cell Leader and Area Leader of the target cell, deduplicated by recipient when one user holds both responsibilities. Dispatch starts immediately after the transaction commits using the configured email sender (Google SMTP in deployed environments).
- Extend follow-up list/detail and note permissions so the assigned Cell Leader and supervising Area Leader can view and append notes only after the first-timer is linked to their cell. Ordinary stage transitions remain available to Call Centre Member/Membership Lead/Coordinator/Admin, while the Integrated transition is restricted to Membership Lead/Coordinator/Admin and requires a linked active CellMember.
- `POST /api/firsttimers/{reference}/integrate/` — the dedicated Integration action; the generic follow-up stage endpoint continues to reject relationship-dependent Assigned/Integrated transitions.
- `PATCH /api/cellmembers/{id}/status/` — mark a member inactive or reactivate them (cell-scoped leader permissions apply)

**Acceptance criteria:**
- A Cell Leader adding a member sees that person immediately in the correct led cell roster and nowhere else
- Assigning a first-timer is atomic — wrap in a DB transaction, partial failure (e.g. CellMember created but stage not updated) must be impossible
- Call Centre Members can assign/reassign and manage ordinary stages but cannot mark Integrated; Cell Leaders and Area Leaders cannot mark Integrated
- A successful assignment emails the target cell's current Cell Leader and Area Leader exactly once each; no leader from another cell is notified. Reassignment notifies the leaders of the newly selected cell.
- Email delivery starts only after the assignment commits. A provider failure does not roll back or duplicate the assignment; the outbox entry records the failed/pending delivery so it can be retried safely.
- Cell and Area Leader note access follows the current Cell Group assignment: reassignment removes the previous leaders' access and grants it to the new cell's leaders without exposing unrelated first-timers.
- A Cell Leader attempting to add/view a member in a cell they do not lead gets 403; an Area Leader can perform the same roster actions throughout their supervised cells but receives 403 outside that scope
- Marking a member inactive does not remove them from the roster; reactivation preserves their complete attendance and check-in history
- Roster responses retain the immutable member source while exposing `show_first_timer_badge=false` after Integration so the frontend can present an integrated person as a regular member
- Area Leader cell creation rejects any other supervising Area Leader and requires an eligible selected Cell Leader; bulk transfer rejects source/target cells outside the caller's supervised set
- Reassigning a first-timer starts a new four-meeting retention sequence while old assignment and activity history remains intact
- Cell Group filtering returns current assignments only; a previous cell no longer matches after reassignment, and Cell/Area Leaders cannot use the filter to expose out-of-scope first-timers
- Capacity is returned as a warning only and never causes an otherwise valid assignment or transfer to fail

**Gate:** ✅ Required before frontend chunk 3.2.

### Frontend chunk 3.1 — Cell group directory
**Work:**
- List/grid view of all cell groups (name, leader, meeting schedule, member count)
- Admin/Coordinator can create a new cell group via a form/modal
- Area Leaders can create a new cell under their own supervision and must select its Cell Leader; the picker permits eligible Cell Leaders and the current Area Leader
- Membership Leads and Call Centre Members can open a basic read-only Cell Group picker/directory for first-timer assignment without member counts/rosters or administration actions

**Acceptance criteria:**
- New cell group appears in list immediately after creation
- Cell Leader logging in sees every cell they lead highlighted/accessible; an Area Leader sees all supervised cells with the full set of Cell Leader actions plus area-oversight controls
- Area Leader creation cannot target another Area Leader's supervision and cannot submit without selecting an eligible Cell Leader

**Gate:** ✅ Required before 3.2.

### Frontend chunk 3.2 — Add-member flow + assign-first-timer flow + roster view
**Work:**
- `/cell-groups/{id}` roster route for Admin/Coordinator and the assigned Cell/Area Leaders; Membership Leads and Call Centre Members retain assignment-directory access without roster access
- Cell Leader-facing "Add Member" form (name, phone) on each roster page they lead, for existing members not yet in the system. Supervising Area Leaders receive the same action throughout their cells, while Admin/Coordinator may act church-wide.
- From the follow-up pipeline detail panel (Phase 2 chunk 2.2), "Assign to Cell" action → cell picker → confirms assignment (unchanged flow, now creates a `CellMember` behind the scenes)
- Show assignment/reassignment controls to Call Centre Members, Membership Leads, Coordinators, and Admins; show Integration only to Membership Leads, Coordinators, and Admins
- Add current Cell Group display and filtering to the follow-up pipeline using the current-membership backend filter
- Area Leader roster tools include bulk transfer of selected existing members and first-timers between two supervised cells, with a required target cell. Admin/Coordinator receive the same transfer control church-wide.
- Roster view lists all members regardless of source, with a small badge distinguishing "First Timer" so leaders know who's newer to the cell — shown only while the linked `FollowUpRecord.stage` is `Assigned`; once it reaches `Integrated`, the badge is dropped and the person displays as a regular member
- Inactive members remain visible with an `Inactive` status and a reactivation action rather than disappearing from the roster

**Acceptance criteria:**
- Cell Leader can add a member and see them on the roster without a page reload
- Roster clearly distinguishes first-timer-sourced members (pre-Integration) from existing/integrated members
- Assigning from the pipeline still correctly reflects on both sides (pipeline card + roster) without a full reload
- Reassignment/transfer warns when the target is at/over capacity but allows confirmation; a first-timer transfer visibly restarts retention
- Moving a linked FollowUpRecord to `Integrated` removes the "First Timer" badge from that person's roster entry on next load
- Reactivating an inactive member restores them to active status without creating a new member or losing their history

**Gate:** ✅ Required before 3.3.

### Backend chunk 3.3 — Leadership assignment & revocation API
**Work:**
- `GET /api/cellgroups/{id}/` — retrieve current Cell Group leadership and details using the same church-wide/basic/scoped visibility rules as the Cell Group directory
- `POST /api/cellgroups/{id}/assign-leader/` — set/replace `CellGroup.leader`. Permitted for Coordinator/Admin (any cell) or the cell's assigned Area Leader (supervised cells only). Eligible users are Cell Leaders or that cell's currently assigned Area Leader; the leader FK is non-unique so one user may lead multiple cells.
- `POST /api/cellgroups/{id}/assign-area-leader/` — set/replace `CellGroup.area_leader`. Coordinator/Admin only
- Both are "revoke and reassign" in one call — the previous leader/area leader is simply unlinked from the cell, their user account is untouched
- If the current Cell Leader has role `area_leader`, changing `CellGroup.area_leader` to a different user is rejected until a compatible Cell Leader is assigned; the API never silently breaks the supervision invariant

**Acceptance criteria:**
- Coordinator/Admin can reassign the leader or area leader of any cell
- Area Leader can reassign the Cell Leader only for cells where they are `area_leader`; attempting this on a cell not assigned to them returns 403
- An Area Leader may assign themselves as Cell Leader of a supervised cell, but cannot assign themselves or another Area Leader to a cell outside that person's supervision
- Cell Leader has no access to either endpoint
- Reassignment is atomic and immediately reflected in `GET /api/cellgroups/{id}/`
- Reassigning one cell removes the previous leader's access to that cell only; access to any other cells they lead remains intact
- Inactive candidates, incompatible roles, cross-area Area Leader leadership, and undeclared request fields are rejected without changing the existing assignments

**Gate:** ✅ Required before frontend chunk 3.3.

### Frontend chunk 3.3 — Leadership management UI
**Work:**
- Coordinator/Admin view: list of all cell groups showing current Cell Leader + Area Leader, with a "Reassign" action for each
- Area Leader view: list scoped to their own assigned cells, with a "Reassign Cell Leader" action only
- Reassign action: user picker containing Cell Leaders plus the selected cell's assigned Area Leader, with ineligible Area Leaders excluded + confirm

**Acceptance criteria:**
- Coordinator reassigning a leader immediately reflects in the cell directory (Phase 3 chunk 3.1) and on that cell's roster page header
- Area Leader only sees the reassign action for supervised cells; candidates include users with the Cell Leader role and themselves as the already-assigned Area Leader
- Previous leader loses access to the reassigned cell immediately while retaining access to other cells they still lead
- Attempting to change a supervising Area Leader while that user also leads the cell shows the server validation and requires Cell Leader reassignment first

**Gate:** ✅ Phase 3 complete once member-add, Call Centre assignment, restricted Integration, basic assignment-directory access, retention-resetting transfer, capacity warnings, Area Leader cell creation/bulk transfer, multi-cell Cell Leader access, supervised Area Leader dual leadership, invariant-safe reassignment, and access removal are tested end to end together.

---

## Phase 4 — Attendance, Status Tracking & Welfare Check-Ins

### Backend chunk 4.1 — Attendance model & API
**Work:**
- `AttendanceSubmission` model: one immutable meeting identity per Cell Group and meeting date, with the meeting-time snapshot, initial submitter/time, and latest correcting user/time. Regular, special, and makeup dates are all accepted; future dates are rejected.
- `AttendanceRecord` model: FK to the meeting submission and the member's applicable historical `CellMembership`, present (boolean), recorded_by, created_at, and updated_at. The membership link preserves the original cell/assignment context through transfers while allowing current leaders to read the member's earlier care history.
- Implement the `CanViewFirstTimerCellActivity` access predicate against the real linked member/cell relationships; response-window enforcement remains in chunk 4.3
- `POST /api/cellgroups/{id}/attendance/` — bulk submit attendance for a given meeting date using the present member IDs. Every member on that cell's roster at the meeting time receives a record, and omitted members are explicitly recorded absent. Inactive members remain part of the roster and continue receiving attendance records without having their `Inactive` status changed by the Phase 4.2 status engine.
- `GET /api/cellgroups/{id}/attendance/?date=` — retrieve attendance for a specific date
- Admin/Coordinator may view, submit, and correct attendance church-wide; Cell Leaders may do so for every cell they lead; Area Leaders may do so throughout their supervised cells.
- Corrections replace the complete meeting snapshot and are accepted only through seven days after the initial submission. The correction window never resets, including for Admins.
- Persist `CellMembership.retained_at` once a first-timer has at least two presences in any rolling four-meeting window within that assignment. Retention is permanent for that membership epoch; corrections never unset an achieved milestone, and a transfer starts with a new unretained membership.
- Keep Cell Member, Cell Membership, Attendance Submission, and Attendance Record entries audit-only in Django Admin so status transitions, correction deadlines, retention, and alerts cannot be bypassed.

**Acceptance criteria:**
- Submitting attendance for a date that already has records within the correction window updates rather than duplicates; later corrections are rejected
- A missing submission remains distinguishable from an explicit absence, while an actual submission records every omitted roster member absent
- Historical submissions resolve the roster at the meeting time, do not mark people who joined later absent, and preserve the original Cell Membership context after transfer
- Cell Leaders can submit attendance for every cell they lead; Area Leaders can submit it for every cell they supervise; Admin/Coordinator can submit for every cell (permission-tested)
- Retention is not awarded before four records exist, is awarded at exactly two of four presences or any later qualifying rolling window, remains permanent after achievement, and restarts after transfer

**Gate:** ✅ Required before 4.2.

### Backend chunk 4.2 — Status engine (At-Risk / Critical)
**Work:**
- A service function (not a model method) that recomputes a `CellMember`'s status immediately after each attendance submission, based on consecutive absences counting back from the most recent meeting date:
  - **3 consecutive absences → At-Risk**
  - **6 consecutive absences → Critical**
  - **Any recorded presence resets the streak and returns status to Active**
- Run synchronously right after each bulk attendance submission — no Celery/async needed at MVP data volumes
- Count only explicit `present=false` attendance records. Dates with no submitted record for the member do not count toward the absence streak.
- Continue storing attendance for inactive members, but leave their status `Inactive` and suppress At-Risk/Critical transitions and alerts until they are explicitly reactivated.
- Explicit reactivation sets the member to Active and starts a fresh absence streak from meetings after reactivation; attendance recorded during the inactive period remains historical but does not immediately reverse the reactivation.
- Transfer does not reset the person-level At-Risk/Critical streak. Attendance remains chronological across historical Cell Memberships; only first-timer retention restarts on reassignment.
- Log every automated or manual status transition with member, old/new status, source, triggering attendance submission or acting user, and changed_at so Phase 5 reporting can show "who changed status this week"

**Acceptance criteria:**
- Given a seeded sequence of attendance records, computed status matches the 3-record/6-record absence rule exactly — cover with parametrized tests, since this logic is easy to get off-by-one wrong
- Missing attendance submissions do not advance an absence streak; tests must distinguish an explicit absence from no record
- A member who returns after being At-Risk or Critical is correctly reset to Active on their next present record
- Inactive attendance creates no automated status transition; reactivation starts a fresh post-reactivation streak
- A transfer preserves the member's existing absence streak across cells
- Status transition log correctly reflects every change, in order

**Gate:** ✅ Required before 4.3 and before frontend chunk 4.2.

### Backend chunk 4.3 — Welfare check-in model & API
**Work:**
- `CareCheckIn` model: FK to the applicable `CellMembership`, `checked_in_by` (FK to User), check_in_date, notes (text), `member_status_at_time` (snapshot of the member's status when the check-in was logged), plus auditable soft-deletion metadata
- `POST /api/cellmembers/{id}/checkins/` — log a check-in (Coordinator/Admin, the assigned Cell Leader, or the Area Leader supervising that member's cell)
- `GET /api/cellmembers/{id}/checkins/` — check-in history for that member
- `PATCH /api/cellmembers/{id}/checkins/{check_in_id}/` — edit a check-in; `DELETE` on the same endpoint performs an Admin-only auditable soft deletion
- `GET /api/cellmembers/{id}/activity/` — scoped member detail plus transfer-aware attendance, status transitions, retention state, and non-deleted welfare history for current Cell/Area leadership and church-wide Admin/Coordinator users
- Check-in dates cannot be in the future or outside the attached Cell Membership period. A check-in may be edited only by its creator while the member remains in that user's current cell scope. New leaders may read earlier history but cannot alter it; previous leaders lose read/edit access after transfer. Only Admins may soft-delete a check-in.
- `GET /api/firsttimers/{reference}/cell-activity/` — read-only attendance, status, and welfare check-in activity for the linked CellMember. Admin/Coordinator and the relevant Cell/Area Leader may access it within their normal scope; the Membership Lead response is capped at the first four submitted post-assignment meetings, reports status as of that boundary, and never exposes later cell activity.
- Enforce the Membership Lead's four-submitted-meeting window in the endpoint queryset/serializer after object permission succeeds; permission alone must never be treated as response filtering. Welfare entries created or edited after the fourth submission are excluded even when their stated check-in date is backdated.

**Acceptance criteria:**
- A check-in can be logged against any member regardless of current status — not restricted to At-Risk/Critical only, leaders may log a general welfare call too
- Check-in history displays in chronological order with the logging user attributed
- Cell Leaders can log/view check-ins for members of every cell they lead; Area Leaders receive the same write access throughout every supervised cell
- Membership Lead access is person-scoped and returns at most the first four chronologically submitted post-assignment meetings and their related activity; it never exposes later activity or the wider cell roster
- Existing-member and first-timer activity endpoints provide the combined timeline needed by member profiles and notification navigation, while previous leaders and pipeline-only roles cannot use the general member endpoint

**Gate:** ✅ Required before frontend chunk 4.3.

### Backend chunk 4.4 — Status-change alerts
**Work:**
- `Notification` model: recipient (FK to User), cell_member (FK to CellMember), cell_group and status-transition context, notification_type (`status_at_risk` / `status_critical`), message, is_read, read_at, and created_at. A recipient/transition uniqueness constraint provides database-level duplicate protection.
- Triggered inside the status engine (chunk 4.2), only on an actual transition into At-Risk or Critical (not on every recompute) — recipients are the active Cell Leader and Area Leader responsible for the member's current membership at transition time, plus every active user with role Coordinator or Admin. Recipients are deduplicated by user before records/emails are created; a backdated submission or correction from an earlier cell never alerts former leadership.
- Persist a retryable `NotificationEmail` outbox row alongside each in-app notification. Start delivery synchronously after the attendance/status transaction commits; a provider failure records the failed attempt for retry and never rolls back attendance, status changes, or in-app notifications.
- `GET /api/notifications/` — current user's notifications, most recent first, with an unread count and no other user's records
- `PATCH /api/notifications/{id}/` with `{"is_read": true}` — idempotently mark the current user's notification as read
- `uv run python manage.py retry_notification_emails --limit 100` — retry the oldest pending/failed notification emails; already-sent rows are never resent

**Acceptance criteria:**
- A member crossing into At-Risk generates exactly one notification per unique recipient (Cell Leader, relevant Area Leader, all Coordinators/Admins) — including when the Cell Leader and Area Leader are the same user — with no duplicates on repeated recomputation
- A member crossing into Critical generates a fresh notification (does not silently reuse the At-Risk one)
- A member recovering to Active does not generate a new alert (out of scope for MVP — flag as a stretch item if wanted); a later genuine transition back into At-Risk/Critical is a new event and generates a fresh alert
- Cell Leader/Area Leader on an unrelated cell receives nothing
- Email delivery failure leaves the status change and in-app notification committed exactly once and exposes a retryable failed outbox entry
- Rendering/template failures receive the same failed-outbox treatment as provider failures instead of escaping the post-commit callback

**Gate:** ✅ Required before frontend chunk 4.4.

### Frontend chunk 4.1 — Weekly attendance check-in
**Work:**
- Dedicated attendance workspace with a scoped Cell Group selector and a non-future meeting date selector; the selected cell/date are URL-backed and roster pages link directly into the workspace
- Roster with checkbox/toggle per member, clearly labeling unsaved rows as `Not recorded` rather than absent
- Submit button posts bulk attendance, explains that omitted members will be recorded absent, restores saved state, and changes to correction mode for an existing submission
- Correction controls honor the backend-provided seven-day edit window; locked submissions remain visible and read-only
- Successful submission refreshes both the attendance snapshot and affected roster cache so later status UI receives current data

**Acceptance criteria:**
- Submitted attendance persists — reloading the page for the same date shows the saved state, not a blank form
- Cell Leaders can access attendance for every cell they lead; Area Leaders get attendance controls for every supervised cell
- A missing submission is visibly distinct from a submitted absence and is never treated as absent by the status engine

**Gate:** ✅ Required before 4.2's frontend counterpart (chunk 4.2 below).

### Frontend chunk 4.2 — Status indicators on roster
**Work:**
- Roster view (Phase 3 chunk 3.2) shows a status badge per member: Active (no badge/neutral), At-Risk (amber), Critical (red), Inactive (muted)
- Show status counts and filter the roster by status so a leader can jump straight to "who needs a check-in"; inactive members remain on the underlying roster
- Default to care-priority ordering (`Critical`, `At-Risk`, `Active`, `Inactive`), with members alphabetized within each status
- Apply status values returned by attendance submission to the cached roster immediately, then revalidate it against the backend

**Acceptance criteria:**
- Badges update correctly and immediately after an attendance submission changes a member's status
- Filtering by "At-Risk" or "Critical" returns the correct subset

**Gate:** ✅ Required before 4.3.

### Frontend chunk 4.3 — Welfare check-in logging UI
**Work:**
- A dedicated, scoped member-care route links from each roster and provides the stable member destination later used by notifications
- From the member-care view, a "Log Check-in" action opens a small form with a non-future date defaulted to today and required notes
- Member detail combines transfer-aware attendance, status transitions, and welfare check-ins into one newest-first timeline with historical Cell Group context
- Check-in edit/delete controls follow the API's per-entry `can_edit`/`can_delete` capabilities: only the scoped creator edits and only an Admin receives a confirmed soft-delete action
- Successful check-in creation, editing, and deletion update the visible timeline immediately and then revalidate against the backend
- First-timer detail exposes the linked-member timeline without requesting cell activity for unassigned first-timers or Call Centre Members; Membership Leads receive the API-capped, read-only first-four-meeting view and a clear cell-ministry handoff message

**Acceptance criteria:**
- Logging a check-in appears in the timeline immediately and after refresh
- Cell Leaders see this action for members in every cell they lead; Area Leaders see it for members throughout every supervised cell
- Membership Leads see this timeline read-only and capped at the first four submitted post-assignment meetings

**Gate:** ✅ Required before 4.4's frontend counterpart (below).

### Frontend chunk 4.4 — Notification inbox
**Work:**
- Shared responsive header notification icon with the API's current-user unread count, visually capped at `99+`
- Newest-first dropdown/list with distinct At-Risk/Critical and read/unread treatments plus loading, empty, retryable error, Escape, outside-click, and route-change behavior
- Refresh the inbox on focus, every 60 seconds, and immediately after an attendance submission may generate a status alert
- Clicking a notification optimistically marks it read, rolls the count back on failure, and navigates to the stable member-care profile after request settlement even when marking fails

**Acceptance criteria:**
- Unread count matches actual unread notifications for the logged-in user
- Coordinator, Area Leader, and Cell Leader each see only notifications relevant to them (verified per role)
- Clicking a notification navigates correctly and updates the unread count

**Gate:** ✅ Phase 4 complete once the full loop is verified end-to-end: 3 consecutive absences → member flips to At-Risk → each unique Cell Leader, Area Leader, and Coordinator recipient receives one alert → alert navigates to the scoped member-care profile → leader logs a check-in → check-in is confirmed in the combined activity timeline. The dual Cell/Area Leader case must prove notification deduplication. Phase 5 separately verifies that the same care data is represented in aggregate reporting.

---

## Phase 5 — Reporting Dashboard

### Backend chunk 5.1 — Aggregate reporting endpoints
**Work:**
- `GET /api/reports/summary/` — a single aggregating endpoint (not many small ones — the dashboard needs one fast call) returning:
  - First-timers this month and the previous month, all-time conversion funnel counts per pipeline stage, and overdue follow-ups (`New`/`Contacted` for at least 7 full days, measured from `stage_changed_at`)
  - Monthly conversion (`Integrated` / first-timers received in the month), the previous month's conversion, the percentage-point change from the previous month, and an all-time conversion result
  - Per-cell weekly attendance rate plus a trailing four-week weighted attendance rate
  - At-Risk and Critical member counts, both church-wide and broken down per cell
  - Members who changed status this week (newly At-Risk, newly Critical, recovered to Active)
  - Welfare check-in completion rate — % of currently At-Risk/Critical members who've had a check-in logged in the last 2 weeks (this surfaces leaders who need support, not just members who do)
  - First-timer-specific retention — the percentage of assigned first-timers whose current assignment has a persisted `retained_at` milestone after reaching at least 50% attendance in a rolling four-consecutive-meeting window; reassignment starts a fresh unretained epoch
- The endpoint uses fixed reporting periods in `Africa/Lagos`:
  - The current week is Monday through Sunday, with future dates excluded
  - Weekly and trailing-four-week attendance include every submitted regular, special, or makeup meeting; their rates are weighted from total present records / total attendance records, not averaged from meeting percentages
  - The welfare window is the 14 calendar days ending on the report date, inclusive
  - Rates expose numerator, denominator, and a one-decimal percentage; zero denominators return `null` percentages instead of implying `0%`
- Inactive members remain part of roster and attendance totals. Retention includes every currently assigned first-timer-source membership, including Integrated and Inactive people, and excludes unassigned first-timers.
- Recent welfare care follows the member across transfers: a qualifying non-deleted check-in on a historical membership counts for the currently At-Risk/Critical member. The needs-attention list puts Critical members before At-Risk members and the longest-uncared-for people first.
- Weekly status changes are transition events rather than current-status guesses. Recovery means an At-Risk/Critical → Active transition, not an Inactive → Active reactivation. A transition is attributed to the member's current cell so responsibility follows transfers.
- **Role-scoped results, same endpoint:**
  - Admin and Coordinator receive church-wide first-timer and Cell Ministry figures
  - Area Leaders receive the same figures scoped to cells they supervise
  - Cell Leaders receive the same figures scoped to every cell they lead
  - Membership Leads receive church-wide first-timer/follow-up conversion and retention figures only, without Cell Ministry aggregates
  - Call Centre Members receive only the basic church-wide pipeline counts needed by their dashboard: this/previous-month totals, the six-stage funnel, and overdue follow-ups. They receive no conversion, retention, attendance, welfare, status, or cell comparison reporting
- Sections a role cannot access are omitted from the API response rather than returned as empty placeholders. Scope is enforced server-side, never by frontend filtering. Membership Leads can still open a specific first-timer's separately permissioned read-only cell activity capped at that person's first four submitted post-assignment meetings.

**Acceptance criteria:**
- Endpoint returns correct figures verified against seeded test data covering every metric above
- Area Leader and Cell Leader responses never include data from cells outside their respective scopes (permission-tested, not just UI-hidden)
- A Membership Lead's summary response never includes cell-level aggregate attendance/status figures; person-level activity is exposed only through the separately permissioned first-timer detail flow and is capped at the first four submitted post-assignment meetings
- A Call Centre Member receives basic pipeline dashboard counts but no broader reporting sections or access to the detailed `/reports` page
- Retention reporting tests consume the persisted assignment milestone and cover the rolling threshold exactly: retained once any four consecutive meetings contain at least two presences, not retained before a qualifying window exists, permanently retained once achieved, and a fresh state after reassignment
- Response time acceptable for expected data volume (a few thousand records) — no N+1 query issues (verify with Django Debug Toolbar or `assertNumQueries` in tests)

**Gate:** ✅ Required before frontend chunk 5.1.

### Frontend chunk 5.1 — Dashboard page
**Work:**
- Build `/dashboard` as the role-specific at-a-glance home page.
- Summary cards expose the most useful permitted metrics for the signed-in role, including total first-timers, conversion, overdue follow-ups, attendance, and At-Risk/Critical counts where authorized.
- Conversion defaults to the current month, shows its percentage-point change from the previous month, and provides an all-time toggle.
- Add role-appropriate quick-action buttons that lead into the first-timer pipeline, Cell Groups, attendance, member care, invitations, or reports pages the user may access.
- Render conditionally by role:
  - Admin/Coordinator — church-wide first-timer and Cell Ministry overview
  - Area Leader — the same overview for supervised cells
  - Cell Leader — the same overview for every led cell
  - Membership Lead — first-timer/follow-up conversion and retention only
  - Call Centre Member — basic pipeline volume, funnel, and overdue-follow-up metrics only

### Frontend chunk 5.2 — Detailed reports page
**Work:**
- Build the detailed reporting workspace at `/reports`.
- Render the six-stage funnel, cell-by-cell comparison table (weekly/trailing attendance, At-Risk/Critical counts, and welfare completion), weekly status changes, retention, and the needs-attention list according to the server-provided scope.
- Link needs-attention entries directly to their member-care profiles.
- Do not expose `/reports` navigation or route access to Call Centre Members.

**Acceptance criteria:**
- Numbers on `/dashboard` and `/reports` match what's independently verifiable in the pipeline board, cell rosters, attendance submissions, status history, and welfare history
- Clicking a "needs attention" entry navigates to the correct member profile
- Cell-by-cell table figures match each cell's own roster/attendance data when spot-checked
- Each role sees the correct subset of dashboard sections — verified by logging in as each of the six roles
- Call Centre Members see their permitted pipeline dashboard cards but cannot navigate to or open `/reports`

**Gate:** ✅ Phase 5 complete once dashboard figures are cross-verified against underlying data manually by QA/stakeholder — this is the page leadership will actually look at, so it needs to be trustworthy, not just functional.

---

## Phase 6 — Stretch (Post-MVP)

Not required for the working prototype demo, but scope for the next milestone:

- SMS/WhatsApp notification integration for follow-up reminders (introduces Celery + a provider like Termii or Twilio — real cost implications, confirm budget first)
- QR-code self-registration completed directly by first-timers (distinct from the MVP's usher-operated public intake page)
- Multi-campus/multi-tenancy support
- CSV export of reports

---

## Cross-Cutting Requirements (apply to every phase)

- **Backend dependency management:** use `uv` exclusively for Python dependencies and backend commands. Update and commit both `pyproject.toml` and `uv.lock` whenever dependencies change; do not introduce `requirements.txt` or ad-hoc `pip install` steps.
- **Testing is mandatory on both sides:** every backend and frontend implementation must include automated tests in the same chunk/PR. A chunk is not complete when its code works manually but its new behavior is untested.
  - **Backend:** test models, services, validation, state transitions, APIs, and permission/data-scope boundaries. Every protected endpoint needs happy-path, validation (where applicable), and permission-denied coverage. Public endpoints need anonymous happy-path, validation, abuse-control, forbidden-field, and confirmation-that-no-read-access-is-exposed tests.
  - **Frontend:** test pages, components, hooks, forms, route guards, role-scoped rendering, API interactions, loading/empty/success/error states, and user actions introduced by the chunk. Prefer behavior-focused tests with Vitest and React Testing Library; mock only the network or boundary that is outside the unit under test.
  - **Regression coverage:** every bug fix must add or update a test that fails before the fix and passes afterward.
  - **Infrastructure:** validate build/configuration files with the appropriate automated commands (for example `docker compose config`, clean container builds, frontend production builds, and migration checks).
  - **Gate:** both `uv run pytest` and `npm test` must be green, along with any chunk-specific integration/end-to-end tests, before a chunk or phase is checked off.
- **Public endpoint protection:** the unauthenticated usher intake endpoint remains free of login requirements but uses DRF throttling, strict serializer field allow-listing, request-size limits, and a honeypot or equivalent low-friction bot control. These controls must not require ushers to have Oikos accounts.
- **CORS:** backend must allow the frontend's origin in dev and prod configs from Phase 0 onward
- **Environment parity:** anything that works in `docker compose up` locally must work identically when deployed — no "works on my machine" config drift
- **Git workflow:** one branch per chunk, PR against `main` only after that chunk's acceptance criteria are met — this keeps the phase gates meaningful rather than aspirational
