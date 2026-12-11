import { afterEach, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as checkout } from "@/app/api/billing/checkout/route";
import { POST as portal } from "@/app/api/billing/portal/route";
import { POST as webhook } from "@/app/api/webhooks/dodo/route";
import { testState } from "../stubs/supabase-server";
import { adminState, resetAdminState } from "../stubs/supabase-admin";
import { jsonInit } from "../helpers/bodies";
import { USER_A, WEBHOOK_SECRET, sign, subscriptionEvent } from "../helpers/dodo";

const ENV = {
  DODO_PAYMENTS_API_KEY: "test_key",
  DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  DODO_PAYMENTS_WEBHOOK_KEY: WEBHOOK_SECRET,
  DODO_PRODUCT_ID_BASE: "prod_base",
  DODO_PRODUCT_ID_PRO: "prod_pro",
  NEXT_PUBLIC_APP_URL: "https://app.example.test",
};

// ── a fake Dodo API ─────────────────────────────────────────────────────────
type Seen = { method: string; path: string; body: Record<string, unknown> | null };
let seen: Seen[];
let dodoFails: boolean;
const realFetch = globalThis.fetch;

function installFakeDodo() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const text = init?.body ? String(init.body) : "";
    const record: Seen = {
      method: init?.method ?? "GET",
      path: url.pathname,
      body: text ? JSON.parse(text) : null,
    };
    seen.push(record);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (dodoFails) return json({ message: "internal db password=hunter2 at 10.0.0.5" }, 500);
    if (/customer-portal/.test(url.pathname)) return json({ link: "https://portal.example/session/abc" });
    if (url.pathname === "/checkouts") {
      return json({ session_id: "cks_1", checkout_url: "https://checkout.example/cks_1" });
    }
    if (url.pathname === "/customers") return json({ customer_id: "cus_NEW" });
    return json({}, 404);
  }) as typeof fetch;
}

const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, jsonInit(body));

before(() => installFakeDodo());
beforeEach(() => {
  Object.assign(process.env, ENV);
  seen = [];
  dodoFails = false;
  resetAdminState();
  const s = testState();
  s.user = { id: USER_A, email: "a@example.com", user_metadata: { full_name: "Ada Lovelace" } };
  s.subscriptionStatus = null;
  s.limiterAllows = true;
});
afterEach(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
});
// restore at the very end
process.on("exit", () => {
  globalThis.fetch = realFetch;
});

const dodoCalls = (path: RegExp) => seen.filter((s) => path.test(s.path));

describe("POST /api/billing/checkout", () => {
  test("requires a signed-in user", async () => {
    testState().user = null;
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 401);
    assert.equal(seen.length, 0);
  });

  test("rejects unknown plans without calling Dodo", async () => {
    for (const plan of ["enterprise", "", null, 5, ["base"], "BASE"]) {
      const r = await checkout(post("/api/billing/checkout", { plan }));
      assert.equal(r.status, 400, String(plan));
    }
    assert.equal(seen.length, 0);
  });

  test("rejects invalid JSON and oversized bodies", async () => {
    assert.equal((await checkout(post("/api/billing/checkout", "{not json"))).status, 400);
    const huge = JSON.stringify({ plan: "base", pad: "x".repeat(10_000) });
    assert.equal((await checkout(post("/api/billing/checkout", huge))).status, 413);
    assert.equal(seen.length, 0);
  });

  test("an account with no email cannot subscribe", async () => {
    testState().user = { id: USER_A };
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 400);
    assert.equal(seen.length, 0);
  });

  test("is rate limited", async () => {
    testState().limiterAllows = false;
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("retry-after"), "42");
    assert.equal(seen.length, 0);
  });

  test("an already-active subscriber cannot start a second subscription", async () => {
    testState().subscriptionStatus = "active";
    const r = await checkout(post("/api/billing/checkout", { plan: "pro" }));
    assert.equal(r.status, 409);
    assert.equal(seen.length, 0);
  });

  test("a lapsed subscriber (on_hold/cancelled) may subscribe again", async () => {
    for (const status of ["on_hold", "cancelled", "expired"]) {
      testState().subscriptionStatus = status;
      seen = [];
      const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
      assert.equal(r.status, 200, status);
    }
  });

  test("happy path: the SERVER chooses product, customer and user", async () => {
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { checkout_url: "https://checkout.example/cks_1" });

    const customer = dodoCalls(/^\/customers$/)[0].body!;
    assert.equal(customer.email, "a@example.com");
    assert.equal(customer.name, "Ada Lovelace");

    const session = dodoCalls(/^\/checkouts$/)[0].body!;
    assert.deepEqual(session.product_cart, [{ product_id: "prod_base", quantity: 1 }]);
    assert.deepEqual(session.customer, { customer_id: "cus_NEW" });
    assert.equal((session.metadata as Record<string, string>).user_id, USER_A);
    assert.equal(session.return_url, "https://app.example.test/dashboard/settings?subscription=success");
    assert.equal(adminState().customers.get(USER_A), "cus_NEW");
  });

  test("Pro uses the Pro product", async () => {
    await checkout(post("/api/billing/checkout", { plan: "pro" }));
    const session = dodoCalls(/^\/checkouts$/)[0].body!;
    assert.deepEqual(session.product_cart, [{ product_id: "prod_pro", quantity: 1 }]);
  });

  test("price, product, customer and user supplied by the browser are IGNORED", async () => {
    await checkout(
      post("/api/billing/checkout", {
        plan: "base",
        product_id: "prod_evil",
        amount: 1,
        price: 0,
        customer_id: "cus_evil",
        user_id: "99999999-9999-4999-8999-999999999999",
        product_cart: [{ product_id: "prod_evil", quantity: 99, amount: 1 }],
      })
    );
    const session = dodoCalls(/^\/checkouts$/)[0].body!;
    assert.deepEqual(session.product_cart, [{ product_id: "prod_base", quantity: 1 }]);
    assert.deepEqual(session.customer, { customer_id: "cus_NEW" });
    assert.equal((session.metadata as Record<string, string>).user_id, USER_A);
    assert.ok(!JSON.stringify(session).includes("evil"));
  });

  test("the Dodo customer is created once and reused", async () => {
    await checkout(post("/api/billing/checkout", { plan: "base" }));
    await checkout(post("/api/billing/checkout", { plan: "pro" }));
    assert.equal(dodoCalls(/^\/customers$/).length, 1);
    assert.equal(dodoCalls(/^\/checkouts$/).length, 2);
  });

  test("missing product configuration answers 503, not a crash", async () => {
    delete process.env.DODO_PRODUCT_ID_BASE;
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 503);
  });

  test("a Dodo outage answers 500 with a generic message (no internals)", async () => {
    dodoFails = true;
    const r = await checkout(post("/api/billing/checkout", { plan: "base" }));
    assert.equal(r.status, 500);
    const text = JSON.stringify(await r.json());
    assert.ok(!/hunter2|10\.0\.0\.5|password/.test(text));
  });
});

describe("POST /api/billing/portal", () => {
  const call = () => portal(post("/api/billing/portal", {}));

  test("requires a signed-in user", async () => {
    testState().user = null;
    assert.equal((await call()).status, 401);
  });

  test("a user who never subscribed has no portal", async () => {
    const r = await call();
    assert.equal(r.status, 404);
    assert.equal(seen.length, 0);
  });

  test("opens the portal for THEIR customer only", async () => {
    adminState().customers.set(USER_A, "cus_MINE");
    adminState().customers.set("22222222-2222-4222-8222-222222222222", "cus_OTHER");
    const r = await call();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { url: "https://portal.example/session/abc" });
    assert.ok(seen[0].path.includes("cus_MINE"));
    assert.ok(!seen[0].path.includes("cus_OTHER"));
  });

  test("is rate limited", async () => {
    testState().limiterAllows = false;
    assert.equal((await call()).status, 429);
  });
});

describe("POST /api/webhooks/dodo", () => {
  const send = (body: string, headers: Record<string, string>) => {
    const init = jsonInit(body);
    return webhook(
      new NextRequest("http://localhost/api/webhooks/dodo", {
        ...init,
        headers: { "content-type": "application/json", ...headers },
      })
    );
  };

  test("fails CLOSED when the signing key is not configured", async () => {
    delete process.env.DODO_PAYMENTS_WEBHOOK_KEY;
    const body = subscriptionEvent();
    const r = await send(body, sign(body));
    assert.equal(r.status, 500);
    assert.equal(adminState().rpcCalls.length, 0);
  });

  test("a forged signature changes nothing", async () => {
    const body = subscriptionEvent();
    const headers = sign(body, { secret: "whsec_" + Buffer.from("forged-forged-forged-forged-forged!").toString("base64") });
    const r = await send(body, headers);
    assert.equal(r.status, 401);
    assert.equal(adminState().rpcCalls.length, 0);
  });

  test("unsigned requests change nothing", async () => {
    const r = await send(subscriptionEvent(), {});
    assert.equal(r.status, 401);
    assert.equal(adminState().rpcCalls.length, 0);
  });

  test("a signed event reaches apply_subscription_event with the right arguments", async () => {
    const body = subscriptionEvent({ productId: "prod_pro", subscriptionId: "sub_9", customerId: "cus_9" });
    const r = await send(body, sign(body, { id: "msg_abc" }));
    assert.equal(r.status, 200);
    const [call] = adminState().rpcCalls;
    assert.equal(call.fn, "apply_subscription_event");
    assert.equal(call.args.p_webhook_id, "msg_abc");
    assert.equal(call.args.p_plan, "pro");
    assert.equal(call.args.p_grant_scans, 100);
    assert.equal(call.args.p_subscription_id, "sub_9");
    assert.equal(call.args.p_customer_id, "cus_9");
  });

  test("a database failure answers 500 so Dodo retries", async () => {
    adminState().rpcResult = new Error("connection refused");
    const body = subscriptionEvent();
    assert.equal((await send(body, sign(body))).status, 500);
  });

  test("an oversized body is refused before any work", async () => {
    const huge = JSON.stringify({ pad: "x".repeat(70 * 1024) });
    const r = await send(huge, sign(huge));
    assert.equal(r.status, 413);
    assert.equal(adminState().rpcCalls.length, 0);
  });

  test("an unknown product is not applied", async () => {
    const body = subscriptionEvent({ productId: "prod_unknown" });
    const r = await send(body, sign(body));
    assert.equal(r.status, 200);
    assert.equal(adminState().rpcCalls.length, 0);
  });
});
