# School Admin Web ERP — Complete Module Guide (Phases 0–12)

Multi-tenant School Admin ERP workspace (`web/` + `backend/`), isolated strictly per `schoolId` (`requireSchoolRole('admin')`, `requireActiveLicense`, `requireFeature`, `requirePermission`), with audit logging on every mutation and Apple-inspired Dark/Light UI.

## Quick Setup & Seed

```zsh
npm --prefix backend run migrate
npm --prefix backend run seed
npm --prefix backend run seed:erp
npm --prefix backend run dev
npm --prefix web run dev
```

Demo School Admin account: `admin@chhdemo.edu.in` / `DemoPass@123` (or click **School Admin** under *Dev Demo Quick Fill* at `http://localhost:5173`).

---

## API Routes Summary (`/api/v1/schools/:schoolId/admin`)

### Phase 0 — Foundation & License Guard
- `GET /session-meta` — School metadata, subscription license status/expiry, licensed modules, and RBAC permission map
- `GET /dashboard` — Active students, teachers, staff, applications & fee stats
- `GET|POST /support-tickets` — Billing/license support requests (accessible even when license is expired/locked)

### Phase 1 — Academic Setup (`/erp/setup`)
- `GET|POST /academic-years`, `PATCH /academic-years/:yearId` — Create, close, set current year
- `GET|POST /classes`, `PATCH|DELETE /classes/:classId`
- `GET|POST /sections`, `PATCH|DELETE /sections/:sectionId` — Assign `classTeacherId`
- `GET|POST /subjects`, `DELETE /subjects/:subjectId`
- `GET|POST /class-subjects`, `DELETE /class-subjects/:mappingId`
- `GET|POST /grading-scales`, `DELETE /grading-scales/:scaleId`
- `GET|PUT /working-days`, `GET|POST /holidays`, `DELETE /holidays/:holidayId`

### Phase 2 — People Directory (`/erp/people`)
- `GET|PATCH /admin/students`, `POST /erp/people/students`
- `GET|PATCH /admin/teachers`, `POST /erp/people/teachers`
- `GET|PATCH /admin/staff`, `POST /erp/people/staff` (guard, driver, clerk, peon)
- `GET|POST /erp/people/parents`, `POST /erp/people/parents/link-student`, `DELETE /erp/people/parents/:parentId/students/:studentId`
- `GET /erp/people/members`, `PATCH /admin/members/:userId/roles` — Multi-role toggle
- `POST /erp/people/users/:userId/reset-credential` — Generate temporary password
- `POST /erp/people/bulk-import`, `POST /erp/people/media/sign-upload`

### Phase 3 — Admissions, Promotion & TC (`/erp/lifecycle`)
- `GET|POST /enquiries`, `PATCH|DELETE /enquiries/:enquiryId`, `POST /enquiries/:enquiryId/convert`
- `POST /applications`, `POST /applications/:appId/admit` (allots admission number & class/section)
- `POST /promote` — Bulk promote students to target year/class/section
- `GET|POST /transfer-certificates` — Issue TC & alumni graduation
- `GET /transfers` — Cross-school transfers overview

### Phase 4 — Attendance & Leaves (`/erp/attendance`)
- `GET /students`, `POST /students/bulk`
- `GET /employees`, `POST /employees/bulk`
- `GET /summary` — Daily/monthly counts & low-attendance alerts
- `GET /leaves`, `PATCH /leaves/:leaveId`

### Phase 5 — Timetable (`/erp/timetable`)
- `GET|POST /periods` — Bell timings & breaks
- `GET|POST /slots`, `DELETE /slots/:slotId` — Section, teacher, and room clash detection
- `GET|POST /substitutes`, `DELETE /substitutes/:subId`

### Phase 6 — Exams & Results (`/erp/exams`)
- `GET|POST /exams`, `PATCH /exams/:examId/state` (`marksLocked`, `isPublished`)
- `GET|POST /exams/:examId/schedule`
- `GET /exams/:examId/marks-sheet`, `POST /exams/:examId/marks/bulk`
- `GET /exams/:examId/results` — Computed totals, percentages, school grading scale grades & class rank

### Phase 7 — Fees, Payroll, Expenses & Daybook (`/erp/finance`)
- `GET|POST /heads`, `GET|POST /structures`, `POST /invoices/generate`
- `GET /dues`, `PATCH /dues/:feeId/adjust` (discount/fine), `POST /collect` (issues receipt)
- `GET /payments`, `POST /payments/:paymentId/refund`
- `GET|POST /expenses`, `DELETE /expenses/:expenseId`
- `GET|POST /payroll`, `PATCH /payroll/:slipId/pay`, `GET /daybook`

### Phase 8 — Communication (`/erp/communication`)
- `GET|POST /notices`, `DELETE /notices/:noticeId`
- `GET|POST /templates`, `DELETE /templates/:templateId`
- `GET|POST /events`, `DELETE /events/:eventId`

### Phase 9 — Transport (`/erp/transport`)
- `GET|POST /routes`, `PATCH /routes/:routeId`
- `GET|POST /routes/:routeId/stops`, `DELETE /stops/:stopId`
- `GET|POST /assignments` (optional monthly transport fee invoice creation)

### Phase 10 — Extras (`/erp/extras`)
- `GET|POST /library/books`, `GET|POST /library/issues`, `POST /library/issues/:issueId/return`
- `GET|POST /inventory`, `POST /inventory/:itemId/adjust`
- `GET|POST /gate-passes`, `PATCH /gate-passes/:gateId/exit`

### Phase 11 — School Website CMS (`/erp/cms`)
- `GET|PUT /site` — Profile, logo, banners, gallery, contacts, publish toggle
- `POST /pages`, `DELETE /pages/:pageId`

### Phase 12 — Analytics, Settings, Audit & RBAC (`/erp/reports`)
- `GET /analytics`, `GET /exports/:dataset` (`students|dues|attendance|audit` CSV/Excel download)
- `GET|PUT /settings`, `GET /admin/audit-logs`, `GET|PUT /permissions-matrix`

## Running Verification Tests

```zsh
npm --prefix backend run lint
npm --prefix backend test
npm --prefix web run lint
npm --prefix web run build
```
