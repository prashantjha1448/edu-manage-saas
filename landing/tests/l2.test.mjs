import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const EXPECTED_PAGES = [
  { file: "features.html", h1: "Everything a school needs to run smoothly." },
  { file: "about.html", h1: "Software that keeps schools calm." },
  { file: "contact.html", h1: "Request a demo for your school." },
  { file: "privacy.html", h1: "Privacy policy." },
  { file: "terms.html", h1: "Terms of use." },
  { file: "delete-account.html", h1: "Delete my account." },
];

test("L2 prerendered pages render real SSR HTML, unique SEO titles/descriptions, hreflang, and BreadcrumbList JSON-LD", () => {
  const seenTitles = new Set();

  for (const page of EXPECTED_PAGES) {
    const htmlPath = path.join(root, ".next/server/app", page.file);
    assert.equal(fs.existsSync(htmlPath), true, `Missing ${page.file}`);
    const html = fs.readFileSync(htmlPath, "utf8");

    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    assert.ok(titleMatch, `Missing <title> in ${page.file}`);
    assert.ok(titleMatch[1].length < 60, `Title too long in ${page.file}: ${titleMatch[1]}`);
    assert.equal(seenTitles.has(titleMatch[1]), false, `Duplicate title: ${titleMatch[1]}`);
    seenTitles.add(titleMatch[1]);

    const descMatch = html.match(/<meta name="description" content="([^"]+)"/);
    assert.ok(descMatch, `Missing description in ${page.file}`);
    assert.ok(descMatch[1].length < 160, `Description too long in ${page.file}`);

    assert.equal(html.includes(`<h1>${page.h1}</h1>`), true, `Missing H1 in ${page.file}`);
    assert.equal(
      html.includes('hrefLang="hi"') || html.includes('hreflang="hi"'),
      true,
      `Missing hi hreflang in ${page.file}`
    );

    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, `Missing JSON-LD in ${page.file}`);
    const parsed = JSON.parse(ldMatch[1]);
    const types = (parsed["@graph"] || []).map((node) => node["@type"]);
    assert.equal(types.includes("BreadcrumbList"), true, `Missing BreadcrumbList in ${page.file}`);
  }
});

test("Contact DemoForm stores zero browser storage and /api/demo validates + rate-limits + checks honeypot", () => {
  const formSrc = fs.readFileSync(
    path.join(root, "src/components/DemoForm.tsx"),
    "utf8"
  );
  assert.equal(formSrc.includes("localStorage"), false);
  assert.equal(formSrc.includes("sessionStorage"), false);
  assert.equal(formSrc.includes("document.cookie"), false);
  assert.equal(formSrc.includes("companyWebsite"), true);

  const apiSrc = fs.readFileSync(
    path.join(root, "src/app/api/demo/route.ts"),
    "utf8"
  );
  assert.equal(apiSrc.includes("demoRequestSchema.safeParse"), true);
  assert.equal(apiSrc.includes("isRateLimited"), true);
  assert.equal(apiSrc.includes("companyWebsite"), true);

  const sitemap = fs.readFileSync(
    path.join(root, ".next/server/app/sitemap.xml.body"),
    "utf8"
  );
  for (const slug of ["/features", "/about", "/contact", "/privacy", "/terms", "/delete-account"]) {
    assert.equal(sitemap.includes(slug), true, `Missing ${slug} in sitemap.xml`);
  }
});
