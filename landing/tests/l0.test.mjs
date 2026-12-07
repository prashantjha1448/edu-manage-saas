import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

test("package.json pins all dependency versions without ^ or ~", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  for (const section of ["dependencies", "devDependencies"]) {
    for (const [name, version] of Object.entries(pkg[section] ?? {})) {
      assert.equal(
        /^\d+\.\d+\.\d+$/.test(version),
        true,
        `${name} version "${version}" must be exact`
      );
    }
  }
});

test("source code contains zero dangerouslySetInnerHTML usages", () => {
  const srcDir = path.join(root, "src");
  const stack = [srcDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, "utf8");
        assert.equal(
          content.includes("dangerouslySetInnerHTML"),
          false,
          `Found disallowed dangerouslySetInnerHTML in ${fullPath}`
        );
      }
    }
  }
});

test("prerendered home HTML has SSR content, SEO constraints, and matching FAQ JSON-LD", () => {
  const htmlPath = path.join(root, ".next/server/app/index.html");
  assert.equal(fs.existsSync(htmlPath), true, "Run next build before testing");
  const html = fs.readFileSync(htmlPath, "utf8");

  const titleMatch = html.match(/<title>([^<]+)<\/title>/);
  assert.ok(titleMatch, "Missing <title>");
  assert.ok(titleMatch[1].length < 60, `Title too long (${titleMatch[1].length})`);

  const descMatch = html.match(/<meta name="description" content="([^"]+)"/);
  assert.ok(descMatch, "Missing meta description");
  assert.ok(
    descMatch[1].length < 160,
    `Description too long (${descMatch[1].length})`
  );

  assert.equal(html.includes('content="light dark"'), true, "Missing color-scheme meta");
  assert.equal(
    html.includes('hrefLang="hi"') || html.includes('hreflang="hi"'),
    true,
    "Missing hi hreflang"
  );
  assert.equal(
    html.includes("<h1>School management, beautifully simple.</h1>"),
    true,
    "H1 must be rendered in server HTML"
  );

  const jsonLdMatch = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/
  );
  assert.ok(jsonLdMatch, "Missing JSON-LD script");
  const graph = JSON.parse(jsonLdMatch[1])["@graph"];
  assert.deepEqual(
    graph.map((node) => node["@type"]),
    ["Organization", "WebSite", "SoftwareApplication", "FAQPage"]
  );

  const faqNode = graph.find((node) => node["@type"] === "FAQPage");
  assert.equal(faqNode.mainEntity.length, 4);
  for (const item of faqNode.mainEntity) {
    assert.equal(
      html.includes(`<summary>${item.name}</summary>`),
      true,
      `Missing visible FAQ question: ${item.name}`
    );
    assert.equal(
      html.includes(`<p>${item.acceptedAnswer.text}</p>`),
      true,
      `Missing visible FAQ answer matching JSON-LD for: ${item.name}`
    );
  }
});

test("robots, sitemap, llms.txt, and security headers exist", () => {
  const robots = fs.readFileSync(
    path.join(root, ".next/server/app/robots.txt.body"),
    "utf8"
  );
  assert.equal(robots.includes("OAI-SearchBot"), true);
  assert.equal(robots.includes("Sitemap:"), true);

  const sitemap = fs.readFileSync(
    path.join(root, ".next/server/app/sitemap.xml.body"),
    "utf8"
  );
  assert.equal(sitemap.includes("<loc>"), true);
  assert.equal(sitemap.includes('hreflang="hi"'), true);

  const llms = fs.readFileSync(
    path.join(root, ".next/server/app/llms.txt.body"),
    "utf8"
  );
  assert.equal(llms.includes("# SchoolHub"), true);

  const nextConfig = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
  for (const directive of [
    "Content-Security-Policy",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "frame-ancestors 'none'",
  ]) {
    assert.equal(
      nextConfig.includes(directive),
      true,
      `Missing security header directive: ${directive}`
    );
  }
});
