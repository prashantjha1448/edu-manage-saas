# CHH School Management System — Database ERD (`001`–`018`)

Multi-tenant PostgreSQL schema supporting global identity, school-scoped RBAC, class-gated student access, OTP-consented transfers, approval-first onboarding, attendance, Razorpay fees, academics, and bus transport.

```mermaid
erDiagram
  schools ||--o{ user_school_roles : has
  users ||--o{ user_school_roles : holds
  users ||--o{ refresh_tokens : owns

  schools ||--o{ academic_years : runs
  schools ||--o{ classes : defines
  classes ||--o{ sections : contains
  schools ||--o{ subjects : offers

  schools ||--o{ students : enrolls
  users ||--o| students : optional_login
  schools ||--o{ teachers : employs
  users ||--o{ teachers : profile
  schools ||--o{ staff : employs
  users ||--o| staff : optional_login
  users ||--|| parents : profile
  parents ||--o{ parent_student_relationships : links
  students ||--o{ parent_student_relationships : has_parents

  students ||--o{ enrollments : history
  academic_years ||--o{ enrollments : session
  classes ||--o{ enrollments : class_ref
  sections ||--o{ enrollments : section_ref

  schools ||--o{ onboarding_applications : receives
  schools ||--o{ student_transfers : source_or_target
  students ||--o{ student_transfers : transferred

  students ||--o{ student_attendance : daily
  enrollments ||--o{ student_attendance : session_ref
  teachers ||--o{ employee_attendance : logs
  staff ||--o{ employee_attendance : logs

  schools ||--o{ fee_structures : configures
  enrollments ||--o{ student_fees : billed
  fee_structures ||--o{ student_fees : template
  student_fees ||--o{ payments : paid_via
  payments ||--|| receipts : generates

  academic_years ||--o{ class_subjects : year
  classes ||--o{ class_subjects : class_ref
  subjects ||--o{ class_subjects : subject_ref
  teachers ||--o{ class_subjects : taught_by

  sections ||--o{ timetables : schedule
  teachers ||--o{ timetables : teaches
  exams ||--o{ marks : records
  enrollments ||--o{ marks : student_exam
  classes ||--o{ homework : assigned
  schools ||--o{ school_events : calendar
  schools ||--o{ audit_logs : audits

  schools ||--o{ bus_routes : operates
  staff ||--o{ bus_routes : drives
  bus_routes ||--o{ bus_stops : has_stops
  students ||--o{ student_bus_assignments : rides
  bus_routes ||--o{ student_bus_assignments : assigned_route
  bus_stops ||--o{ student_bus_assignments : board_at
```

## Migration Inventory
| Migration | Tables / Changes |
|---|---|
| `001`–`006` | `schools`, `users`, `academic_years`, `classes`, `sections`, `subjects` |
| `007` | `students` |
| `008` | Global `users` (`phone`, nullable `email`/`password_hash`, functional indexes) + `user_school_roles` |
| `009` | `teachers`, `staff` (+ standalone `employee_code` lookup indexes) |
| `010` | `parents`, `parent_student_relationships` |
| `011` | `classes.allow_student_login`, `idx_students_scholar_number`, `enrollments` |
| `012` | `onboarding_applications`, `student_transfers`, `otp_verifications` |
| `013` | `refresh_tokens` |
| `014` | `audit_logs` |
| `015` | `student_attendance`, `employee_attendance` |
| `016` | `fee_structures`, `student_fees`, `payments`, `receipts` |
| `017` | `class_subjects`, `timetables`, `exams`, `marks`, `homework`, `school_events` |
| `018` | `users` (`avatar_url`, `bio`), `students.photo_url`, `teachers.bio`, `bus_routes`, `bus_stops`, `student_bus_assignments` |
