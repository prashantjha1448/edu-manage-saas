# Manual Test Checklist — Landing Stage L1 (Home 5 Sections & Motion)

Run all commands from the repository root (`SCHOOL MANAGEMENT SYS/`).

---

## 1. Start the Production Server
```bash
npm --prefix landing run build && npm --prefix landing run start
```
Open `http://localhost:3001/` in Chrome/Safari.

---

## 2. Desktop Scroll Choreography (Lenis + GSAP + ScrollTrigger)
1. **On initial load (Section 1 — Hero):**
   - Headline (`School management, beautifully simple.`), lead sentence, `"Request a demo"`, and `"See how it works"` rise in smoothly once.
   - Desktop web admin frame and Android phone frame peek cleanly at the bottom.
2. **Scroll slowly down through Section 1 (`#hero`):**
   - Hero pins briefly; headline/CTAs fade upward while the web admin window scales forward (`rotateX` settles from `24deg` to `0deg`) and the Android phone glides in beside it.
   - Top glass navbar hides smoothly as you scroll down past `160px`, and returns as soon as you scroll up.
3. **Scroll through Section 2 (`#how` — 4 Easy Steps):**
   - Section pins cleanly with heading `Up and running in four steps.` and a blue progress bar along the bottom.
   - Large gradient numerals `1` -> `2` -> `3` -> `4` and titles (`Add your school.`, `Invite your people.`, `Run the day.`, `Stay in sync.`) crossfade cleanly as the progress bar fills left-to-right.
4. **Scroll through Section 3 (`#why` — Benefits):**
   - Large statement (`One app for the whole school...`) brightens word by word with scroll.
   - All 4 benefit cards (`One login, every role.`, `Less paperwork.`, `Private by design.`, `Made for phones.`) enter together once when reaching view.
5. **Inspect Section 4 (`#partners` — Stats Above + Moving Partners Below):**
   - Directly below `Schools that run on SchoolHub.`, verify the 2 stat cards (`Connected schools` and `Years of expertise`) render cleanly **above** the moving partner strip.
   - Below the stats, verify the horizontal marquee of placeholder school tiles (`A Partner school` .. `H Partner school`) scrolls continuously in a seamless infinite loop with soft left/right edge fade.
   - Hover the mouse over the marquee: scrolling pauses smoothly; move cursor away: scrolling resumes.
   - Test single-file editing: edit any text, stat value, image path, or partner name in `landing/src/config/Data_content.ts` and confirm the page and `/llms.txt` reflect the change immediately in `npm run dev`.
6. **Inspect Section 5 (`#contact` — Footer):**
   - Click `"Request a demo"` or `"See how it works"` in the nav/hero: Lenis smoothly scrolls to the section without jumpiness.
   - Expand/collapse all 4 native `<details>` FAQ questions (`Questions, answered.`).

---

## 3. Light & Dark Mode
In Chrome DevTools -> **Rendering -> Emulate CSS media feature `prefers-color-scheme`**:
- Switch between `light` (`#fbfbfd`) and `dark` (`#000000`) while scrolling through all 5 sections. Verify crisp contrast on cards (`#fff` / `#1c1c1e`), gradient numerals, hairline borders, and phone frame.

---

## 4. Reduced Motion (`prefers-reduced-motion: reduce`)
In Chrome DevTools -> **Rendering -> Emulate CSS media feature `prefers-reduced-motion: reduce`**, reload `http://localhost:3001/`:
- Confirm NO Lenis hijacking, NO pinned `#hero` or `#how`, NO scrub animation, all 4 steps stacked vertically and readable (`opacity: 1`), progress bar hidden, marquee tiles wrapped statically, and navbar stays visible.

---

## 5. Mobile (`360px` Width) & Touch
1. Open Chrome DevTools Device Toolbar at `360 x 800`.
2. Confirm zero horizontal scroll (`document.documentElement.scrollWidth <= 360`), `.phone` mockup hides cleanly below `700px`, `#how` switches to stacked 1-column numerals (`120px`), and touch scrolling remains native (no Lenis wheel hijacking).

---

## 6. Keyboard Navigation & View Source
1. Tab through the page: `Skip to content` -> `SchoolHub` -> nav links / mobile menu -> Hero CTAs -> Footer FAQ `<summary>` (`Enter`/`Space`) -> Footer links. Verify visible `3px` blue focus rings everywhere.
2. Open `view-source:http://localhost:3001/` and verify ALL 5 sections' headings, 4 steps, benefit statement/cards, partner placeholder labels, and FAQ answers are already present in the initial server HTML.
