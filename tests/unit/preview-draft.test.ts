import { test } from "node:test";
import assert from "node:assert/strict";
import { readPreview, savePreview } from "@/lib/preview-draft";

test("preview expires, can be discarded and tolerates blocked storage", (t) => {
  let raw: string | null = null;
  const storage = {
    setItem: (_: string, value: string) => {
      raw = value;
    },
    getItem: () => raw,
    removeItem: () => {
      raw = null;
    },
  };
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    value: storage,
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: { setTimeout() {} },
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "sessionStorage");
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
  });

  const draft = { resumeText: "resume", jobDescription: "job" };
  assert.equal(savePreview(draft), true);
  assert.equal(readPreview()?.resumeText, "resume");
  assert.equal(savePreview(null), true);
  assert.equal(readPreview(), null);
  savePreview(draft);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 16 * 60 * 1000);
  assert.equal(readPreview(), null);
  assert.equal(raw, null);
  storage.removeItem = () => {
    throw new Error("storage unavailable");
  };
  assert.equal(savePreview(draft), false);
  assert.equal(readPreview(), null);
});
