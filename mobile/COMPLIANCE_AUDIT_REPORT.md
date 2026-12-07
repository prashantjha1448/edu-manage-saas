# Google Play Store Compliance & Release Audit Report — CHH School Connect

**Audit Date:** 2026-12-06  
**Project Directory:** `mobile/`  
**Application ID:** `com.chhschool.mobile`  
**Version:** `1.0.0+1` (`versionCode: 1`, `versionName: 1.0.0`)  
**Flutter / Dart Toolchain:** Flutter `3.44.3` (stable) • Dart `3.12.2`  
**Artifact Verified:** `mobile/build/app/outputs/bundle/release/app-release.aab` (`50M` / `52.8 MB`)

---

## Executive Summary & Final Release Verdict

### Final Release Verdict: **`NOT READY FOR PLAY STORE`**
*(Build artifact, manifest compliance, static analysis, and unit/widget tests **PASS**; blocked from immediate Play Store production submission by **physical device/emulator QA not yet executed**, **live HTTPS legal/API domain hosting pending**, and **Stage-2 backend endpoints returning 404 until deployed**.)*

---

## A. Android Build Compliance

| Check | Evidence | Status | Priority |
|---|---|---|---|
| Flutter stable SDK & Dart | Verified `Flutter 3.44.3 • channel stable`, `Dart 3.12.2` | **PASS** | — |
| AGP & Gradle compatibility | `com.android.application` `9.0.1`, Kotlin `2.3.20`, Gradle `9.1.0` | **PASS** | — |
| Target API 36 (Dec 2026 Play req.) | Merged release manifest: `android:targetSdkVersion="36"`, `compileSdk = 36` | **PASS** | — |
| Minimum SDK | `android:minSdkVersion="24"` (Android 7.0+ for Keystore AES-GCM/TLS 1.2+) | **PASS** | — |
| Unique `applicationId` | `com.chhschool.mobile` (`.debug` suffix isolated on debug builds) | **PASS** | — |
| 64-bit native library support | Verified inside AAB: `arm64-v8a`, `x86_64`, plus `armeabi-v7a` (`libapp.so`, `libflutter.so`, `libdartjni.so`, `libdatastore_shared_counter.so`) | **PASS** | — |
| Release R8/ProGuard & symbolication | `isMinifyEnabled = true`, `isShrinkResources = true`, `--obfuscate --split-debug-info`, `debugSymbolLevel = "SYMBOL_TABLE"` | **PASS** | — |
| Production network security | `network_security_config.xml` sets `cleartextTrafficPermitted="false"` in release; `AppConfig` throws `StateError` if non-HTTPS in production | **PASS** | — |
| No debug config in production | Release signing fails loudly if keystore/env vars missing; debug cleartext rules isolated to `src/debug/` | **PASS** | — |

---

## B. Google Play Policy Compliance

| Policy Area | Official Policy Reference | Implementation & Evidence | Status | Priority |
|---|---|---|---|---|
| **User Data & Privacy Policy** | Google Play User Data Policy (`https://support.google.com/googleplay/android-developer/answer/10144311`) | In-app `PrivacyPolicyScreen` + external `mobile/legal/privacy-policy.html`; accessible pre-login and in settings. Hosted public HTTPS URL still needed for Play Console. | **PARTIAL** | **P0** |
| **Account Deletion** | Google Play Account Deletion Requirement (`https://support.google.com/googleplay/android-developer/answer/13327111`) | In-app `AccountDeletionScreen` + external `mobile/legal/account-deletion.html` explaining school-provisioned lifecycle & 30-day deletion vs statutory retention. Backend `POST /me/deletion-request` route pending deployment (`404` handled gracefully). | **PARTIAL** | **P0** |
| **Families & Target Audience** | Google Play Families Policy (`https://support.google.com/googleplay/android-developer/answer/9893335`) | Nursery–Class 4 blocked from independent login on server (`allow_student_login = FALSE`); `AD_ID` removed via `tools:node="remove"`; zero third-party ads or behavioral tracking SDKs. Target age `13-15`, `16-17`, `18+`. | **PASS** | — |
| **Data Safety Form** | Google Play Data Safety (`https://support.google.com/googleplay/android-developer/answer/10787469`) | Exact Data Safety mapping documented in `mobile/play_store/PLAY_CONSOLE_SUBMISSION.md` (Personal info, Financial purchase history, Foreground driver location, optional Photos via Photo Picker). | **PASS** | — |
| **Location Permissions** | Google Play Location Policy (`https://support.google.com/googleplay/android-developer/answer/9799150`) | Foreground-only (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`) for Driver active trips after prominent disclosure modal (`PermissionService`). `ACCESS_BACKGROUND_LOCATION` is **NOT** declared or used. | **PASS** | — |
| **Financial & Payments Policy** | Google Play Payments Policy (`https://support.google.com/googleplay/android-developer/answer/9858738`) | School tuition & transport fees are real-world educational services exempt from Google Play Billing; processed via Razorpay (`FeesPaymentScreen`) with backend order creation & HMAC-SHA256 verification. | **PASS** | — |
| **SDK Compliance** | Google Play SDK Requirements (`https://support.google.com/googleplay/android-developer/answer/11926878`) | Verified current Flutter packages (`dio`, `flutter_riverpod`, `go_router`, `flutter_secure_storage`, `geolocator`, `image_picker`, `razorpay_flutter`); no ad SDKs or deprecated storage SDKs. | **PASS** | — |
| **Content Rating & App Access** | Google Play App Access (`https://support.google.com/googleplay/android-developer/answer/9859455`) | IARC questionnaire & all 5 role demo accounts (+ Teacher+Parent switcher guide) documented in `PLAY_CONSOLE_SUBMISSION.md`. Requires live seeded staging server for Play reviewers. | **PARTIAL** | **P1** |

---

## C. Privacy Compliance

- **In-App Screens Implemented:** `PrivacyPolicyScreen` (`/legal/privacy`), `TermsScreen` (`/legal/terms`), `AccountDeletionScreen` (`/legal/deletion`), `ProfileSettingsScreen` (`/shared/settings`).
- **External Static Webpages Prepared:** `mobile/legal/privacy-policy.html`, `mobile/legal/terms.html`, `mobile/legal/account-deletion.html`.
- **Gap [P0]:** Static HTML files in `mobile/legal/` must be deployed to the school's public HTTPS domain and passed via `--dart-define=PRIVACY_POLICY_URL=...` and `ACCOUNT_DELETION_URL=...` in the final store build.

**Status:** **PARTIAL** (**P0** public HTTPS URL hosting)

---

## D. Children & Student Data Protection

- **Tenant & Context Isolation:** Every API request carries `Bearer` JWT + verified `X-Context-Type` & `X-Context-Id` headers checked server-side by `requireContext` and `assertCanAccessStudent`.
- **Admin Blocking on Mobile:** `POST /auth/mobile/login` rejects admin-only accounts (`403`) and strips `admin` role for dual-role users; `AppContext.fromJson` throws `FormatException` on `admin` (verified in `core_security_test.dart`).
- **Salary Isolation:** `ContextType.isStaffWithSalary` is `false` for `student` and `parent`; `SchoolRepository.fetchMySalarySlips` throws `StateError`, `GoRouter` redirects `/staff/salary`, and `SalarySlipsScreen` denies student/parent at UI boundary (verified in `core_security_test.dart` and `auth_and_widgets_test.dart`).
- **Class <5 Gate:** `ParentDashboard` surfaces `GET /students/:studentId/login-eligibility` status; Nursery–Class 4 students cannot hold independent credentials.
- **Screen Capture Protection:** `MainActivity.kt` + `ScreenProtector` applies `WindowManager.LayoutParams.FLAG_SECURE` on `SalarySlipsScreen`, `ExamResultsScreen`, and `FeesPaymentScreen`.

**Status:** **PASS**

---

## E. Permission Audit (Verified from Merged Release `AndroidManifest.xml`)

Inspected `mobile/build/app/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml`:

| Permission in Merged Manifest | Source | Feature & User Benefit | Runtime Handling & Denial Behavior | Status |
|---|---|---|---|---|
| `android.permission.INTERNET` | App manifest | School SaaS REST API & Razorpay verification | Normal permission; offline errors show non-crashing retry UI | **PASS** |
| `android.permission.ACCESS_NETWORK_STATE` | App manifest | Connectivity awareness | Normal permission | **PASS** |
| `android.permission.POST_NOTIFICATIONS` | App manifest | Attendance, fee receipt & notice alerts (Android 13+) | `PermissionService.requestNotificationsWithRationale` explains benefit first; denial keeps in-app Notification Center working | **PASS** |
| `android.permission.ACCESS_COARSE_LOCATION` & `ACCESS_FINE_LOCATION` | App manifest + `geolocator_android` | Driver active-trip foreground location only | `PermissionService.requestDriverTripLocationWithDisclosure` shows prominent disclosure before prompt; stops immediately on `End Trip` or `dispose()`; denial allows manual trip start | **PASS** |
| `android.permission.NFC` | Merged by `razorpay_flutter` | Optional tap-to-pay card checkout (`required="false"`) | Handled by Razorpay SDK if user taps card | **PASS** |
| `android.permission.READ_BASIC_PHONE_STATE` | Merged by `razorpay_flutter` | Normal permission used by Razorpay UPI/checkout risk checks | Normal permission (no phone number/call log access) | **PASS** |
| `AD_ID`, `ACCESS_BACKGROUND_LOCATION`, `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `CAMERA`, `READ_CONTACTS`, `READ_SMS`, `RECORD_AUDIO` | **Explicitly Absent / Removed** | Not needed (`image_picker` uses Android Photo Picker) | Verified absent in merged release manifest | **PASS** |

**Status:** **PASS**

---

## F. Security Audit

- **Credential Storage:** `SecureStorageService` uses `flutter_secure_storage` (`11.2.0`) with Android Keystore (`RSA_ECB_OAEPwithSHA_256andMGF1Padding` + `AES_GCM_NoPadding`); `allowBackup="false"`, `backup_rules.xml` and `data_extraction_rules.xml` exclude shared preferences & databases.
- **Session & Refresh Rotation:** `ApiClient` executes single-flight `POST /auth/refresh` with `Cookie: refreshToken=...` on `401`, updates rotated cookie + access token, and triggers `handleSessionExpired` (wiping storage + redirecting to `/login`) on failure.
- **Secret Hygiene:** `git status -s` confirms `mobile/android/key.properties` and `mobile/android/keystore/upload-keystore.jks` are untracked/gitignored; no hardcoded passwords, Razorpay secrets, or API keys in Dart source.
- **Backend Non-Regression:** `npm --prefix backend run lint` (`0` errors) and `npm --prefix backend test` (`89/89` non-DB tests passed, `8` DB-env-gated tests skipped, `0` failed).

**Status:** **PASS**

---

## G. Performance Audit

- **Asset & Font Optimization:** Flutter icon tree-shaking reduced `MaterialIcons-Regular.otf` by `99.5%` (`1.64 MB -> 8.8 KB`) and `CupertinoIcons.ttf` by `99.7%`.
- **Media Compression & Caching:** `ProfileSettingsScreen` compresses images via `flutter_image_compress` (`720x720`, quality `75`) before Cloudinary upload; `CachedNetworkImage` uses bounded `maxWidth`/`maxHeight`.
- **Lazy List Rendering:** All lists use `ListView.builder` / `ListView` without preloading school-wide datasets.
- **Location Lifecycle:** Driver `Geolocator.getPositionStream` uses `distanceFilter: 30` and cancels immediately on `End Trip` or `dispose()`.
- **Startup & Memory Profiling on Device:** **NOT TESTED** (no physical Android device or emulator attached in build environment).

**Status:** **PARTIAL** (build-time optimizations verified; live device memory/startup profiling **NOT TESTED**)

---

## H. Device Compatibility & E2E Testing

- **Static Analysis (`flutter analyze`):** **PASS** (`0` issues).
- **Automated Unit & Widget Tests (`flutter test`):** **PASS** (`6/6` tests passing in `core_security_test.dart` and `auth_and_widgets_test.dart`).
- **Physical Device / Emulator Runtime Testing:** **NOT TESTED** — `flutter doctor` reported no connected Android emulator or physical Android device (`adb` not on PATH / no AVD running). All 5 role live E2E journeys, Razorpay sandbox UI, offline/network-drop transitions, back navigation, rotation, and low-memory recovery must be executed on a physical Android device/emulator before Closed Testing promotion.

**Status:** **NOT TESTED** (**P0** release gate)

---

## I. AAB and Signing Verification

- **Artifact Path:** `mobile/build/app/outputs/bundle/release/app-release.aab` (`50M` / `52.8 MB`)
- **Signing Verification:** `jarsigner -verify -certs mobile/build/app/outputs/bundle/release/app-release.aab` returned `jar verified.` (self-signed local upload certificate `CN=CHH School Connect`; ready for Google Play App Signing upload key enrollment).
- **Bundle Metadata Verified:** Contains `proguard.map`, `arm64-v8a`, `armeabi-v7a`, and `x86_64` `.sym` native debug symbols.

**Status:** **PASS**

---

## J. Play Console Submission Readiness

| Requirement | Status | Priority | Notes |
|---|---|---|---|
| App Name, Short/Full Descriptions, Release Notes | **PASS** | — | Prepared in `mobile/play_store/PLAY_CONSOLE_SUBMISSION.md` |
| Play Store Icon (`512x512`) & Feature Graphic (`1024x500`) | **PASS** | — | Generated in `mobile/play_store/assets/` |
| Phone & Tablet Screenshots | **NOT TESTED** | **P0** | Capture from emulator/physical device before submission |
| Live Hosted Privacy Policy & Account Deletion URLs | **BLOCKED** | **P0** | Host `mobile/legal/*.html` on public HTTPS domain |
| Live Seeded Demo Server for Play Reviewers | **BLOCKED** | **P1** | Deploy backend + `npm run seed` (`CHH-DEMO`) + Stage-2 routes (`019`–`027`) |
| Firebase `google-services.json` for Push (FCM) | **PARTIAL** | **P1** | `POST_NOTIFICATIONS` + in-app inbox ready; remote FCM requires Firebase project config |

---

## Prioritized Action List to Reach `READY FOR CLOSED TESTING` / `READY FOR PRODUCTION SUBMISSION`

1. **[P0]** Run the app on a physical Android device (API 33–36) and Android Emulator; execute full 5-role E2E QA (including Razorpay test checkout, Driver foreground GPS, and multi-child switching) and capture Play Store screenshots.
2. **[P0]** Host `mobile/legal/privacy-policy.html`, `terms.html`, and `account-deletion.html` on an HTTPS domain and rebuild `.aab` with production `--dart-define=API_BASE_URL=...`, `PRIVACY_POLICY_URL=...`, `ACCOUNT_DELETION_URL=...`, and `RAZORPAY_KEY_ID=...`.
3. **[P1]** Deploy the backend Stage-2 REST routes matching SQL migrations `019`–`027` (`/leaves`, `/salary-slips/me`, `/class-tests`, `/projects`, `/bus-trips`, `/gate-logs`, `/me/deletion-request`) and optionally configure Firebase `google-services.json` for remote FCM push delivery.
