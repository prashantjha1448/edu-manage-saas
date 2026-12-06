# Manual Test Guide — Super Admin Console & Dev 2FA Bypass

Follow these steps in order after migration `030_platform_layer_and_licenses.sql` is approved and applied.

---

## 1. Prerequisites

1. Verify backend migration `030` has been applied (once approved):
   ```bash
   npm --prefix backend run migrate
   ```
2. Seed / ensure a platform owner exists in `platform_admins`:
   ```bash
   npm --prefix backend run seed:platform
   ```
3. In `backend/.env`, make sure `PLATFORM_JWT_SECRET` is configured (separate from school `JWT_SECRET`).

---

## 2. Mode A — Dev / Testing with 2FA Bypass Enabled

1. In your local `backend/.env` (development only — NEVER commit `.env`), set:
   ```env
   NODE_ENV=development
   ALLOW_DEV_PLATFORM_2FA_BYPASS=true
   ```
2. Start backend + Super Admin console in two terminals:
   ```bash
   npm --prefix backend run dev
   npm --prefix superadmin run dev
   ```
3. Open `http://localhost:5174` in your browser.
4. Sign in with your `platform_admins` email and password.
5. **Expected:**
   - Login completes immediately without prompting for a 6-digit TOTP code.
   - An amber banner appears at the top: **Dev/Testing 2FA Bypass Active**.

---

## 3. Mode B — Production / Mandatory 2FA Enforced

1. In `backend/.env`, remove or set:
   ```env
   ALLOW_DEV_PLATFORM_2FA_BYPASS=false
   ```
   (Even if `ALLOW_DEV_PLATFORM_2FA_BYPASS=true` is left set when `NODE_ENV=production`, the backend unconditionally enforces TOTP 2FA.)
2. Restart the backend (`npm --prefix backend run dev`, or run with `NODE_ENV=production`).
3. Refresh `http://localhost:5174`, sign out if logged in, and enter your email + password again.
4. **Expected:**
   - The UI advances to the **6-Digit Authenticator Code** screen instead of logging you straight in.
   - First-time login displays the Base32 secret / `otpauth://` URI (in non-production) for Google Authenticator or 1Password.
   - Entering a valid 6-digit TOTP signs you in with NO dev-bypass warning banner.

---

## 4. Functional Flows inside Super Admin (`http://localhost:5174`)

1. **Schools & Licenses tab:**
   - Click **Create School**, fill school details, subdomain slug, plan (`starter` / `growth` / `enterprise`), and initial admin credentials, then submit. Verify the new school row appears in the table.
   - Click **License** on any school row, modify status (`active`, `grace`, `limited`, `expired`, `locked`), dates, student/storage caps, or toggle feature flags, and click **Save License**.
   - Click **Lock** or **Limit** on a school row and verify users of that school receive `403` when accessing protected school APIs in `web/`.
   - Click **Admin** on a school row to add an additional school administrator.
2. **Demo Leads tab:**
   - Submit a demo request from `landing/` (`http://localhost:3001`) or verify an existing pending inquiry appears.
   - Filter by status, mark a lead as `contacted` or `rejected`, or click **Provision** to convert a lead into an active tenant school + admin + license.
3. **Usage, Errors & Support tab:**
   - Select a school and click **Capture Snapshot** to verify current student/teacher/staff counts against license caps.
   - Enter a support audit reason (at least 5 characters) and click **View School Summary (Audited)**.
   - **Expected:** A read-only snapshot displays, and a new row immediately appears in the **Support Access Audit Log** table below with your admin email, school code, reason, and timestamp.
