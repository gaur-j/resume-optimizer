import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "@/app/invite/[code]/route";
import { rewardInvite } from "@/lib/referral";
import { adminState, resetAdminState } from "../stubs/supabase-admin";

test("an invite keeps the original host and the first scan uses the server opening time", async (t) => {
  const oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-only";
  t.after(() => {
    if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
    resetAdminState();
  });
  const code = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const request = new Request("https://example.test/invite/" + code);
  const response = await GET(request, { params: Promise.resolve({ code }) });
  assert.equal(response.headers.get("location"), "/?invited=1");
  const cookie = response.cookies.get("scan_invite")!;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.path, "/api/analyze");
  assert.equal(cookie.maxAge, 604800);
  const opened = cookie.value.split(".")[1];
  await rewardInvite(
    cookie.value.replace(opened, String(Number(opened) - 1000)),
    "user",
    "scan",
  );
  assert.equal(adminState().rpcCalls.length, 0);
  await rewardInvite(cookie.value, "user", "scan");
  assert.deepEqual(adminState().rpcCalls, [
    {
      fn: "reward_first_scan",
      args: {
        p_code: code,
        p_user: "user",
        p_scan: "scan",
        p_opened: new Date(Number(opened)).toISOString(),
      },
    },
  ]);
});
