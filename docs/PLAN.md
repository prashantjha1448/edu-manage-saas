# SchoolHub Enterprise Architecture & Phased Implementation Plan

## 1. Repository & Database Audit Summary

### 1.1 Existing Working Architecture (Verified)
- **Database (Neon PostgreSQL, migrations `001`–`038`):**
  - Core multi-tenancy & identities: `schools`, `users`, `user_school_roles`, `refresh_tokens`, `audit_logs`, `otp_verifications`.
  - Dynamic academic structure (`003`–`006`, `011`, `037`, `038`): `academic_years`, `classes` (`is_active`, optional `academic_year_id`, `allow_student_login`), `sections` (`VARCHAR(50)`, `display_order`, `is_active`, `class_teacher_id`), `subjects`, `enrollments`, `class_subjects`, `timetables`, `exams`, `exam_schedules`, `marks`, `homework`, `class_tests`, `projects`.
  - Operations & finance (`015`–`027`, `037`): `student_attendance` (`enrollment_id`, unique per `(student_id, attendance_date)`), `employee_attendance` (`teacher_id` / `staff_id` arc), `leaves`, `fee_heads`, `fee_structures`, `student_fees`, `payments`, `receipts`, `school_expenses`, `salary_slips`, `bus_routes`, `bus_stops`, `student_bus_assignments`, `bus_trips`, `gate_logs`, `library_books`, `library_issues`, `inventory_items`, `inventory_transactions`, `school_notices`, `notification_templates`, `school_cms_pages`.
  - Platform & licensing (`030`–`035`, `037`): `platform_admins`, `plans` (`starter`, `growth`, `enterprise`), `modules`, `plan_modules`, `school_licenses`, `school_module_overrides`, `license_history`, `school_settings`, `school_role_permissions`.
- **Auth & Tenant Security:** JWT access/refresh separation, `authenticate` (`req.user.is_active`), `requireSchoolRole`, `requireContext` (mobile context ownership), `requireActiveLicense` + `requireFeature`.
- **Flutter Mobile (`mobile/`):** Consumes `/api/v1/schools/:schoolId/academic-years`, `/classes`, `/classes/:classId/sections`, `/attendance/*`, `/academics/*`, `/fees/*`, `/leaves/*`, `/salary-slips/me`.

### 1.2 Audit Findings & Gaps Addressed Across Phases
1. **Resolved in Phase 0 (Root-Cause Fixes):**
   - `phase4.attendance.js` inserted/queried non-existent `class_id` on `student_attendance` and non-existent `user_id` on `employee_attendance`; fixed to use `enrollment_id` (`bulkUpsertStudentAttendanceTx`) and `teacher_id`/`staff_id`.
   - `phase12.reportsSettings.js` & `shared.js` passed composite strings into integer `audit_logs.entity_id` (`22P02` `"Invalid input data"`), while `rbac.middleware.js` mishandled multi-role overrides and `SettingsWorkspace.jsx` lacked lazy loading + error/empty handling.
   - Rate limiters bucketed school LAN IPs together without `Retry-After`, and React lacked in-flight GET dedup, short-TTL client caching, and `429`/`5xx` exponential backoff with jitter.
   - Note on `Reports & Analytics` showing zeros on Starter: `/admin/erp/reports/analytics` required `analytics` feature which Starter disabled, while UI swallowed the 403/failed state and rendered `0`s.
2. **Phase 1 Gaps (Current Scope):**
   - **Plan/Feature Gating:** Extend `modules` & `plan_modules` (`admissions`, `custom_roles`, `departments`, `labs`, `sports`, `bookstore`, `reception`, `hostel`) so Small School (`starter`) gives School Admin all core modules without custom/department roles, while higher plans (`growth`/`enterprise`) and `school_module_overrides` unlock custom roles, departments, and add-on modules.
   - **Dynamic DB-Driven Roles & Scoped Permissions:** Add `school_departments`, `school_roles`, `school_custom_role_permissions` (view/create/edit/delete/approve/export/manage + scope `own`/`assigned_class`/`department`/`school`), `user_school_role_assignments`, and `school_admin_verifications` (Principal approval workflow for new School Admins). Update `admin.routes.js`, `auth.repository.js`, and `rbac.middleware.js` so ERP workspace access and permission union resolve on the backend.
   - **Navigation & Dashboard Redesign:** Remove `Quick Admin Actions` and `Licensed Modules` chips from `Phase0DashboardAndLicense.jsx`, hide unauthorized/plan-locked modules in `AdminWorkspace.jsx`, add **Settings → User Management → Roles & Permissions**, and power the Dashboard with real tenant database queries (with Academic Year / Class / Date filters and clean empty states).
   - **Phase 1B (Completed Before Phase 2 — Dev Seed, Staff Accounts, Sessions & Audit Logs):**
     - **Dev-Only Plan Seed (`backend/src/scripts/upgradeDemoToGrowth.js` / `npm run seed:demo-growth`):** Upgrades `CHH-DEMO` to the `growth` plan in dev without bypassing plan gating in application code (`starter` still blocks custom roles).
     - **Staff Accounts (`Settings → User Management → Staff Accounts`):** Invite-only `POST /erp/staff-accounts` (no password field, creates user in `'invited'` status with `staff`/`teacher` employee ID + DB roles + department), account lifecycle actions (`suspend`, `reactivate`, `force-logout`, single `session/revoke`, `resend-invite`), 5-tab inspection (`Profile | Roles & Effective Permissions | Devices & Active Sessions | Login History | Activity`), and append-only `login_history` recording both failed and successful logins.
     - **School Audit Logs:** Enhanced `GET /admin/audit-logs` and `GET /admin/audit-logs/:logId` (`severity`, `actor_role`, `summary`, filters, and full detail modal UI).

3. **PHASE 2 PLAN (Approved Spec — Build Next After Review):**
   - **2.1 Admission Settings:** Scholar/enrollment number format per school, configurable document policy (`Required` / `Conditional` / `School-policy` / `Optional` by board, class, and admission type), and student-login eligibility policy.
   - **2.2 Enquiry + 5-Step Application Form:** Unified Admission flow (`Enquiry → Application → Document Verification → Approval Checklist → Student Enrollment`) with parent contact OTP verification.
   - **2.3 Private Document Uploads & Verification:** Cloudinary private uploads (`public_id` + short-lived signed URLs, zero direct external URL pasting) + verification workflow (`status`, `original seen`, `notes`, `verified by/at`, `reject reason`, `re-upload request`).
   - **2.4 Transactional Enrollment Approval Checklist:** Atomic enrollment creation: student profile, generated scholar number, enrollment number, active class/section allotment, parent link, and eligible login activation; DB unique constraints preventing duplicate enrollments.
   - **2.5 Certificates Inside Admissions:** Transfer Certificate (`TC`), Migration Certificate, Character Certificate, Bonafide Certificate, and Study Certificate.
   - **2.6 People & Roles Cleanup:** Remove manual `Add Student` from People & Roles; replace Photo/Logo URL text fields with Cloudinary uploads; align scholar-number prefixes; ensure every class/section dropdown reads exclusively from the school's active academic structure.
   - **2.7 Phase 2 Verification:** Automated tests for duplicate prevention, multi-school tenant isolation, plan/role gating, and private document signed-URL access control.

4. **Later Phases (Out of Scope Today — Planned Order & Dependencies):**
   - **Phase 3 (Staff Onboarding Activation & Recovery):** Passwordless onboarding completion (OTP verification -> 24h single-use hashed password-setup link -> active account login), full invite email/SMS delivery, and Super Admin security aggregates. *(Builds on Phase 1B `staff_accounts`, `invited` status & `login_history`).*
   - **Phase 4 (Department Workspaces & Analytics):** Separate permission-gated workspaces for Library (ISBN, class-wise books, stock, fines, purchases), Accounts, Transport (fuel litres/amount per bus, maintenance, insurance), Sports, 5 Lab types, Reception (visitors/enquiries), and Admission; ensure `/reports/analytics` reflects live data for all authorized schools. *(Depends on Phase 1 plan/module flags & Phase 3 staff onboarding).*
   - **Phase 5 (Separate Examinations & Results):** Fix empty exam dropdown, theory/practical/internal marks, approval-controlled result publish, grade scales, pass/fail, report card generation, and post-promotion history preservation. *(Depends on Phase 1 academic structure & Phase 2 student enrollments).*
   - **Phase 6 (Performance & Scalability):** Measure latency/queries first, eliminate remaining N+1 queries, add composite indexes, pagination audits, Redis cache coverage, and reproducible load tests (reporting actual P50/P95/P99 metrics without artificial claims).

## 2. Phase Dependency Graph

```text
Phase 0 (Audit, docs/PLAN.md, Bug Fixes)
   └── Phase 1 (Plan/Module Gating + Dynamic DB Roles & Scoped RBAC + Nav + Real Dashboard)
         ├── Phase 2 (Single Admissions + Private Cloudinary + Certificates + Scholar Format)
         │     └── Phase 5 (Examinations, Approval Publishing & Historical Results)
         └── Phase 3 (Staff Invite/OTP/Password Setup + Append-only Login History & Devices)
               └── Phase 4 (Department Workspaces + Reports/Analytics)
                     └── Phase 6 (Query Profiling, Composite Indexes, Redis & Load Benchmarks)
```

## 3. Non-Negotiable Architecture Rules
- Never modify applied migrations (`001`–`038`); all schema changes go into sequential `039+` idempotent migrations.
- Effective access is always computed server-side as `(plan + school module overrides) ∩ (active DB role permissions + overrides)` inside the verified `req.schoolId` tenant.
- Never break existing `/schools/:schoolId/...` Flutter mobile endpoints or fixed student/parent/teacher/guard/driver login flows.
- Never show plan-locked or unauthorized modules in the sidebar or fabricate demo metrics on the Dashboard.
