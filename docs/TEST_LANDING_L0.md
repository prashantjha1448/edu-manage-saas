# Manual Test Checklist — Landing Stage L0

Run all commands from the repository root (`SCHOOL MANAGEMENT SYS/`).

---

## 1. Start the Production Server
```bash
npm --prefix landing run build && npm --prefix landing run start
```
Expected:
- Build completes with exit code `0` and marks `/` as `○ (Static)`.
- Server starts on `http://localhost:3001`.

---

## 2. View Source & Server-Rendered HTML (SSR / SEO)
Open `view-source:http://localhost:3001/` in Chrome, or inspect via terminal:
```bash
curl -s http://localhost:3001/ | grep -E "<title>|<h1|application/ld\+json|hrefLang|color-scheme"
```
Expected:
- Full HTML (`<h1>School management, beautifully simple.</h1>`, lead summary, nav links, footer FAQ, and copyright) is present in the initial server response without waiting for client JS.
- `<title>SchoolHub: School management, beautifully simple</title>` (under 60 chars) and meta description (under 160 chars) are present.
- `<meta name="color-scheme" content="light dark"/>` is in `<head>`.
- `hrefLang="en"` and `hrefLang="hi"` links point to `/` and `/hi`.
- `<script type="application/ld+json">` contains `Organization`, `WebSite`, `SoftwareApplication`, and `FAQPage` whose 4 questions/answers match the visible footer FAQ text verbatim.

---

## 3. SEO & AI Crawler Endpoints (GEO / AIO)
Verify each endpoint returns `200 OK`:
```bash
curl -s http://localhost:3001/robots.txt
curl -s http://localhost:3001/sitemap.xml
curl -s http://localhost:3001/llms.txt
```
Expected:
- `/robots.txt` allows `/`, lists major search & AI crawlers (`OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`), and declares `Sitemap`.
- `/sitemap.xml` returns valid XML with `/` and `en`/`hi` alternates.
- `/llms.txt` returns accurate plain-language product facts for `SchoolHub`.

---

## 4. Security Headers Check
```bash
curl -sI http://localhost:3001/ | grep -iE "content-security-policy|x-content-type-options|referrer-policy|x-frame-options|permissions-policy"
```
Expected:
- `Content-Security-Policy` includes `object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`.
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`

---

## 5. Scroll & Navigation Behaviour
1. Open `http://localhost:3001/` on desktop (`>= 1024px`).
2. Look at the top fixed glass bar: `SchoolHub` on the left, `How it works`, `Benefits`, `Schools` in quiet text, and one blue pill button `Request a demo` on the right.
3. **Scroll down** past `160px`: the header smoothly slides up out of view (`transform: translateY(-100%)`).
4. **Scroll up** slightly: the header immediately slides back into view.
5. Click `How it works` or `Benefits`: the page scrolls cleanly to that section without the fixed bar overlapping the heading.

---

## 6. Light Mode & Dark Mode (`prefers-color-scheme`)
1. Open Chrome DevTools -> **More tools -> Rendering -> Emulate CSS media feature `prefers-color-scheme`**.
2. Switch between `light` (`#fbfbfd` background, `#1d1d1f` text, `#ffffff` cards) and `dark` (`#000000` background, `#f5f5f7` text, `#1c1c1e` cards).
Expected:
- Colors, hairline borders, glass nav backdrop, native form/scrollbar chrome, and WCAG AA text/button contrast switch cleanly with zero unstyled flash.

---

## 7. Reduced Motion (`prefers-reduced-motion: reduce`)
1. In Chrome DevTools -> **Rendering -> Emulate CSS media feature `prefers-reduced-motion`**, select `reduce`.
2. Scroll down past `160px` and back up.
Expected:
- The top navigation stays visible and static (does not animate or slide out on scroll), and transitions are disabled.

---

## 8. Mobile Viewport (`360px` Width)
1. In Chrome DevTools Device Toolbar, set viewport width to `360px` (e.g., `360 x 800`).
2. Scroll top to bottom and open the footer FAQ items.
Expected:
- Zero horizontal scroll (`document.documentElement.scrollWidth <= 360`).
- Top bar cleanly displays `SchoolHub`, the circular `Menu` button, and `Request a demo` pill without clipping or wrapping.
- Tapping the `Menu` button opens a popover card with `How it works`, `Benefits`, and `Schools`; pressing `Esc` or tapping outside dismisses it natively.

---

## 9. Keyboard-Only Navigation & Accessibility
1. Click the address bar, then press `Tab` to enter the page.
Expected:
- First `Tab` reveals the `"Skip to content"` pill in the top-left with a clear blue focus ring; pressing `Enter` skips past `<nav>` into `<main>`.
- Every nav link, mobile menu button, `"Request a demo"` button, FAQ `<summary>` item, and footer link is reachable in logical order with a visible `3px` blue focus outline.
- Pressing `Enter` or `Space` on any FAQ question expands/collapses its answer cleanly (`+` changes to `–`).
