# Manual Test Guide — SchoolHub Super Admin & School Onboarding (Phases 1–6)

This guide covers end-to-end manual verification of the rebuilt **Super Admin Console (`http://localhost:5174`)** and **School Web Portal (`http://localhost:5173`)**.

> [!IMPORTANT]
> **Migration Status on Neon:**
> - Migrations **`001`–`034`** are already applied on Neon DB (Phases 1–4 features work immediately).
> - Migration **`035_platform_rbac_gst_tickets_settings.sql`** is **pending approval**. Before testing Phase 5 features (`Platform Users & RBAC`, `GST Invoice / Refund`, `Ticket Thread`, `Announcements`, `Settings`, `Security Audit Center`), approve `"migrate"` and run `npm --prefix backend run migrate`.

---

## 1. Environment & Dev Servers

1. Ensure `backend/.env` has valid `NEON_DATABASE_URL`, `JWT_*` and `PLATFORM_JWT_*` secrets, and (for local testing only) optional `ALLOW_DEV_PLATFORM_2FA_BYPASS=true`.
   - When `NODE_ENV=production`, `ALLOW_DEV_PLATFORM_2FA_BYPASS=true` is rejected at startup (`validateEnv`) and ignored at login.
2. Start all three dev apps (if not already running):
   ```bash
   npm --prefix backend run dev      # http://localhost:8000
   npm --prefix superadmin run dev   # http://localhost:5174
   npm --prefix web run dev          # http://localhost:5173
   ```
3. Seed default Platform Owner (`owner@schoolhub.example` / `DemoPass@123` if configured):
   ```bash
   npm --prefix backend run seed:platform
   ```

---

## 2. Phase 1 — Minimal Navigation, Clickable Dashboard & 10-Section School Profile

1. Open `http://localhost:5174` and sign in.
2. **Sidebar & Theme:** Verify exactly 5 main sidebar links exist:
   - `Dashboard`, `Schools`, `Applications & Verification`, `Billing & Licenses`, `Support & System`.
   - Toggle Dark / Light theme in the top bar and verify persistence across reload.
3. **Global Search & Notifications:**
   - Search by school name/code/ticket from top bar; test pagination arrows and confirm SQL wildcard inputs (e.g. `%` or `_`) do not dump all rows.
   - Click Notification bell popover to inspect overdue dues, expiring licenses, and deduplicated crash alerts; click items to jump to filtered views.
4. **Clickable Dashboard KPIs:**
   - Click KPI cards (`Active Schools`, `Suspended`, `Expiring Soon`, `Pending Applications`, `MRR`) and confirm navigation opens the corresponding filtered view.
5. **10-Section School Profile:**
   - Go to `Schools` → click a school name or **Details**.
   - Check all 10 tabs: `Overview`, `School Information`, `Verification Details`, `Documents`, `License & Plan`, `Admins & Users`, `Billing History`, `Activity & Audit History`, `Support & Issues`, `Data Export`.
   - Edit a school profile field → verify confirmation modal requires an audit reason (min 3 chars) → verify before/after snapshot appears in **Activity & Audit History**.
   - Click **Export School Data (JSON)** and verify downloaded JSON has NO `password_hash`, `totp_secret`, or refresh tokens.

---

## 3. Phase 2 — 3-Step School Onboarding Wizard & Private Verification Gate

1. Go to `Applications & Verification` → **New School Onboarding** (and verify there is no inline Create School form cluttering `Schools` listing).
2. **Step 1 (School Information):** Fill Legal School Name, School Code, Board, UDISE+/Affiliation, Full Address, City/State/PIN, Official Phone/Email, Trust/Society/Company Registration details, Student/Teacher estimates → save (`lead` state).
3. **Step 2 (Verification & Documents):**
   - Verify attempting to upload a filename containing `aadhaar` / `aadhar` / `uidai` is rejected (`400`).
   - Upload `registration_cert`, `affiliation_cert`, `authorization_letter`, and `agreement` (PDF/PNG/JPEG/WebP ≤ 6 MB).
   - Click **View (Signed URL)** and confirm URL uses short-lived `/api/v1/platform/documents/:id/file?exp=...&sig=...` (never public URLs).
   - Approve all 4 documents and verify all 6 checks (`udise`, `board_affiliation`, `phone_callback`, `email_verification`, `authorization_letter`, `agreement`).
   - Confirm status transitions obey `lead → verifying → verified → agreement_signed` and cannot skip gates while checks/docs remain incomplete.
4. **Step 3 (License & Admin Setup):**
   - Confirm Step 3 unlocks only after verification + agreement approval.
   - Confirm **there is NO password input field** for the School Admin.
   - Submit **Provision Verified School & License** → copy the displayed **One-Time 48h Admin Invite Link** (`/admin-invite/<token>`).

---

## 4. Phase 3 — Configurable Plans, Central Module Registry, Lifecycle & Renewal Reminders

1. Go to `Billing & Licenses`:
   - `Subscription Plans`: Create or update a plan (student, teacher, admin, storage caps + module toggles).
   - `Module Registry`: Configure global modules, scheduled release dates (`release_at`), and module dependencies (`depends_on`).
   - `Renewal Reminders`: View upcoming 30 / 14 / 7 / 1 day expiry buckets and dispatch idempotent reminders (confirming repeated dispatch for the same window does not duplicate rows).
2. On a School's `License & Plan` section:
   - Toggle a school-level module override with audit reason.
   - Run **Renew**, **Extend Days**, **Upgrade/Downgrade**, **Update Limits**, **Suspend**, and **Reactivate** with mandatory reason; verify immutable rows appear in **License History** while keeping `verification_status` separate from `license_status`.

---

## 5. Phase 4 — Passwordless Admin Invitations, Mandatory 2FA, Recovery & Primary Transfer

1. On `http://localhost:5174` (`Schools → Details → Admins & Users`):
   - Verify NO password field exists anywhere in Admin invite forms.
   - When `< 2` active admins exist, verify the amber backup-admin warning banner appears.
   - Issue a fresh 48h invite and test **Revoke** (confirms single-use token stops working with `410`).
2. Open the issued invite link on `http://localhost:5173/admin-invite/<token>`:
   - Copy the displayed **Manual Authenticator Secret** (or click `otpauth://` URI) into Google Authenticator / 1Password.
   - Enter your chosen new password + confirm password + 6-digit TOTP code → activate account and verify redirect to `/portal`.
3. Log out on `http://localhost:5173`, open `/login` (or `/s/<slug>/login`), sign in as that School Admin:
   - Confirm login stops at **Two-Factor Authentication Required**, accepts a valid 6-digit TOTP code, and issues a portal session.
4. Test **Forgot Password** (`/reset-password`), plus on Super Admin `Admins & Users`:
   - Test **Make Primary** (confirms `schools.primary_admin_user_id` switches, old primary admin sessions revoke, and `admin_recovery_and_transfer_logs` updates).
   - Test **Recover 2FA** (`video_kyc_callback` / `signed_letterhead` + mandatory reason) → confirm next School Admin web login prompts fresh TOTP setup.

---

## 6. Phase 5 — Platform Staff RBAC, GST Invoices & Refunds, Threads, Announcements & Settings

*(Requires `035_platform_rbac_gst_tickets_settings.sql` migrated first)*

1. **`Billing & Licenses → Purchases & Next Due`:**
   - Record a new purchase payment and click **GST Invoice** to verify `Taxable Value` + intra-state `CGST/SGST` vs inter-state `IGST` breakdown and JSON invoice download.
   - Click **Refund** → adjust amount/UTR → confirm with mandatory audit reason → confirm status updates cleanly and blocks refunding more than paid balance.
2. **`Support & System → Tickets`:**
   - Click **Thread** on any ticket → send a **Public Reply** (moves `open → in_progress`, sets `first_response_at`) and an **Internal Staff Note** (visible in Super Admin, hidden from School Admin ticket endpoints).
3. **`Support & System → Announcements`:**
   - Publish a `maintenance` or `release` announcement for `All Schools`, `Active Licenses Only`, or `Specific Schools`, then test unpublishing with reason.
4. **`Support & System → Platform Users & RBAC`:**
   - Create a staff account (`billing_manager` / `support_manager` / `verification_manager` / `technical_admin`), sign in as them (first login requires TOTP enrollment), and confirm restricted tabs/API writes return clean `403` permission errors.
   - Verify you cannot demote/deactivate yourself or deactivate the last active `owner`.
5. **`Support & System → Security Audit Center` & `Settings`:**
   - Inspect active `platform_refresh_tokens` sessions, filterable `platform_audit_logs` before/after diffs, and `admin_recovery_and_transfer_logs`.
   - Update GST Home State, OTP Expiry, Retention Days, Maintenance Flag, and Release Flags with audit reason.
