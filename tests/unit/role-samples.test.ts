import { test } from "node:test";
import assert from "node:assert/strict";
import roles from "@/data/ats-roles.json";
import { roleSample } from "@/components/marketing/sample-data";

test("each role has a usable sample for its own preview", () => {
  for (const role of roles) {
    const sample = roleSample(role);
    assert.ok(sample.resume.includes(role.title) && sample.resume.length >= 50);
    assert.ok(sample.job.includes(role.title) && sample.job.length >= 50);
  }
});
