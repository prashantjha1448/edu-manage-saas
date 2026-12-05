# CHH School Management System — Project Progress

## Verified Current State (from Repo Inspection)
- **Monorepo Layout:** `backend/` (active), `docs/` (active), `frontend/` (**currently empty — 0 files**), `mobile/` (not created yet).
- **Server & Tooling:** Node.js 24 + Express 5 (ES modules) on port `8000`, `eslint` (`0` errors), `prettier`, `node --test` (`70/70` passing across 24 suites), Docker + Compose + GitHub Actions CI/CD.
- **Databases & External Integrations:**
  - **PostgreSQL (Neon):** Migrations `001`–`018` all applied (`31+` tables + `018` transport/profile columns).
  - **MongoDB (Mongoose):** Optional graceful connect (`Notification`, `SocialPost`).
  - **Redis (`ioredis`):** Cache-aside (`300s` TTL) + hybrid distributed rate limiter with `MemoryStore` fallback.
  - **Cloudinary:** SHA-1 direct signed upload params (`utils/cloudinary.js`).
  - **Razorpay:** Order creation, checkout & webhook `rawBody` HMAC-SHA256 verification, integer-paisa ledger, idempotent capture, receipts.

## Completed Modules (`backend/src/modules/`)
1. `auth` — Global login (email / phone / employee_code / scholar_number), bcrypt, Access JWT (`15m`) + rotating Refresh Cookie (`7d`), `requireSchoolRole` (`x-school-id` / `:schoolId`).
2. `schools` — School registration + academic years, classes (`allow_student_login`), sections, subjects.
3. `students` — Class-gated login eligibility (Nursery–4 blocked, 5–12 OTP activation), academic promotion transaction.
4. `transfers` — Cross-school student transfer with OTP consent, strict allowlist snapshot, audit log.
5. `onboarding` — Approval-first workflow (`pending → verified → approved/rejected/resubmit`) with `FOR UPDATE` locks & idempotency.
6. `attendance` — Bulk student attendance upsert + employee (`teachers` + `staff`) attendance.
7. `fees` — `fee_structures`, `student_fees`, Razorpay + cash `payments`, `receipts`.
8. `academics` — `class_subjects`, conflict-free `timetables`, `exams` (`is_published`), `marks`, `homework`, `school_events`.
9. `notifications` — MongoDB personal notifications, role broadcast, social activity/announcements feed + likes.
10. `profiles` — User bio/avatar, teacher bio, student photo, Cloudinary signed upload params.
11. `transport` — `bus_routes`, `bus_stops`, `student_bus_assignments`.
12. `admin` — Dashboard stats, paginated lists, updates, role management, PG `audit_logs`.
13. `otp` & `audit` — Shared OTP verification & audit logging helpers.

## Pending / Gaps vs Part A & Part B Spec
- **A1 Identity & Context Middleware:**
  - `login` client check (`web` vs `mobile`, rejecting `admin` on `mobile` with `403`).
  - `GET /api/v1/me/contexts` returning structured active contexts (`teacher`, `student`, `parent` with children list, `guard`, `driver`).
  - Active context middleware verifying `X-Context-Type` + `X-Context-Id` ownership in DB (including `parent_student_relationships` for child switching).
- **A2 Missing SQL Tables / Columns:**
  - `leaves` (teacher/staff leave requests & web approval)
  - `salary_slips` (view on mobile, process on web)
  - `class_tests` & `class_test_marks` (or test scores), `homework_submissions`, `projects`
  - `bus_trips` (driver trip logs & pickup/drop events), `gate_logs` (guard visitor/gate logs)
  - Cloudinary `*_public_id` columns alongside existing `*_url` columns in SQL
  - Dedicated `holidays` table (or mapping clearly via `school_events`) + MongoDB audit log sync
- **A4 Missing APIs:** Leave, salary view/process, class tests, homework submissions, projects, performance summary, driver trips, guard gate logs & pickup verification.
- **A5 Quality & Contract:** Swagger/OpenAPI docs, seed script (demo school + demo Play review accounts), `docs/API_CONTRACT.md`.
- **Frontend & Mobile:** Verify actual React `frontend/` location (directory currently empty); build Flutter app in `mobile/` after Part A sign-off (`M0`–`M6` + Play compliance).
