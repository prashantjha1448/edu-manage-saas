# Manual Test Checklist — R0 (Restructure) & R1 (Platform Layer)

Run all commands from the project root (`SCHOOL MANAGEMENT SYS/`).

---

## R0 Verification

### 1. Verify Branches & Removed/Moved Files
```bash
git branch
ls -la web/src/pages/
ls -la web/public/ 2>/dev/null || echo "web/public removed"
```
Expected:
- Current branch is `restructure` (and `wip-snapshot` exists as the backup commit before restructure).
- `web/src/pages/` contains ONLY `PortalPage.jsx`, `SchoolLandingPage.jsx`, and `SchoolLoginPage.jsx`.
- `PlatformDirectoryPage.jsx`, `ContactSchoolPage.jsx`, `PlatformOwnerPage.jsx`, `web/public/robots.txt`, `web/public/sitemap.xml`, `web/public/llms.txt`, and `backend/src/scripts/seedKatiharSchools.js` are all removed from `restructure`.

### 2. Verify `web/` Build & Subdomain/Slug Resolve Only
```bash
npm --prefix web run lint && npm --prefix web run build
```
Expected: `0` ESLint errors and clean Vite build.
When running `npm --prefix backend run dev` + `npm --prefix web run dev`:
- Opening `http://localhost:5173/` opens the school sign-in view (`SchoolLoginPage`) with no public school directory.
- `GET http://localhost:8000/api/v1/schools/public` returns `404`.
- `GET http://localhost:8000/api/v1/schools/resolve` with no query params returns `400`.
- `GET http://localhost:8000/api/v1/schools/resolve?code=CHH-DEMO` returns only that single school's public branding.

---

## R1 Verification

### 1. Review `030_platform_layer_and_licenses.sql` Before Migrating
Review `backend/src/sql/030_platform_layer_and_licenses.sql` first. Do NOT run `migrate` until ready to apply:
- Adds `platform_admins`, `platform_refresh_tokens`, `plans`, `school_licenses`, `support_access_logs`, `usage_snapshots`, `error_events`.
- Migrates any existing `users.is_platform_admin = TRUE` rows into `platform_admins` and drops `users.is_platform_admin`.

*(Once approved, run: `npm --prefix backend run migrate` and set `PLATFORM_JWT_SECRET` + `PLATFORM_JWT_REFRESH_SECRET` in `backend/.env`.)*

### 2. Automated Lint & Unit/Integration Suite
```bash
npm --prefix backend run lint
npm --prefix backend test
RUN_LIVE_DB_TESTS=1 node --env-file=backend/.env --test backend/tests/platform.test.js
```
Expected:
- `eslint src tests`: `0` errors.
- Full `node --test`: all non-skipped tests pass (`0` failed).
- `platform.test.js` live Neon test passes cleanly inside a rolled-back transaction (`0` leftover rows).

### 3. Manual Smoke Checks (once `030` is migrated and `seedPlatformOwner.js` run)
1. **Token Isolation:** Sign in as a school user via `POST /api/v1/auth/login` and call `GET /api/v1/platform/schools` with that Bearer token -> must return `401`.
2. **Mandatory Platform 2FA:** Call `POST /api/v1/platform/auth/login` with platform admin credentials -> returns `{ requires2fa: true, mfaToken }`, NO access token. Verify TOTP at `POST /api/v1/platform/auth/verify-2fa` -> issues `platformAccessToken` (valid on `/api/v1/platform/*`, rejected `401` on `/api/v1/auth/me` and school routes).
3. **License Enforcement:** Set a school's license via `PATCH /api/v1/platform/schools/:schoolId/license/status` to `locked` or `expired` -> school API calls return `403` with a clear status message. Set to `grace` -> school API calls return `200` with `X-License-Warning: grace`. Disable `transport` in `featureFlags` -> `/api/v1/schools/:schoolId/transport/routes` returns `403`.
4. **Audited Support View:** Call `GET /api/v1/platform/schools/:schoolId/support-view?reason=Check+fee+ledger` -> verify a corresponding row appears in `GET /api/v1/platform/support-logs`.
5. **Mobile 2FA:** Call `POST /api/v1/auth/mobile/login` as teacher -> returns `{ requires2fa: true, mfaToken }` (+ `devOtp` in dev). Calling as admin-only returns `403 Admin access web par hai` without issuing OTP. Complete via `POST /api/v1/auth/mobile/verify-2fa`.
