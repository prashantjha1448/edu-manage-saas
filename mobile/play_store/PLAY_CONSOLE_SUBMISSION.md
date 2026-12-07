# Google Play Console Submission Dossier — CHH School Connect

## 1. Store Listing Metadata
- **Application Name:** CHH School Connect
- **Package / Application ID:** `com.chhschool.mobile`
- **Short Description (76 chars, max 80):**
  `School portal for teachers, parents, students, guards, and bus drivers.`
- **Full Description:**
  `CHH School Connect is the official mobile companion for schools using the CHH School Management System. Designed with strict multi-tenant school isolation and role-based access control, the app provides dedicated workspaces for five authorized mobile roles:`

  `• Teachers: Mark class attendance, publish homework, enter exam marks, track class schedules, apply for leave, and view protected salary slips.`
  `• Parents & Guardians: Switch seamlessly between multiple children (or dual Teacher + Parent profiles), monitor attendance, homework, exam results, bus routes, and pay school fees securely via Razorpay.`
  `• Students (Class 5+ with Parent/School OTP Activation): View daily timetable, homework, attendance records, exam marksheets, and assigned bus stops.`
  `• Security Guards: Log visitor entries, student late arrivals/early exits, and verified parent pickups.`
  `• Bus Drivers: View assigned routes and stops and manage active morning/afternoon trips with foreground-only trip tracking.`

  `Built for student privacy: no ads, no cross-school data sharing, encrypted credential storage, and clear privacy and account deletion controls.`
- **Category:** Education
- **Tags:** School Management, Education, Attendance, Parents, Teachers
- **Contact Email:** `support@chhschool.edu.in`
- **Privacy Policy URL:** Hosted copy of `mobile/legal/privacy-policy.html` (configure `PRIVACY_POLICY_URL` via `--dart-define` at release build time)
- **Account Deletion URL:** Hosted copy of `mobile/legal/account-deletion.html` (configure `ACCOUNT_DELETION_URL` via `--dart-define` at release build time)

## 2. Visual Assets Prepared in `mobile/play_store/assets/`
- **App Icon (512x512 PNG):** `mobile/play_store/assets/icon_512x512.png`
- **Feature Graphic (1024x500 PNG):** `mobile/play_store/assets/feature_graphic_1024x500.png`
- **Phone Screenshots:** Capture 4–8 screenshots (`1080x2400` or `1080x1920`) on a physical Android device or Android Emulator for: Login, Context Switcher, Teacher Attendance, Parent Fee Ledger, Student Results, Driver Trip, Privacy & Account Deletion. *(Not yet captured — requires live emulator/device run.)*
- **Tablet Screenshots:** Capture `7-inch` and `10-inch` screenshots if targeting tablet featured placement.

## 3. Target Audience & Families Policy Declaration
- **Target Age Group:** `13-15`, `16-17`, and `18+` (or `All Ages` with Mixed-Audience / Parents & Educators focus; **recommend selecting `13-15`, `16-17`, `18+`** since Nursery–Class 4 students are blocked from independent login by server-side `allow_student_login = FALSE` and only Parents/Teachers/Staff use the app for younger children).
- **Important Note for Play Console:** Do **not** declare the app as "Designed Primarily for Children" under 13, because primary users are Parents, Teachers, Guards, Drivers, and Class 5+ (10–18) school-provisioned students. Still ensure **zero ads (`AD_ID` removed in manifest)**, zero behavioral tracking, and strict Families-grade data minimization.

## 4. Content Rating (IARC Questionnaire)
- **Category:** Utility, Productivity, Communication, or Other (Education Portal)
- **Violence / Sexual Content / Profanity / Controlled Substances / Gambling:** None (No)
- **User-to-User Interaction:** School-moderated teacher announcements feed only; no open public chat or anonymous user-generated content.
- **Location Sharing:** Driver operational trip location only (not shared publicly between users).
- **Digital Purchases:** Physical/real-world educational fee payments only (Razorpay).

## 5. Data Safety Form Mapping
- **Does the app collect or share any required user data types?** Yes (Collects; Does NOT share with third parties for ads/marketing; Does NOT sell data).
- **Is all data encrypted in transit?** Yes (HTTPS/TLS enforced via `network_security_config.xml` in release builds).
- **Can users request that their data be deleted?** Yes (In-app Account Deletion screen + external deletion webpage).
- **Data Types Collected:**
  1. **Personal Info** (Name, Email address, Phone number, User IDs/Scholar/Employee IDs): App functionality, Account management. Optional/Required per school provisioning.
  2. **Financial Info** (Purchase history — school fee invoices/receipts; payment processing handled by Razorpay without storing cards/CVV): App functionality.
  3. **Location** (Approximate & Precise — **Collected ONLY for Driver role during active foreground bus trips**, optional for other roles / never collected for students/parents): App functionality.
  4. **Photos** (User-selected profile/student avatars via Android Photo Picker): App functionality (optional).
  5. **App Info & Diagnostics** (Basic non-PII HTTP status/error telemetry): App functionality, Security/fraud prevention.

## 6. App Access Instructions & Reviewer Demo Accounts
> **Important:** Ensure a staging/demo backend environment is reachable from Google Play reviewers' devices with `npm --prefix backend run seed` executed (never use real school production data or real student PII).
> Default seeded demo password (`backend/src/scripts/seed.js`): `DemoPass@123` (School Code: `CHH-DEMO`).

| Role | Identifier | Password | Notes for Play Reviewer |
|---|---|---|---|
| **Teacher** | `teacher@chhdemo.edu.in` (`TCH-DEMO-01`) | `DemoPass@123` | Opens Teacher Workspace (Attendance, Homework, Marks, Leaves, Salary Slips). |
| **Student** | `student@chhdemo.edu.in` (`SCH-DEMO-01`) | `DemoPass@123` | Opens Student Portal (Class 8-A: Attendance, Timetable, Homework, Results, Bus, Fees). |
| **Parent** | `parent@chhdemo.edu.in` | `DemoPass@123` | Opens Parent Portal linked to `SCH-DEMO-01` (Fees, Attendance, Results, Bus, Child Eligibility). |
| **Teacher + Parent (Dual Role)** | `dual@chhdemo.edu.in` (`TCH-DEMO-02`) | `DemoPass@123` | After login, shows Profile Picker (`Teacher` and `Parent -> Ananya Demo Child SCH-DEMO-02`). Tap the **Switch** button in the top Context Bar to switch between Teacher and Parent contexts. |
| **Guard** | `guard@chhdemo.edu.in` (`GRD-DEMO-01`) | `DemoPass@123` | Opens Security Guard Desk (Gate Entry Logs, Leaves, Salary Slips). |
| **Driver** | `driver@chhdemo.edu.in` (`DRV-DEMO-01`) | `DemoPass@123` | Opens Driver Console (Route `R-01`, Start/End Trip with foreground location disclosure). |

## 7. Permission Declarations (Play Console)
- `INTERNET` / `ACCESS_NETWORK_STATE`: Required for school SaaS REST API and Razorpay fee verification.
- `POST_NOTIFICATIONS`: Requested at runtime with rationale for attendance alerts, fee receipts, and school notices.
- `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`: Requested ONLY when a Driver starts an active bus trip, preceded by a prominent disclosure dialog. **Background location (`ACCESS_BACKGROUND_LOCATION`) is NOT declared and NOT used.**
- Broad storage (`READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`), `AD_ID`, `CAMERA`, `READ_CONTACTS`, `READ_SMS`, `RECORD_AUDIO`: **NOT declared** (`tools:node="remove"` applied to `AD_ID` and legacy storage permissions).

## 8. Release Notes (v1.0.0+1)
- Initial production release of CHH School Connect for Android (API 36 target).
- Supports Teacher, Student, Parent, Guard, and Driver role workspaces with instant multi-profile and multi-child switching.
- Includes secure Keystore token storage, Razorpay school fee checkout, foreground-only driver trip tracking, and in-app privacy and account deletion controls.
