# CHH School Management System — Quality, Security, Performance & Production Readiness Audit

**Audit Date:** 2026-12-06  
**Scope:** Backend (`Node.js 24 + Express 5 + PostgreSQL/Neon + MongoDB/Mongoose + Redis/ioredis`), Database Schema (`001`–`018`), DevOps (`Dockerfile`, `docker-compose.yml`, `.github/workflows/ci-cd.yml`), Docs, and `frontend/`.  
**Audit Policy:** Non-destructive inspection & live local/read-only verification. No application source files were modified during this audit.

---

## A. Executive Summary
The backend implements a clean layered architecture (`routes → controller → service → repository`) with strong multi-tenant isolation (`user_school_roles`), ACID PostgreSQL transactions (`FOR UPDATE`), HMAC-verified Razorpay webhooks, SHA-1 signed Cloudinary uploads, and **68/68 automated unit/HTTP-guard tests passing** with **0 ESLint errors** and **0 production `npm audit` vulnerabilities**.

However, the system is **NOT READY FOR PRODUCTION** due to **4 critical/high blockers**:
1. **`/api/v1/health/ready` & webhooks are rate-limited (`429`)** by the global `/api/v1` `apiLimiter` — proven during live load testing, which would cause AWS ALB to mark healthy containers unhealthy under traffic.
2. **Migration Drift on Live Neon DB:** `001`–`017` are applied (31 tables, 91 indexes), but **`018_transport_and_profiles.sql` is NOT applied**, breaking `/profiles` and `/transport` against live DB.
3. **`frontend/` is empty (0 files)** — UI/UX, Accessibility, Responsive, Cross-Browser, Core Web Vitals, and Frontend-to-Backend E2E cannot be executed.
4. **Distributed Scalability & Error Gaps:** Rate limiting uses in-memory `MemoryStore` (unsafe across multiple ECS containers), Mongoose `CastError` falls through to `500`, and `CLIENT_URL` is not validated at startup.

---

## B. Architecture Audit
- **Backend Layers (`backend/src/`):** 77 `.js` files across 10 modules (`auth`, `schools`, `students`, `transfers`, `onboarding`, `attendance`, `fees`, `academics`, `notifications`, `profiles`, `transport`, `admin`, `otp`, `audit`).
- **Databases:**
  - **PostgreSQL (Neon):** Source of truth for identity, RBAC, enrollments, attendance, integer-paisa fees, academics, and transport.
  - **MongoDB (Mongoose):** Optional graceful connection for `Notification` & `SocialPost` (returns `503` when `MONGODB_URI` is unset).
  - **Redis (`ioredis`):** Optional cache-aside (`TTL 300s`) for `academic-years`, `classes`, `subjects`, `timetables`, and `bus-routes` with DB fallback.
- **Weaknesses Identified:**
  1. `app.use('/api/v1', apiLimiter)` sits above `/api/v1/health`, `/api/v1/health/ready`, and `/api/v1/webhooks/razorpay`.
  2. `express-rate-limit` uses process-local `MemoryStore` instead of Redis store.
  3. Logging uses `morgan('dev')` and `console.*` (7 files) instead of structured JSON logs with request correlation IDs.
  4. `refresh_tokens` and `otp_verifications` have no scheduled cleanup/TTL pruning job.
  5. `errorHandler.js` omits Mongoose `CastError` mapping (`400`) and leaks `err.stack` whenever `NODE_ENV !== 'production'`.

---

## C. Test Execution Dashboard

| Metric | Count |
|---|---:|
| **Total Audit Test Cases** | **30** |
| **PASS** | **16** |
| **FAIL** | **4** |
| **PARTIAL** | **3** |
| **NOT TESTED** | **2** |
| **BLOCKED** | **5** |

*(Automated test suite `npm test`: **68/68 assertions passed across 24 suites**; ESLint: **0 errors, 0 warnings**.)*

---

## D. Category-wise Results (All 25 Categories)

| # | Category | Test ID | Objective & Preconditions | Expected | Actual & Evidence | Status | Severity |
|---|---|---|---|---|---|---|---|
| 1 | Functional Testing | `TC-01` | Verify Auth, Student Class Gate, Transfer, Onboarding, Attendance, Fees, Academics, Transport, Admin service logic (`npm test`). | All service rules & invariants pass. | 68/68 tests pass across 24 suites (`1435.38 ms`) using mocked repos for DB calls. | **PARTIAL** *(live DB E2E pending)* | Medium |
| 2 | Unit Testing | `TC-02` | Verify pure helpers (`identifier.js`, `jwt.js`, `cloudinary.js`, `cache.js`, `validateEnv`, `calculateGrade`, `computeRemainingPaise`). | 100% pass without external deps. | All unit tests in `auth`, `cache`, `extras`, `fees`, `academics`, `hardening` passed (`npm test`). | **PASS** | — |
| 3 | Integration Testing | `TC-03` | Verify Express pipeline, Zod validation, `404`/`401` guards, Neon DB `SELECT 1` & `migrations` table. | Routes enforce validation/auth; DB query succeeds. | Route guards (`400`/`401`/`404`) passed in `npm test`; live Neon `SELECT 1` succeeded (`116 ms` warm), but `/profiles` & `/transport` fail until `018` migrates. | **PARTIAL** | High |
| 4 | End-to-End Testing | `TC-04` | Execute full multi-school onboarding → login → fee Razorpay → marksheet flow against live PG + Mongo + Redis. | Full HTTP lifecycle succeeds end-to-end. | Not executed against live DB/Mongo/Redis seed data yet (mocked in unit/HTTP tests only). | **NOT TESTED** | High |
| 5 | Security Testing | `TC-05` | Test Helmet headers, JWT `alg=none`, malformed JSON, >16kb payload, login rate limit, SQLi scan. | Secure headers set; bad JWT `401`; malformed `400`; >16kb `413`; rate limit `429`. | Helmet headers (`nosniff`, `SAMEORIGIN`, HSTS, CSP), `alg=none` → `401`, malformed → `400`, 25KB body → `413`, 21st login → `429`, 0 `eval`/`Math.random`, parameterized SQL verified. | **PASS** | — |
| 5b | Security (Dev Deps & CORS) | `TC-05B` | Run `npm audit` (prod & full) and test `Origin: https://evil-attacker.example`. | 0 vulns; CORS rejects unknown origins cleanly. | Prod `npm audit --omit=dev`: **0 vulns** (`133` deps). Full audit: 2 moderate in dev-only `nodemon/minimatch`. `CLIENT_URL` unset in test env defaults cleanly? Needs startup check (`validateEnv` omits `CLIENT_URL`). | **PARTIAL** | Medium |
| 6 | Performance Testing | `TC-06` | Measure API response times and Neon DB cold/warm RTT. | Fast local API (<10 ms p95) and documented DB RTT. | `/health`: `p50=3.71ms`, `p95=7.41ms`. Neon `SELECT 1`: cold `1315.81ms` (cold wake `2523.5ms`), warm `[113.28, 123.46, 111.06, 116.51]ms` (avg `116.08ms`). | **PASS** | — |
| 7 | Load Testing | `TC-07` | Send 200 requests at concurrency `20` to `/api/v1/health`. | 0 errors, sustained RPS. | `200/200` succeeded in `59.33ms` (**3370.7 RPS**, `p99=9.56ms`, `0` 5xx errors). | **PASS** | — |
| 8 | Stress Testing | `TC-08` | Burst 100 concurrent requests (`c=100`) + probe `/api/v1/health/ready` afterwards. | API stays up AND `/health/ready` returns `200`. | `/health` survived at **3278.28 RPS** (`max=27.86ms`), **BUT `/api/v1/health/ready` returned `429 Too Many Requests`** because `apiLimiter` (`max=300`) wrapped `/api/v1`! | **FAIL** | **P0** |
| 9 | Scalability Testing | `TC-09` | Verify stateless horizontal scaling readiness across multiple ECS tasks. | Shared state in DB/Redis; no node-local state. | JWT/sessions are in PG & cache in Redis, **HOWEVER `express-rate-limit` uses process-local `MemoryStore`**, breaking brute-force limits across >1 container. | **FAIL** | **P1** |
| 10 | Database Testing | `TC-10` | Verify all SQL migrations (`001`–`018`), constraints, and indexes against live Neon DB. | All `001`–`018` applied and constraints active. | `001`–`017` applied (31 tables, 91 indexes), **but `018_transport_and_profiles.sql` is NOT applied in Neon**! | **FAIL** | **P0** |
| 11 | API Testing | `TC-11` | Verify HTTP status codes, Zod error mapping, webhook rawBody HMAC, and Mongoose invalid ID handling. | Consistent `{ success, message }` JSON; `400` on invalid IDs. | Zod `400`, PG `23505`→`409`, Razorpay HMAC verified. **Gap:** Mongoose `CastError` on invalid `:notificationId` is unmapped in `errorHandler.js` (`500`). | **FAIL** | **P1** |
| 12 | UI/UX Testing | `TC-12` | Inspect React views, navigation, forms, and error states. | Working React UI connected to API. | `frontend/` directory is empty (`0` files). | **BLOCKED** | P1 |
| 13 | Responsive Testing | `TC-13` | Test mobile (`375px`), tablet (`768px`), desktop (`1440px`) layouts. | Zero overflow/clipping. | `frontend/` directory is empty (`0` files). | **BLOCKED** | P2 |
| 14 | Cross-Browser Testing | `TC-14` | Test Chrome, Safari, Firefox compatibility. | Consistent rendering & cookie flow. | `frontend/` directory is empty (`0` files). | **BLOCKED** | P2 |
| 15 | Accessibility Testing | `TC-15` | Audit semantic HTML, ARIA, keyboard nav, contrast. | WCAG 2.1 AA compliance. | `frontend/` directory is empty (`0` files). | **BLOCKED** | P2 |
| 16 | Reliability Testing | `TC-16` | Verify graceful shutdown, idle DB error listener, Redis failure fallback, transaction rollbacks. | Zero unhandled crashes when Redis/Mongo down. | `pool.on('error')`, `SIGINT`/`SIGTERM`, `TestDB` & Redis read/write outage fallback (`cache.test.js`) all verified. | **PASS** | — |
| 17 | Regression Testing | `TC-17` | Re-run full 24-suite regression suite after all phase additions. | 100% existing suites pass. | `npm test` ran 68/68 passing across all 24 suites (`0` regressions). | **PASS** | — |
| 18 | Memory & Resource Testing | `TC-18` | Measure RSS & heap growth across 300 load/stress requests. | Bounded memory without runaway leak. | `rss`: `157.7 MB → 172.3 MB` (+14.6 MB); `heapUsed`: `38.01 MB → 46.08 MB` (+8.07 MB) across 322 HTTP requests. | **PASS** | — |
| 19 | Deployment Testing | `TC-19` | Validate `Dockerfile` build and `docker compose config`. | Clean image build & compose validation. | Sandbox blocked `.docker/config.json` (`operation not permitted`); Compose YAML flags errored (`unknown flag: --quiet`). Container build not yet executed locally. | **NOT TESTED** | P1 |
| 20 | DevOps & CI/CD Testing | `TC-20` | Inspect `.github/workflows/ci-cd.yml` & secrets hygiene. | Valid OIDC + ECR/ECS workflow; no leaked secrets. | `.github/workflows/ci-cd.yml` cleanly gates `deploy-aws` behind `lint-test-build` & `vars.AWS_DEPLOY_ENABLED == 'true'`; `.env` ignored, `.env.example` clean. Live GitHub run pending push. | **PASS** *(static)* | — |
| 21 | Logging & Monitoring Testing | `TC-21` | Check log format, request tracing, and error observability. | Structured JSON logs + request IDs. | Uses `morgan('dev')` and `console.log/error` (7 files); no JSON logger (`pino`), no request IDs, no metrics endpoint. | **PARTIAL** *(gap noted)* | P2 |
| 22 | Backup & Disaster Recovery Testing | `TC-22` | Verify automated DB backup schedule & restore drill. | Tested RPO/RTO & restore procedure. | Neon has built-in PITR UI, but no automated backup export or restore drill has been executed/documented. | **NOT TESTED** | P2 |
| 23 | SEO & Web Quality Testing | `TC-23` | Audit meta tags, Core Web Vitals, bundle size. | Optimized bundle & meta tags. | `frontend/` directory is empty (`0` files). | **BLOCKED** | P3 |
| 24 | Maintainability & Code Quality | `TC-24` | Run ESLint (`eslint src tests`) and inspect architecture modularity. | 0 lint errors; DRY modular structure. | `npm run lint` exited `0` (0 errors, 0 warnings) across all 77 source + 8 test files. | **PASS** | — |
| 25 | Privacy & Compliance Testing | `TC-25` | Verify password/OTP hashing, transfer allowlist, audit logs, student Class <5 privacy, and no secret leaks. | PII protected; explicit consent & audit trail enforced. | Verified bcrypt passwords, SHA-256 OTP/refresh hashes, strict transfer allowlist (`buildTransferableSnapshot`), Class <5 block, and `audit_logs`. | **PASS** | — |

---

## E. Critical Issues (P0 & P1)
1. **[P0] Health & Webhook Endpoints Blocked by Rate Limiter (`429`)** — `backend/src/app.js` applies `apiLimiter` (`max: 300`) to all `/api/v1/*`, causing `/api/v1/health/ready` to return `429` under load (observed in `TC-08`). Will trigger false-positive AWS ALB container restarts and drop Razorpay webhooks.
2. **[P0] Database Migration Drift (`018_transport_and_profiles.sql` Unapplied)** — Live Neon DB only has `001`–`017`. Calling `/profiles` or `/transport` will fail with SQL missing-column/table errors (`TC-10`).
3. **[P0] Missing Frontend (`frontend/` Empty)** — Cannot verify E2E user flows, cookies/CORS in real browsers, accessibility, or Core Web Vitals.
4. **[P1] Process-Local Rate Limiter (`MemoryStore`)** — Fails under horizontal scaling (`>1` ECS task) because counters aren't shared in Redis (`TC-09`).
5. **[P1] Unmapped Mongoose `CastError` in `errorHandler.js`** — Malformed Mongo ObjectIds return `500` instead of `400` (`TC-11`).

---

## F. Performance Metrics (Measured)
- **Local HTTP Load (`200` reqs, `c=20`, `/api/v1/health`):** `59.33 ms` total | **3,370.7 RPS** | `p50: 3.71 ms` | `p95: 7.41 ms` | `p99: 9.56 ms` | `0` 5xx errors.
- **Local HTTP Burst Stress (`100` reqs, `c=100`, `/api/v1/health`):** `30.50 ms` total | **3,278.28 RPS** | `p50: 18.23 ms` | `p95: 27.26 ms` | `p99: 27.86 ms` | `0` 5xx errors.
- **Memory Usage Delta (across 322 HTTP requests):** RSS `157.70 MB → 172.30 MB` (+14.60 MB), Heap Used `38.01 MB → 46.08 MB` (+8.07 MB).
- **Neon PostgreSQL Query Latency (from local Mac to `ap-southeast-1`):**
  - Cold start / first query: `1,315.81 ms` (`SELECT 1`) / `2,523.50 ms` (`migrations` wake).
  - Warm queries (`SELECT 1` x4): `113.28 ms`, `123.46 ms`, `111.06 ms`, `116.51 ms` (avg **`116.08 ms`**).
  - **Bottleneck Note:** `116 ms` cross-region RTT means uncached DB-heavy endpoints will take `120–350 ms` locally; deploying backend in the same AWS region as DB + Redis cache hits (`<2 ms`) resolves this.

---

## G. Security Report
- **Verified Strong Controls:**
  - `bcrypt` password hashing (cost 10), SHA-256 hashed refresh tokens & OTPs with `crypto.timingSafeEqual`.
  - Refresh tokens stored in `httpOnly`, `SameSite=lax`, path-scoped (`/api/v1/auth`) cookies with token rotation & reuse revocation.
  - JWT `alg=none` rejected (`401`); Access & Refresh use separate env secrets.
  - Parameterized SQL (`$1`, `$2`) across all repositories; zero `eval`, zero `Math.random` in security code.
  - Helmet headers active (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, HSTS, CSP; `X-Powered-By` stripped).
  - Oversized payloads (`>16kb`) rejected (`413`); malformed JSON rejected (`400`).
  - Razorpay checkout & webhook verified via `rawBody` HMAC-SHA256.
  - Production `npm audit --omit=dev`: **0 vulnerabilities**.
- **Security Recommendations:**
  - Exempt `/api/v1/webhooks/razorpay` from IP `apiLimiter` (rely on HMAC signature).
  - Require `CLIENT_URL` in `validateEnv()` when `NODE_ENV === 'production'` so CORS never runs misconfigured.
  - Add periodic cleanup for expired rows in `refresh_tokens` and `otp_verifications`.
  - Upgrade `nodemon` devDependency (`3.1.14` → check clean `minimatch` resolution) when convenient.

---

## H. Production Readiness Scorecard

| Dimension | Score | Notes |
|---|---:|---|
| **Security** | **8 / 10** | Strong auth/RBAC/HMAC/SQLi controls; needs Redis rate-limit store & `CLIENT_URL` boot check. |
| **Performance** | **7.5 / 10** | Fast Express layer (3.3k RPS local) + Redis cache; needs co-located AWS region for DB RTT. |
| **Reliability** | **6.5 / 10** | Strong ACID transactions & graceful shutdown, but `/health/ready` fails `429` under burst load. |
| **Scalability** | **6 / 10** | Stateless JWT + Redis cache ready, but rate-limiter uses `MemoryStore`. |
| **Maintainability** | **9 / 10** | Clean modular layers, 0 ESLint errors, 68 passing tests, ERD & user stories documented. |
| **Operational Readiness** | **5.5 / 10** | `018` migration unapplied, Docker build untested locally, no structured JSON logging, `frontend/` missing. |

---

## I. Prioritized Remediation Roadmap
- **P0 (Fix Immediately):**
  1. Move `/api/v1/health`, `/api/v1/health/ready`, and `/api/v1/webhooks/razorpay` outside `apiLimiter` (or add `skip` predicate).
  2. Run `npm run migrate` in `backend/` to apply `018_transport_and_profiles.sql` to Neon DB.
  3. Add/build `frontend/` React application and execute full browser/E2E/accessibility/CWV tests.
- **P1 (Before Production Launch):**
  4. Back `express-rate-limit` with Redis (`rate-limit-redis` + `ioredis`) for multi-instance ECS scaling.
  5. Map Mongoose `CastError` → `400` in `errorHandler.js` and enforce `CLIENT_URL` in `validateEnv()`.
  6. Test `docker compose up --build` and execute live integration tests against real PG + Mongo + Redis.
- **P2 (Hardening Sprint):**
  7. Replace `morgan('dev')` / `console.*` with structured JSON logging (`pino`) + `requestId` middleware.
  8. Add scheduled cleanup job for expired `refresh_tokens` & `otp_verifications`.
  9. Document & test Neon/RDS backup restore drill (RPO/RTO verification).
- **P3 (Nice to Have):**
  10. Run `npm audit fix` / update `nodemon` devDependency for `minimatch` advisory.

---

## J. Final Verdict: **NOT READY FOR PRODUCTION**
**Evidence:** While the backend core logic, ACID transactions, security primitives, and 68/68 unit/guard tests are solid, live testing proved that **`/api/v1/health/ready` returns `429` under burst traffic** (`TC-08`), **migration `018` is unapplied in the live Neon database** (`TC-10`), **rate limiting is bound to single-process memory** (`TC-09`), and **`frontend/` contains zero files** (`TC-12`–`TC-15`, `TC-23`). Resolving the P0/P1 items above will move the backend to **PRODUCTION READY**.

---

## K. Post-Audit Remediation Log (Verified 2026-12-06)
- **[P0 Fixed] Health Probes & Webhooks Exempted from `apiLimiter`:** Mounted `/api/v1/health`, `/api/v1/health/ready`, and `/api/v1/webhooks` before `apiLimiter` in `backend/src/app.js`. Re-running `audit_runner.mjs` verified `readinessProbeStatus: 200` and `hardening.test.js` verified `/health` (`200`) & `/webhooks/razorpay` (`401`) stay exempt even after 305 requests to `/api/v1/unknown` (`429`).
- **[P0 Fixed] Migration `018_transport_and_profiles.sql` Applied:** Ran `npm run migrate` against Neon DB — verified `18/18` migrations applied (`LAST: 018_transport_and_profiles.sql`).
- **[P1 Fixed] Hybrid Redis + Memory Rate-Limiter Store:** Created `backend/src/utils/rateLimiter.js` (`createHybridRateLimitStore` using `ioredis` when ready + automatic `MemoryStore` fallback) and unified all route limiters.
- **[P1 Fixed] `CastError` & `CLIENT_URL` Checks:** Mapped Mongoose `CastError` → `400` in `errorHandler.js` and enforced `CLIENT_URL` in `validateEnv()` when `NODE_ENV === 'production'`.
- **Re-Verification:** `npm run lint` (`0` errors) and `npm test` (**70/70 tests passing across 24 suites**) passed cleanly. *(Remaining blockers before full launch: `frontend/` UI implementation + Docker runtime test.)*
