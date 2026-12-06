# Manual Test Guide — Super Admin Console & Dev 2FA Bypass

Follow these steps in order after migration `031_superadmin_billing_tickets_managers.sql` is approved and applied.

---

## 1. Prerequisites

1. Apply pending migration `031` once approved (`"migrate"`):
   ```bash
   npm --prefix backend run migrate
   ```
2. Ensure Platform Owner exists in `platform_admins`:
   ```bash
   npm --prefix backend run seed:platform
   ```
   Default dev credentials (from `backend/.env.example`):
   - **Email:** `owner@schoolhub.example`
   - **Password:** `DemoPass@123`
3. Restart backend and Super Admin frontend:
   ```bash
   npm --prefix backend run dev
   npm --prefix superadmin run dev
   ```

---

## 2. Mode A (Dev/Testing 2FA Bypass) vs Mode B (Production 2FA)

- **Dev Mode:** Keep `ALLOW_DEV_PLATFORM_2FA_BYPASS=true` in local `backend/.env` (`NODE_ENV=development`). Open `http://localhost:5174`, sign in, and verify the amber bypass notice appears.
- **Production Mandatory 2FA:** Set `ALLOW_DEV_PLATFORM_2FA_BYPASS=false` (or run with `NODE_ENV=production`). Password login stops at the 6-digit TOTP authenticator step.

---

## 3. Super Admin Executive Dashboard Checks (`http://localhost:5174`)

1. **Overview & Analytics tab (default):**
   - Check **Schools (Active / Inactive)** count and breakdown bar chart (`Active`, `Grace`, `Limited`, `Expired`, `Locked`, `Unassigned`).
   - Check **Total People Using Software** (`Students`, `Teachers`, `Staff`, `Parents`, `School Admins`) and **Software Adoption by School** bars.
   - Check **Revenue Collected**, **Payment Modes** (`UPI`, `Card`, `Cash`, `Bank Transfer`), and **Next Due Schedule**.
   - Check **Open Tickets & 24h Crashes** alert cards.
2. **Schools & Features tab:**
   - Verify each row shows **Account Handlers** (Platform Account Manager + School Admin), **Provided Features** chips, user limits, next due / last payment mode, and open tickets / 7d crashes.
   - Click **Details** on any school to inspect:
     - Edit **Account Handler** (name, email, phone) and save.
     - View **School-Side Admins** or add a new School Admin.
     - Review **Provided Features** chips or click **Edit License & Features** to toggle feature flags.
     - Record a **Purchase / Renewal Payment** (`UPI`, `Card`, `Cash`, or `Bank Transfer`) with `Next Due Date` and verify it appears in Purchase History and updates Next Due.
3. **Billing & Purchases tab:**
   - Filter global purchase history by School or Payment Mode (`UPI`, `Card`, `Cash`, `Bank Transfer`), and record a renewal payment.
4. **Tickets & Crashes tab:**
   - Filter support tickets raised by schools (`open`, `in_progress`, `resolved`, `closed`) or log a new ticket, move status (`Start Work` -> `Resolve` -> `Close`).
   - Toggle **Server Crashes (5xx) Only** vs all errors to check if any school route crashed.
5. **Leads & Audit Support tab:**
   - Review/provision demo leads from `landing/`, and run an audited read-only support view (`reason >= 5` chars) and verify the entry appears in **Support Access Audit Log**.
