import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { reserveScan, releaseScan, scanRequestId } from "@/lib/scan-request";
import { rewriteCandidates } from "@/lib/rewrite-candidates";

test("only a retry of the same submission shares a scan ID", () => {
  const id = scanRequestId("alice", "key", "resume", "job");
  assert.equal(id, scanRequestId("alice", "key", "resume", "job"));
  assert.notEqual(id, scanRequestId("bob", "key", "resume", "job"));
  assert.notEqual(id, scanRequestId("alice", "new", "resume", "job"));
  assert.notEqual(id, scanRequestId("alice", "key", "resume", "other"));
});

test("concurrent requests reserve once, release failed work and replay completed reports", async () => {
  const id = scanRequestId("alice", "key", "resume", "job");
  let claimed = false;
  let report: object | null = null;
  const db = createClient("https://db.example.test", "test", {
    global: {
      fetch: async (url, init) => {
        const query = new URL(String(url)).searchParams;
        if (init?.method === "POST") {
          if (claimed) return Response.json({ code: "23505" }, { status: 409 });
          assert.deepEqual(JSON.parse(String(init.body)), {
            user_id: "alice",
            id,
            resume_text: "",
            jd_text: "",
            result_json: null,
          });
          claimed = true;
          return new Response(null, { status: 201 });
        }
        assert.equal(query.get("user_id"), "eq.alice");
        assert.equal(query.get("id"), "eq." + id);
        if (init?.method === "DELETE") {
          assert.equal(query.get("result_json"), "is.null");
          if (!report) claimed = false;
          return new Response(null, { status: 204 });
        }
        return Response.json({ result_json: report });
      },
    },
  });

  const claim = () => reserveScan(db, "alice", id);
  const results = await Promise.all([claim(), claim()]);
  assert.equal(results.filter((r) => r.claimed).length, 1);
  assert.deepEqual(
    results.find((r) => !r.claimed),
    { claimed: false, report: null },
  );
  await releaseScan(db, "alice", id);
  assert.equal((await claim()).claimed, true);
  report = { ats_analysis: { overall_score: 78 } };
  await releaseScan(db, "alice", id);
  assert.deepEqual(await claim(), { claimed: false, report });
});

test("generation only sees the selected plan's distinct candidates", () => {
  assert.deepEqual(
    rewriteCandidates(["Grew 10%", "Built UI", "Built UI", "Shipped API"], 2),
    {
      selected: ["Built UI", "Shipped API"],
      remaining: 1,
    },
  );
});
