# Oikos MVP Build Checklist

Companion checklist for [Oikos_MVP_Build_Plan.md](./Oikos_MVP_Build_Plan.md). The build plan remains the source of truth for scope, implementation details, permissions, and acceptance criteria.

## How to use this checklist

- Tick a chunk's child items as its acceptance criteria are verified.
- Tick the chunk's main checkbox only when all child items are complete.
- Tick a phase gate only after every chunk in that phase is complete and its end-to-end flow has been verified.
- Apply the cross-cutting definition of done to every chunk.

## Cross-cutting definition of done

- [ ] The chunk's implementation matches the build plan and does not expand its scope unintentionally.
- [ ] Every backend implementation has automated model/service/API tests appropriate to its behavior.
- [ ] Every frontend implementation has automated page/component/hook/form/route/API-interaction tests appropriate to its behavior.
- [ ] New frontend tests cover relevant loading, empty, success, error, role-scope, and user-action states.
- [ ] Backend endpoints have happy-path, validation, and permission-denied tests where applicable.
- [ ] Public endpoints have anonymous happy-path, validation, abuse-control, forbidden-field, and no-read-access tests.
- [ ] Every bug fix includes a regression test.
- [ ] Both `uv run pytest` and `npm test` pass before the chunk is marked complete.
- [ ] Role and data-scope restrictions are enforced by the backend, not only hidden in the UI.
- [ ] Relevant frontend loading, success, empty, validation, and error states work.
- [ ] The chunk works in the Docker Compose environment without host-specific configuration.
- [ ] Any backend dependency change is made with `uv`, with matching `pyproject.toml` and `uv.lock` updates committed.
- [ ] No known regression remains in previously completed chunks.

---

## Phase 0 — Project Foundation & Infrastructure

### Backend

- [x] **Backend 0.1 — Django project scaffold**
  - [x] Create the `oikos_backend` Django/DRF project and planned app structure.
  - [x] Configure `uv` as the sole backend dependency manager and command runner.
  - [x] Define dependencies in `pyproject.toml` and generate the source-controlled `uv.lock`.
  - [x] Confirm `uv sync` reproduces the backend environment.
  - [x] Add split development and production settings.
  - [x] Implement `GET /api/health/` with the expected response.
  - [x] Test the health response and allowed-origin CORS behavior.
  - [x] Confirm the server starts and a clean database migrates successfully through `uv run` commands.

- [x] **Backend 0.2 — Backend Dockerization**
  - [x] Add the backend multi-stage Dockerfile.
  - [x] Install locked backend dependencies with `uv sync --frozen` during the image build.
  - [x] Configure backend, PostgreSQL 15, and reserved Redis services.
  - [x] Add `.env.example` and the migration entrypoint.
  - [x] Confirm the image build fails when `pyproject.toml` and `uv.lock` are out of sync.
  - [x] Confirm the containerized backend connects to PostgreSQL and exposes the health endpoint.

### Frontend

- [x] **Frontend 0.1 — Vite project scaffold**
  - [x] Create the `oikos_frontend` React/TypeScript project and planned folders.
  - [x] Configure routing, TanStack Query, Axios, and the chosen styling system.
  - [x] Add the environment-driven API client and placeholder routes.
  - [x] Confirm the frontend displays a successful backend health check.
  - [x] Configure Vitest, React Testing Library, and the shared frontend test setup.
  - [x] Test the placeholder routes, health API client, and rendered health states.

- [x] **Frontend 0.2 — Frontend Dockerization**
  - [x] Add the frontend Dockerfile and production serving configuration.
  - [x] Add the frontend service and `/api/*` proxy to Docker Compose.
  - [x] Confirm the complete stack starts with one `docker compose up` command.

- [x] **Phase 0 gate — A new developer can run the complete skeleton with Docker alone, and both automated test suites pass.**

---

## Phase 1 — Authentication & User Roles

### Backend

- [x] **Backend 1.1 — User model and roles**
  - [x] Implement the custom user model with required unique email and all six defined roles, including Call Centre Member.
  - [x] Enforce valid roles through choices, manager validation, and a database constraint.
  - [x] Keep the Oikos Admin role separate from Django staff/superuser privileges.
  - [x] Register role-aware user management in Django admin.
  - [x] Add the idempotent, manually invoked initial Admin seed command with required username, email, and password CLI arguments.
  - [x] Make `seed_admin` the only supported Admin-creation path, disable Django's built-in `createsuperuser`, and disable direct account creation in Django admin.
  - [x] Keep accepted non-Admin accounts manageable in Django admin without allowing role promotion to Admin.
  - [x] Verify invalid roles, management-command-only Admin creation, privilege boundaries, and seed behavior with automated tests.
  - [x] Apply the initial custom-user migration successfully on clean SQLite and PostgreSQL databases.

- [x] **Backend 1.2 — JWT authentication API and permissions**
  - [x] Implement login, refresh, and current-user endpoints.
  - [x] Implement the shared role-level permission classes.
  - [x] Verify valid login, invalid login, token refresh, and unauthenticated behavior.
  - [x] Separate invitation capability from first-timer pipeline capability so Call Centre Members gain pipeline access without unrelated elevated access.
  - [x] Verify permissions for Admin, Coordinator, Membership Lead, Call Centre Member, Area Leader, and Cell Leader.
  - [x] Assign model-dependent permission classes to the Phase 3/4 chunks that own their required relationships and queryset scoping.

- [x] **Backend 1.3 — User invitation and onboarding API**
  - [x] Implement `UserInvitation` with hashed single-use tokens, 7-day expiry, and pending/accepted/revoked/expired states.
  - [x] Implement scoped invitation create/list, resend, and revoke endpoints.
  - [x] Implement public token validation and invitation acceptance endpoints.
  - [x] Allow Admin to invite every non-Admin role, Coordinator to invite Area/Cell Leaders only, and Membership Lead to invite Call Centre Members only.
  - [x] Allow Coordinators to list, resend, and revoke every Area/Cell Leader invitation regardless of inviter, without exposing higher-role invitations.
  - [x] Allow Membership Leads to list, resend, and revoke every Call Centre Member invitation regardless of inviter, without exposing other-role invitations.
  - [x] Reject every API attempt to create or invite an Admin, including forged role values.
  - [x] Send invitation email through Google SMTP and create the active user only after valid acceptance/profile completion.
  - [x] Test permission matrices, duplicate email, token hashing/tampering/expiry/single use, resend, revocation, email delivery, and acceptance.

### Frontend

- [x] **Frontend 1.1 — Login flow**
  - [x] Implement login, `localStorage` session persistence, refresh/retry, expired-session cleanup, and logout.
  - [x] Record and mitigate the accepted MVP security tradeoff of storing JWTs in `localStorage`.
  - [x] Redirect unauthenticated users from protected routes.
  - [x] Keep `/first-timer-intake` and `/accept-invite` accessible without authentication.
  - [x] Display inline authentication errors without redirecting.
  - [x] Test valid and invalid login, persistence/restoration, refresh success/failure, public/protected routes, and logout behavior.

- [x] **Frontend 1.2 — Role-based application shell**
  - [x] Implement the responsive shared sidebar, mobile navigation, header, identity display, and logout layout.
  - [x] Centralize and render navigation items appropriate to each role.
  - [x] Give Area Leaders Cell Leader navigation and actions for every supervised cell without requiring a separate `cell_leadership` capability.
  - [x] Implement shared route guards and a stable 403 experience without treating frontend visibility as API authorization.
  - [x] Verify the six-role navigation matrix, restricted direct URLs, Area Leader dual responsibility, and shell interactions with automated frontend tests.

- [x] **Frontend 1.3 — Invitation management and acceptance**
  - [x] Implement Admin invitation UI for Coordinator, Membership Lead, Call Centre Member, Area Leader, and Cell Leader.
  - [x] Implement Coordinator invitation UI limited to Area Leader and Cell Leader.
  - [x] Implement Membership Lead invitation UI limited to Call Centre Member.
  - [x] Implement scoped invitation history with status filtering, resend, and confirmed revoke actions for pending invitations.
  - [x] Implement public `/accept-invite` token validation and profile/password completion through a token-free API client.
  - [x] Keep invited email and role read-only during acceptance.
  - [x] Handle loading, sent, duplicate, invalid, expired, revoked, used, accepted, validation, and delivery-error states.
  - [x] Hand the accepted username to login and verify the newly created credentials can authenticate.
  - [x] Test permission rendering, forms, actions, token states, acceptance, first-login handoff, API contracts, and error parsing.

- [x] **Phase 1 gate — Authentication, role navigation, invitation email, acceptance, and first login work end to end.**

---

## Phase 2 — First-Timer Capture & Follow-Up Pipeline

### Backend

- [x] **Backend 2.1 — First Timer and Follow-Up models**
  - [x] Implement `FirstTimer`, `FollowUpRecord`, and `FollowUpNote`.
  - [x] Add a non-sensitive UUID submission reference and allow shared phone numbers.
  - [x] Support anonymous and authenticated intake sources.
  - [x] Auto-create a `New` follow-up record through the transactional service layer.
  - [x] Implement canonical stages, including `Visited/Called` and `Inactive/Lost`.
  - [x] Track stage age independently with `stage_changed_at`.
  - [x] Cover models, constraints, service atomicity, transitions, and notes with tests.

- [x] **Backend 2.2 — First Timer and Follow-Up API**
  - [x] Implement unauthenticated, create-only `POST /api/firsttimers/`.
  - [x] Reject client-supplied workflow, ownership, and internal source fields.
  - [x] Return only a generic confirmation and non-sensitive UUID reference publicly.
  - [x] Default an omitted service date to the current local date.
  - [x] Implement protected paginated list, UUID detail, filtering, stage update, and notes APIs.
  - [x] Allow Call Centre Members to read the full pipeline, append notes, and move ordinary stages.
  - [x] Reject direct `Assigned`/`Integrated` transitions until their required Cell Group/member relationship exists.
  - [x] Return no first-timer data to Cell/Area Leaders before Phase 3 provides a real assignment scope.
  - [x] Implement the exact 7-full-day overdue boundary using `stage_changed_at`.
  - [x] Verify anonymous callers cannot read or modify stored records.
  - [x] Cover public safety, role permissions, filters, transitions, pagination, and append-only notes with API tests.

### Frontend

- [x] **Frontend 2.1 — Public usher intake form**
  - [x] Implement the public `/first-timer-intake` route.
  - [x] Make the form mobile-first and usable without an Oikos account.
  - [x] Validate required name and phone fields.
  - [x] Show a generic success confirmation and clear the form.
  - [x] Allow shared phone numbers without exposing whether a match exists.
  - [x] Confirm successful submissions appear immediately to authorized pipeline users.
  - [x] Cover API payloads, accessibility, validation, loading, field/network errors, success privacy, and repeat intake with frontend tests.

- [x] **Frontend 2.2 — Follow-up pipeline board**
  - [x] Consolidate the management journey on canonical `/follow-up` navigation.
  - [x] Render all six pipeline stages in a responsive Kanban-style board.
  - [x] Show phone, service date, overdue state, and accurate days-in-stage on each card; add Cell Group display when Phase 3 exposes it.
  - [x] Implement persistent stage transitions for authorized users and reserve Assigned/Integrated for relationship flows.
  - [x] Expose ordinary stage and note controls to Call Centre Members while keeping relationship transitions reserved.
  - [x] Implement the accessible detail panel and append-only notes timeline.
  - [x] Keep Cell/Area Leader stage movement read-only and prepare their scoped note UI for Phase 3 assignment data.
  - [x] Cover API contracts, role access, filters, paging, mobile stages, detail, transitions, notes, and UI states with tests.

- [x] **Phase 2 gate — Public intake → New pipeline record → board visibility → stage transition → note → detail reload works end to end.**

---

## Phase 3 — Cell Group Management & Integration

### Backend

- [x] **Backend 3.1 — Cell Group and Cell Member models**
  - [x] Implement `CellGroup`, person-level `CellMember`, and historical `CellMembership` assignment rows with their required fields and constraints.
  - [x] Require one eligible Cell Leader per group while allowing that leader to lead multiple groups.
  - [x] Enforce one current membership per person while preserving closed memberships and their original cell context.
  - [x] Allow a Cell Leader to lead multiple cells and an Area Leader to supervise multiple cells.
  - [x] Allow an Area Leader to lead only cells where that same user is the assigned Area Leader.
  - [x] Support existing-member and first-timer member sources with a unique FirstTimer link.
  - [x] Provide and test the linked-active-current-membership predicate required by the Phase 3.2 Integration flow.
  - [x] Store each membership's start as the retention epoch that restarts when an assigned first-timer moves to another cell.
  - [x] Keep inactive members queryable and preserve their current/historical memberships.
  - [x] Add atomic creation services, Django admin registration, database migrations, model validation, and automated constraint/service tests.

- [x] **Backend 3.2 — Cell Group and Member API**
  - [x] Implement and test object-level Cell Group, roster, and assigned-first-timer access against the real relationships.
  - [x] Implement cell-group create/list and role-scoped roster APIs.
  - [x] Add scoped leadership options for creation without exposing a general user directory.
  - [x] Give Membership Leads and Call Centre Members basic read-only Cell Group data for assignment without roster access.
  - [x] Allow an Area Leader to create a cell only under their own supervision and require an eligible selected Cell Leader.
  - [x] Implement direct existing-member creation for Cell Leaders in led cells and Area Leaders throughout supervised cells.
  - [x] Restrict first-timer Cell Group assignment/reassignment to Call Centre Members, Membership Leads, Coordinators, and Admins.
  - [x] Implement atomic, same-cell-idempotent first-timer assignment and stage transition.
  - [x] Implement validated current-membership `cell_group_id` filtering on the first-timer pipeline without bypassing role scope.
  - [x] Restrict the dedicated Integration action to Admin, Coordinator, and Membership Lead after validating a linked active member.
  - [x] Verify Call Centre Members, Cell Leaders, and Area Leaders cannot mark Integrated.
  - [x] Implement Area Leader bulk transfer of existing members and first-timers only between cells under their supervision.
  - [x] Make bulk transfers atomic, preserve old membership/activity history, and restart first-timer retention on reassignment/transfer.
  - [x] Return target-cell capacity warnings without blocking valid assignments or transfers.
  - [x] Persist deduplicated email-outbox entries for the target cell's current Cell Leader and Area Leader as part of assignment.
  - [x] Dispatch assignment emails immediately after commit through Google SMTP; keep failed deliveries retryable without rolling back the assignment.
  - [x] Verify unrelated leaders receive no email and reassignment notifies the newly selected cell's leaders.
  - [x] Allow the assigned Cell Leader and supervising Area Leader to view and append notes for linked first-timers while keeping stage transitions read-only.
  - [x] Revoke previous leaders' first-timer/note access immediately on Cell Group reassignment.
  - [x] Implement member inactivation and reactivation without history loss.
  - [x] Preserve immutable source while exposing the correct post-Integration roster badge state.
  - [x] Verify multi-cell Cell Leader access and full supervising Area Leader action boundaries server-side.
  - [x] Cover directory, roster, assignment, Integration, transfer, capacity, outbox, delivery/retry, scope changes, and transaction rollback with automated tests.

- [x] **Backend 3.3 — Leadership assignment and revocation API**
  - [x] Implement a role-scoped Cell Group detail endpoint that immediately reflects leadership changes.
  - [x] Implement Cell Leader assignment/replacement.
  - [x] Implement Area Leader assignment/replacement.
  - [x] Enforce Coordinator/Admin and assigned-Area-Leader permissions.
  - [x] Make reassignment atomic and preserve previous leaders' accounts.
  - [x] Permit Cell Leaders to lead multiple cells and the assigned Area Leader to lead that supervised cell.
  - [x] Reject inactive/incompatible candidates, Area Leader leadership outside their supervision, incompatible Area Leader reassignment, and undeclared fields.
  - [x] Verify a previous leader loses access only to the reassigned cell and retains other led-cell access.
  - [x] Cover leadership services, endpoints, permissions, invariants, rollback, response freshness, and access revocation with automated tests.

### Frontend

- [x] **Frontend 3.1 — Cell group directory**
  - [x] Display group name, Cell/Area Leaders, schedule, location, capacity, and role-appropriate member count.
  - [x] Implement cell-group creation for Admins and Coordinators.
  - [x] Implement Area Leader cell creation under their own supervision with a required Cell Leader picker.
  - [x] Give Membership Leads and Call Centre Members a basic read-only assignment directory without roster/admin data.
  - [x] Show Cell Leaders every cell they lead and Area Leaders all supervised cells, with personal leadership and area oversight marked separately.
  - [x] Add loading, empty, retryable error, validation-error, and immediate post-creation states.
  - [x] Cover API contracts, query-cache updates, six-role access/presentation, candidate filtering, creation payloads, validation, and UI states with automated tests.

- [x] **Frontend 3.2 — Member addition, first-timer assignment, and roster**
  - [x] Implement role-protected Cell Group roster routes with loading, empty, retryable error, and invalid-id states.
  - [x] Implement direct existing-member addition for scoped roster managers.
  - [x] Implement the confirmed pipeline-to-cell assignment and reassignment flows.
  - [x] Show assignment/reassignment to Call Centre Members and Integration only to Admins, Coordinators, and Membership Leads.
  - [x] Display and filter the pipeline by current Cell Group.
  - [x] Implement Area Leader bulk transfers between supervised cells for existing and first-timer members, with church-wide Admin/Coordinator access.
  - [x] Warn at/over capacity without blocking confirmation and show that a transferred first-timer's retention window restarted.
  - [x] Display source and all four status badges correctly.
  - [x] Remove the First Timer badge after integration.
  - [x] Keep inactive members visible and implement reactivation.
  - [x] Synchronize pipeline, details, rosters, and directory counts without a full reload.
  - [x] Cover API contracts, route/role boundaries, member creation, assignment, Integration, status changes, transfer confirmation, capacity/retention feedback, and cache synchronization with automated tests.

- [x] **Frontend 3.3 — Leadership management**
  - [x] Implement church-wide leadership management for Admins and Coordinators.
  - [x] Implement Cell Leader reassignment for Area Leaders across their supervised cells.
  - [x] Filter leader pickers to Cell Leaders plus the selected cell's assigned Area Leader.
  - [x] Reflect assignments immediately in directories and roster headers.
  - [x] Explain and handle the invariant error when changing an Area Leader who also leads that cell.

- [x] **Phase 3 gate — Member addition, Call Centre assignment, restricted Integration, basic assignment-directory access, retention-resetting transfer, capacity warnings, Area Leader cell creation/bulk transfer, multi-cell leadership, supervised Area Leader dual leadership, and invariant-safe reassignment work end to end.**

---

## Phase 4 — Attendance, Status Tracking & Welfare Check-Ins

### Backend

- [x] **Backend 4.1 — Attendance model and API**
  - [x] Implement `AttendanceSubmission`, transfer-aware `AttendanceRecord`, and bulk complete-roster attendance submission.
  - [x] Record every omitted roster member absent, including inactive members, without retroactively including members who joined after the meeting.
  - [x] Allow regular, special, and makeup meetings while rejecting future dates.
  - [x] Enforce the seven-day correction window from the initial submission without resetting it.
  - [x] Implement `CanViewFirstTimerCellActivity` against the linked first-timer member and cell relationships.
  - [x] Implement retrieval by cell and meeting date with missing submissions distinct from explicit absences.
  - [x] Update existing records instead of creating duplicates.
  - [x] Enforce church-wide Admin/Coordinator access and submission permissions across all cells personally led or supervised by a Cell/Area Leader.
  - [x] Persist permanent rolling four-meeting retention achievement per first-timer assignment and restart it on transfer.
  - [x] Keep member, membership, and attendance records audit-only in Django Admin so Phase 4 invariants cannot be bypassed.

- [x] **Backend 4.2 — At-Risk/Critical status engine**
  - [x] Compute Active, At-Risk, and Critical from explicit submitted records.
  - [x] Apply the 3-absence and 6-absence thresholds exactly.
  - [x] Ensure missing submissions do not count as absences.
  - [x] Reset a returning member to Active after a recorded presence.
  - [x] Keep inactive members `Inactive` while continuing to store their attendance, and suppress their status alerts until explicit reactivation.
  - [x] Start a fresh attendance streak after explicit reactivation while retaining inactive-period attendance history.
  - [x] Preserve the person-level absence streak across cell transfers.
  - [x] Record every automated and manual status transition in order with its source and actor/submission context.

- [x] **Backend 4.3 — Welfare check-in model and API**
  - [x] Implement transfer-aware `CareCheckIn`, creation, chronological history, creator-only scoped editing, and Admin-only auditable soft deletion.
  - [x] Reject future check-in dates.
  - [x] Snapshot member status when each check-in is logged.
  - [x] Enforce cell-scoped read/write permissions.
  - [x] Provide a scoped general member activity endpoint combining profile, retention, attendance, transitions, and non-deleted welfare history.
  - [x] Implement read-only first-timer cell activity access.
  - [x] Cap Membership Lead activity data and its reported status at the first four submitted post-assignment meetings, excluding post-cutoff created/edited welfare data without exposing the wider roster.

- [x] **Backend 4.4 — Status-change alerts**
  - [x] Implement user-scoped notifications, unread count, and idempotent mark-as-read behavior.
  - [x] Generate in-app and email alerts only on transitions into At-Risk or Critical.
  - [x] Notify each unique active Cell Leader, Area Leader, Coordinator, and Admin once; deduplicate a user who holds both cell and area responsibility.
  - [x] Prevent duplicate alerts during unchanged recomputations while allowing fresh alerts for genuine later transitions.
  - [x] Verify unrelated and inactive leaders receive no alert.
  - [x] Route alerts to current responsible leadership when historical attendance is submitted or corrected after transfer.
  - [x] Keep attendance, status transitions, and in-app notifications committed when email fails, with a retryable outbox entry and management command.
  - [x] Treat rendering/template failures as retryable outbox failures.
  - [x] Verify the absence-to-alert-to-check-in flow end to end through the APIs.

### Frontend

- [x] **Frontend 4.1 — Weekly attendance check-in**
  - [x] Implement a scoped Cell Group selector, non-future meeting date selection, and per-member attendance controls.
  - [x] Persist the selected Cell Group/date in the URL and add a roster-to-attendance shortcut.
  - [x] Submit attendance in bulk and restore saved state on reload.
  - [x] Distinguish unrecorded rows in a missing submission from submitted absences and explain that omitted members will be recorded absent.
  - [x] Enforce the backend-provided seven-day correction lock in the interface.
  - [x] Allow Cell Leaders across every cell they lead and Area Leaders across every cell they supervise.
  - [x] Refresh the affected roster cache after submission and expose assignment-retention fields in the frontend contract.
  - [x] Cover the attendance API, query cache, route, page states, bulk submission, restoration, correction lock, scoped cell switching, future-date guard, and roster shortcut with frontend tests.

- [x] **Frontend 4.2 — Roster status indicators**
  - [x] Display Active, At-Risk, Critical, and Inactive states correctly.
  - [x] Add status summaries and filtering without removing inactive members from the roster.
  - [x] Sort by care priority (`Critical`, `At-Risk`, `Active`, `Inactive`) and then alphabetically.
  - [x] Show a recoverable empty state when a selected status has no members.
  - [x] Synchronize changed statuses into the roster cache immediately after attendance submission, then revalidate against the backend.
  - [x] Cover badge states, care-priority ordering, filters, empty filter results, and attendance-to-roster cache synchronization with frontend tests.

- [x] **Frontend 4.3 — Welfare check-in UI**
  - [x] Implement a scoped member-care route and link it from each Cell Group roster.
  - [x] Implement check-in logging with a today-defaulted, non-future date and required welfare notes.
  - [x] Combine transfer-aware attendance, status transitions, and welfare check-ins into one chronological timeline.
  - [x] Add creator-only editing and capability-driven Admin deletion with confirmation and audit-trail messaging.
  - [x] Update check-in history immediately after creation, editing, or deletion and revalidate it against the backend.
  - [x] Enforce actions across all personally led cells, including eligible Area Leaders acting as Cell Leader.
  - [x] Add linked cell activity to first-timer details without requesting it for unassigned first-timers or Call Centre Members.
  - [x] Show Membership Leads a read-only timeline capped at the first four post-assignment meetings with a clear cell-ministry handoff message.
  - [x] Cover API contracts, query-cache synchronization, combined activity, role/capability actions, mutations, routes, roster navigation, and capped first-timer visibility with frontend tests.

- [x] **Frontend 4.4 — Notification inbox**
  - [x] Implement a responsive header notification icon and accurate unread badge with a `99+` visual cap.
  - [x] Display the current user's newest-first API inbox with distinct At-Risk/Critical and read/unread states.
  - [x] Add loading, empty, retryable error, Escape, outside-click, and route-change behavior.
  - [x] Refresh on focus, poll every 60 seconds, and refresh after attendance submission.
  - [x] Optimistically mark a notification read with rollback on failure.
  - [x] Navigate to the relevant member-care profile after read-request settlement, including when that request fails.
  - [x] Verify behavior for Coordinator, Area Leader, and Cell Leader roles.
  - [x] Cover notification API contracts, polling, optimistic success/rollback, badge counts, inbox states, interactions, role rendering, and member navigation with frontend tests.

- [x] **Phase 4 gate — Three submitted absences trigger At-Risk, notify each unique leader once (including dual-leadership deduplication), navigate the alert to the scoped member-care profile, and support a recorded welfare check-in visible in the combined timeline.**

---

## Phase 5 — Reporting Dashboard

### Backend

- [x] **Backend 5.1 — Aggregate reporting endpoint**
  - [x] Implement `GET /api/reports/summary/` as the single dashboard/report aggregate call.
  - [x] Return current/previous-month first-timer totals, the all-time six-stage funnel, and overdue follow-ups using the 7-full-day rule.
  - [x] Return monthly and all-time conversion with numerator/denominator/one-decimal rates and percentage-point change from the previous month.
  - [x] Calculate Monday–Sunday weekly and weighted trailing-four-week attendance across all submitted meetings, including special/makeup dates and Inactive roster members.
  - [x] Calculate current At-Risk/Critical counts, weekly transition events, welfare completion, per-cell comparisons, and the ordered needs-attention list.
  - [x] Count non-deleted recent welfare records across historical memberships while attributing current care responsibility to the member's current cell.
  - [x] Aggregate first-timer retention from `retained_at` on only the current assignment epoch, including currently assigned Integrated/Inactive first-timer members and excluding unassigned first-timers.
  - [x] Enforce Admin/Coordinator church scope, Area Leader supervised-cell scope, Cell Leader led-cell scope, Membership Lead first-timer-only scope, and Call Centre Member basic-pipeline-only scope server-side.
  - [x] Omit unauthorized response sections and reject unsupported summary filters.
  - [x] Verify exact figures, boundary behavior, scope isolation, and constant query count against deterministic seeded tests.

### Frontend

- [x] **Frontend 5.1 — Role-scoped dashboard**
  - [x] Implement at-a-glance summary cards at `/dashboard`.
  - [x] Default conversion to monthly, show percentage-point change from last month, and add the all-time toggle.
  - [x] Add role-authorized quick-action buttons to operational pages and `/reports`.
  - [x] Render the correct dashboard subset for all six roles, including basic pipeline metrics for Call Centre Members.

- [x] **Frontend 5.2 — Detailed reports**
  - [x] Implement the detailed reporting workspace at `/reports`.
  - [x] Implement the six-stage funnel, status changes, cell comparison table, retention, and needs-attention list.
  - [x] Link needs-attention entries to the correct member profiles.
  - [x] Prevent Call Centre Members from seeing `/reports` navigation or opening the route.
  - [x] Cross-check displayed figures against deterministic pipeline, roster, attendance, status-history, and welfare fixtures in automated tests.

- [ ] **Phase 5 gate — Stakeholder/QA has manually cross-verified dashboard figures against underlying records.**

---

## MVP Completion

- [ ] All Phase 0–5 chunks and gates are complete.
- [ ] The bootstrap Admin is management-command-only, and invitation → acceptance → profile completion → first login passes end-to-end testing for every permitted inviter/role combination.
- [ ] The complete public intake → follow-up → cell assignment → attendance → alert → care → reporting journey passes end-to-end testing.
- [ ] A clean environment can deploy and run Oikos using the documented Docker workflow.
- [ ] The single-campus MVP is ready for stakeholder demonstration.

---

## Phase 6 — Post-MVP Stretch Work

These items are not required to mark the MVP complete.

- [ ] **Stretch 6.1 — SMS/WhatsApp follow-up notifications**
  - [ ] Confirm provider, pricing, consent, and delivery requirements.
  - [ ] Add background job processing and provider integration.

- [ ] **Stretch 6.2 — First-timer QR self-registration**
  - [ ] Design the guest-operated flow separately from usher intake.
  - [ ] Add the required consent, rate-limiting, and spam protections.

- [ ] **Stretch 6.3 — Multi-campus/multi-tenancy support**
  - [ ] Define tenant boundaries and data migration strategy.
  - [ ] Enforce campus scope throughout permissions and reporting.

- [ ] **Stretch 6.4 — CSV report exports**
  - [ ] Define exportable reports and role scopes.
  - [ ] Implement and verify safe CSV generation.
