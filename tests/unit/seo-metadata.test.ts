import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Metadata } from "next";
import { metadata as atsHub } from "@/app/ats-resume/layout";
import { metadata as keywordHub } from "@/app/resume-keyword/layout";
import { metadata as privacy } from "@/app/legal/privacy/page";
import { metadata as terms } from "@/app/legal/terms/page";
import { metadata as refund } from "@/app/legal/refund/page";

// Search engines treat pages with the same title, description and canonical
// as copies of one page. /ats-resume once had NO metadata and inherited the
// homepage's, so it looked like a duplicate of "/".
const HOMEPAGE_TITLE = "Free ATS Resume Checker & Score | Get Resume AI";

const pages: Record<string, Metadata> = {
  "/ats-resume": atsHub,
  "/resume-keyword": keywordHub,
  "/legal/privacy": privacy,
  "/legal/terms": terms,
  "/legal/refund": refund,
};

const text = (v: unknown) => (typeof v === "string" ? v : "");

describe("every static page identifies itself", () => {
  for (const [path, meta] of Object.entries(pages)) {
    test(`${path}: own canonical, og:url, title and description`, () => {
      assert.equal(meta.alternates?.canonical, path, "canonical");
      assert.equal((meta.openGraph as { url?: unknown })?.url, path, "og:url");
      assert.ok(text(meta.title).length > 10, "title");
      assert.ok(text(meta.description).length > 40, "description");
    });
  }

  test("titles do not repeat the brand (the root template already adds it)", () => {
    for (const [path, meta] of Object.entries(pages)) {
      assert.doesNotMatch(text(meta.title), /Get Resume AI/, path);
    }
  });

  test("no page reuses the homepage title", () => {
    for (const [path, meta] of Object.entries(pages)) {
      assert.notEqual(text(meta.title), HOMEPAGE_TITLE, path);
    }
  });

  test("titles and descriptions are unique across these pages", () => {
    const titles = Object.values(pages).map((m) => text(m.title));
    const descriptions = Object.values(pages).map((m) => text(m.description));
    assert.equal(new Set(titles).size, titles.length);
    assert.equal(new Set(descriptions).size, descriptions.length);
  });

  test("the role directory describes the role directory, not the checker tool", () => {
    assert.match(text(atsHub.title), /role/i);
    assert.doesNotMatch(text(atsHub.title), /^Free ATS Resume Checker & Score/);
  });
});

describe("pages whose metadata lives in the page file", () => {
  for (const [file, path] of [
    ["app/page.tsx", '"/"'],
    ["app/ats-friendly-resume-format/page.tsx", "PATH"],
  ] as const) {
    test(`${file} declares a canonical`, () => {
      const src = readFileSync(file, "utf8");
      assert.ok(src.includes(`canonical: ${path}`), file);
    });
  }
});
