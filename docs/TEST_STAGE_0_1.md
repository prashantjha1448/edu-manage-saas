# Manual Test Checklist — Stage 0 & Stage 1

Run these commands from the project root (`SCHOOL MANAGEMENT SYS/`) after completing the Mac DNS & GitHub prep steps.

---

## Stage 0 Checks

### 1. Fix Mac DNS (if Neon gave `ENOTFOUND` / `REFUSED`)
1. Open **System Settings -> Wi-Fi -> Details -> DNS**.
2. Add `8.8.8.8` at the top, then `1.1.1.1`, click **OK**.
3. Verify resolution in terminal:
```bash
nslookup ep-calm-truth-biw3sipq-pooler.c-5.ap-southeast-1.aws.neon.tech
```
Expected: returns IP addresses without `REFUSED`.

### 2. Verify Live Mobile Auth DB Test
```bash
RUN_LIVE_DB_TESTS=1 node --env-file=backend/.env --test backend/tests/mobileAuth.test.js
```
Expected: all 5 tests pass (`0` failed), and `refresh_tokens` has `0` leftover test rows.

### 3. Review & Migrate `024`–`027`
Review these 4 SQL files first:
- `backend/src/sql/024_bus_trips.sql`
- `backend/src/sql/025_gate_logs.sql`
- `backend/src/sql/026_holidays.sql`
- `backend/src/sql/027_device_tokens.sql`

Once satisfied, run migrations and the live constraint test:
```bash
npm --prefix backend run migrate
RUN_LIVE_DB_TESTS=1 node --env-file=backend/.env --test backend/tests/stage0Tables.test.js
```
Expected: `Ran: 024_bus_trips.sql` .. `027_device_tokens.sql`, and `stage0Tables.test.js` passes cleanly inside rollback.

### 4. Verify Private Repo, Tracked `.env` Guard & React Frontend Copy
1. Check zero secret `.env` files are tracked:
```bash
git ls-files | grep -i env
```
Expected output ONLY:
- `backend/.env.example`
- `backend/src/config/env.js`
2. In GitHub repo Settings -> **Danger Zone -> Change repository visibility -> Private**.
3. Copy your React admin web app files into `frontend/` **without** `node_modules/` and **without** `.git/`.

### 5. Run Demo Seed Script (`npm run seed`)
```bash
npm --prefix backend run seed
```
Expected: `Seeded demo school CHH-DEMO (id=...) with 7 demo accounts.` (Re-running `seed` succeeds idempotently.)

Demo accounts (default dev password: value of `DEMO_SEED_PASSWORD` or `DemoPass@123`):
- **Admin:** `admin@chhdemo.edu.in` (Web only — mobile returns `403`)
- **Teacher:** `teacher@chhdemo.edu.in` (`TCH-DEMO-01`)
- **Student:** `student@chhdemo.edu.in` (`SCH-DEMO-01`, Class 8-A)
- **Parent:** `parent@chhdemo.edu.in` (linked to `SCH-DEMO-01`)
- **Teacher + Parent (Dual Role):** `dual@chhdemo.edu.in` (`TCH-DEMO-02`, also mother of `SCH-DEMO-02`)
- **Guard:** `guard@chhdemo.edu.in` (`GRD-DEMO-01`)
- **Driver:** `driver@chhdemo.edu.in` (`DRV-DEMO-01`, assigned to Route `R-01`)

---

## Stage 1 Checks (Start Server: `npm --prefix backend run dev`)

### 1. OpenAPI / Swagger Docs
```bash
curl -i http://localhost:8000/api/v1/docs.json
```
Expected: `200 OK` with OpenAPI `3.0.3` JSON. Open `http://localhost:8000/api/v1/docs` in browser to view endpoints.

### 2. Clean Zod Validation Error Message (`400`)
```bash
curl -i -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{}'
```
Expected: `400 Bad Request` with `"message": "Validation failed"` and `errors` listing `identifier` and `password`.

### 3. Admin Rejected on Mobile Login (`403`)
```bash
curl -i -X POST http://localhost:8000/api/v1/auth/mobile/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"admin@chhdemo.edu.in","password":"DemoPass@123"}'
```
Expected: `403 Forbidden` with `"message": "Admin access web par hai"`.

### 4. Dual-Role Mobile Login + `/me/contexts`
```bash
curl -s -X POST http://localhost:8000/api/v1/auth/mobile/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"dual@chhdemo.edu.in","password":"DemoPass@123"}'
```
Expected: `200 OK`, `roles` contains ONLY `teacher` and `parent` (`admin` stripped), `clientType: "mobile"`. Copy `accessToken` and run:
```bash
curl -i http://localhost:8000/api/v1/me/contexts \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```
Expected: `200 OK` listing BOTH `teacher` and `parent` (child `SCH-DEMO-02`) contexts.

### 5. Brute-Force Login Lockout (6x Wrong Password -> Locked)
Run 6 times with a wrong password:
```bash
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "Attempt $i: %{http_code}\n" \
    -X POST http://localhost:8000/api/v1/auth/login \
    -H "Content-Type: application/json" \
    -d '{"identifier":"teacher@chhdemo.edu.in","password":"WrongPassword!"}'
done
```
Expected: Attempts 1–6 print `401`. Now try a 7th time (even with the right password):
```bash
curl -i -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"teacher@chhdemo.edu.in","password":"DemoPass@123"}'
```
Expected: `429 Too Many Requests` (`Too many failed login attempts. Account temporarily locked for 15 minutes.`).

### 6. CORS Origin Check
```bash
curl -i http://localhost:8000/api/v1/health -H "Origin: https://evil.example.com"
```
Expected: `403 Forbidden` (`CORS origin not allowed`).

### 7. Secret-Free Logs Check
Inspect server terminal stdout during login calls above — confirm structured JSON logs show `method`, `path`, `statusCode`, `durationMs`, `requestId`, and NO password, JWT, or DB connection string.
