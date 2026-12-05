# CHH School Management System — Agile User Stories

## Epic 1: Centralized Identity & Unified Auth (Features 1 & 2)
- **US-1.1:** As a user who teaches at School A and has children in School A and School B, I can maintain one global account (`users`) with scoped roles (`user_school_roles`) so I never manage duplicate logins.
- **US-1.2:** As any user (admin, teacher, student, parent, guard, driver), I can log in using Email, Phone, Employee ID, or Scholar ID with rate limiting and safe school disambiguation.
- **US-1.3:** As a logged-in user, my session uses a short-lived Access JWT (`15m`) and an `httpOnly` Refresh Token cookie (`7d`) with rotation and reuse detection.

## Epic 2: Class-Gated Student Access & Promotion (Feature 3)
- **US-2.1:** As a School Admin, students in Nursery–Class 4 have `allow_student_login = FALSE` so only their parents can access their portal.
- **US-2.2:** As a Class 5–12 student (or their parent), I can verify the student's own phone via OTP and activate independent student login while preserving parent access.
- **US-2.3:** As a School Admin, promoting a student from Class 4 to Class 5 creates a new academic year enrollment (preserving history) and unlocks login eligibility without auto-creating credentials.

## Epic 3: Secure Cross-School Transfer (Feature 4)
- **US-3.1:** As a Target School Admin, I can initiate a student transfer request using source school code, scholar number, and DOB without viewing source private records.
- **US-3.2:** As a Parent/Student, I grant explicit OTP consent so only an allowlisted profile snapshot is shared and logged in `audit_logs`.

## Epic 4: Approval-First Onboarding (Feature 5)
- **US-4.1:** As an Applicant (student, teacher, staff), my application starts in `pending` state until OTP and documents are verified (`verified`).
- **US-4.2:** As a School Admin, approving a verified application atomically generates a unique Scholar/Employee ID, provisions/links the global account and role, and handles concurrent/duplicate clicks idempotently.

## Epic 5: Attendance, Fees & Academics (Phases 3–5)
- **US-5.1:** As a Teacher/Admin, I can mark bulk class attendance idempotently (`ON CONFLICT` upsert) and track teacher/guard/driver attendance with check-in/out times.
- **US-5.2:** As a Parent/Admin, I can pay student fees via Razorpay (UPI/Card/Netbanking/EMI) or cash with integer-paisa accounting, idempotency keys, HMAC verification, and auto-generated receipts.
- **US-5.3:** As a Teacher/Admin, I can manage conflict-free timetables, exams, bulk marks, published results, homework, and school events/vacations.
