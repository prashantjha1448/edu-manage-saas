# Manual Test Checklist — Landing Stage L2 (Inner Pages & Demo Form)

Run all commands from the repository root (`SCHOOL MANAGEMENT SYS/`).

---

## 1. Start the Production Server
```bash
npm --prefix landing run build && npm --prefix landing run start
```
Base URL: `http://localhost:3001`

---

## 2. Verify All L2 Routes & Shared Nav / Footer
Open each page directly and also click through the shared header & footer links:
- `http://localhost:3001/features`
- `http://localhost:3001/about`
- `http://localhost:3001/contact`
- `http://localhost:3001/privacy`
- `http://localhost:3001/terms`
- `http://localhost:3001/delete-account`
- `http://localhost:3001/non-existent-page-404`

Expected:
- Every page shares the fixed glass navbar and FAQ + 3-column footer.
- Clicking `"Request a demo"` in the navbar or Home Hero navigates to `/contact`.
- The 404 route shows `"The page you’re looking for can’t be found."` with `"Back to home"` and `"Request a demo"` links.

---

## 3. Contact / Request a Demo Form (`/contact`)
1. **Empty / Invalid Submit (`Keyboard Only`):**
   - Tab to `"Request a demo"` submit button and press `Enter`.
   - Expected: Validation errors appear below required fields, focus moves directly to the first invalid field (`School name`), and `aria-invalid="true"` is set.
2. **Valid Submit & Zero Browser Storage:**
   - Open Chrome DevTools -> **Application** (`Local Storage`, `Session Storage`, `Cookies`).
   - Fill valid school details, work email, 10+ digit phone, and submit.
   - Expected: Success status banner announces `"Request received."` with a `Reference: INQ-...` code; Local Storage, Session Storage, and Cookies remain completely empty.
3. **Rate Limit Check (`429`):**
   - Submit 6 times within 15 minutes from the same IP; the 6th returns HTTP `429` (`Too many demo requests from this connection. Please wait a few minutes.`).
4. **Honeypot Check (`curl`):**
   ```bash
   curl -s -X POST http://localhost:3001/api/demo \
     -H "Content-Type: application/json" \
     -d '{"schoolName":"Bot School","board":"CBSE","city":"Delhi","state":"Delhi","contactName":"Bot","contactDesignation":"Admin","contactEmail":"bot@example.com","contactPhone":"+919876543210","companyWebsite":"https://spam.example"}'
   ```
   Expected: Server does not forward spam (`referenceCode: "DEMO-RECEIVED"`).

---

## 4. Single-File Placeholder Data Editing (`Data_content.ts`)
1. Open `landing/src/config/Data_content.ts`.
2. Edit any placeholder text under `pages.about`, `pages.contact`, `pages.privacy`, `pages.terms`, or `pages.deleteAccount`.
3. Confirm in `npm run dev` (or after `npm run build`) that the updated copy reflects immediately across the page, `<title>`, JSON-LD, and `/llms.txt`.

---

## 5. View Source, Mobile `360px`, Light/Dark & Reduced Motion
1. `view-source:` on `/about`, `/contact`, `/privacy`, `/terms`, `/delete-account`, `/features`: confirm `<h1>`, answer-first `.lead`, sections, and `BreadcrumbList` JSON-LD are all present in initial server HTML.
2. Test all inner pages at `360 x 800` viewport width (`scrollWidth <= 360`), in `prefers-color-scheme: light` and `dark`, and with keyboard `Tab` order only.
