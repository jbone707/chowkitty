// Copy check: fails the build on on-screen text that breaks the house copy rules.
//
// Checks, in src/**/*.ts(x), index.html, admin.html and public/*.html:
//  1. No em dash (U+2014) anywhere in source. Model text is cleaned at runtime by
//     receiptNormalize.ts, which names the character only as an escape.
//  2. Headings (<h1>, <h2>) with literal text are Title Case: every word of four
//     or more letters starts with a capital.
//
// Deliberately ignores:
//  - Headings whose text comes from an expression ({...}); those are checked by
//    reading the rendered page.
//  - <h2 className="eyebrow">: the eyebrow style renders in capitals, so its
//    source case never reaches the screen.
//  - Test files (*.test.ts).

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|html)$/.test(e.name) && !/\.test\.ts$/.test(e.name)) files.push(p);
  }
})(path.join(root, "src"));
files.push(path.join(root, "index.html"), path.join(root, "admin.html"));
// The public trust pages (privacy, terms, security, contact) are plain HTML in public/.
for (const e of fs.readdirSync(path.join(root, "public"))) if (e.endsWith(".html")) files.push(path.join(root, "public", e));

const SMALL = new Set(["with", "from", "into", "onto", "over", "than", "that", "this", "your"]);
const problems = [];

for (const f of files) {
  const text = fs.readFileSync(f, "utf8");
  const rel = path.relative(root, f);
  text.split("\n").forEach((line, i) => {
    if (line.includes("—")) problems.push(`${rel}:${i + 1}: em dash on screen: ${line.trim()}`);
  });
  for (const m of text.matchAll(/<h([12])([^>]*)>([^<{]+)<\/h\1>/g)) {
    if (/className="eyebrow"/.test(m[2])) continue;
    const words = m[3].trim().split(/\s+/);
    const bad = words.filter((w) => /^[a-z][a-z'-]{3,}$/.test(w) && !SMALL.has(w));
    if (bad.length) {
      const line = text.slice(0, m.index).split("\n").length;
      problems.push(`${rel}:${line}: heading not in Title Case ("${m[3].trim()}"): ${bad.join(", ")}`);
    }
  }
}

if (problems.length) {
  console.error("Copy check failed:\n" + problems.join("\n"));
  process.exit(1);
}
console.log(`Copy check passed: ${files.length} files.`);
