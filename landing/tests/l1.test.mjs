import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

test("L1 prerendered home HTML renders all 5 sections with exact prototype copy on server", () => {
  const html = fs.readFileSync(
    path.join(root, ".next/server/app/index.html"),
    "utf8"
  );

  // Section 1: Hero
  assert.equal(html.includes('id="hero"'), true);
  assert.equal(
    html.includes("<h1>School management, beautifully simple.</h1>"),
    true
  );
  assert.equal(html.includes("Request a demo"), true);
  assert.equal(html.includes("See how it works"), true);

  // Section 2: Four steps
  assert.equal(html.includes('id="how"'), true);
  assert.equal(html.includes("Up and running in four steps."), true);
  for (const stepTitle of [
    "Add your school.",
    "Invite your people.",
    "Run the day.",
    "Stay in sync.",
  ]) {
    assert.equal(html.includes(stepTitle), true, `Missing step title: ${stepTitle}`);
  }

  // Section 3: Benefits reveal + 4 cards
  assert.equal(html.includes('id="why"'), true);
  for (const word of ["One", "paperwork,", "everyone", "today."]) {
    assert.equal(html.includes(word), true, `Missing reveal word: ${word}`);
  }
  for (const cardTitle of [
    "One login, every role.",
    "Less paperwork.",
    "Private by design.",
    "Made for phones.",
  ]) {
    assert.equal(html.includes(cardTitle), true, `Missing benefit card: ${cardTitle}`);
  }

  // Section 4: Partners stats (above) + marquee (bottom) + sr summary
  assert.equal(html.includes('id="partners"'), true);
  assert.equal(html.includes("Schools that run on SchoolHub."), true);
  assert.equal(html.includes("Connected schools"), true);
  assert.equal(html.includes("Years of expertise"), true);
  const statsIdx = html.indexOf("partner-stats");
  const marqIdx = html.indexOf('class="marq"');
  assert.ok(statsIdx > 0 && marqIdx > statsIdx, "Stats must render above moving marquee");
  assert.equal(
    html.includes("Partner schools using SchoolHub appear here."),
    true
  );

  // Section 5: Footer
  assert.equal(html.includes('id="contact"'), true);
  assert.equal(html.includes("Questions, answered."), true);
});
