import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDodoClient, planForProductId } from "@/lib/billing/dodo";
import { handleDodoWebhook, type ApplyOutcome } from "@/lib/billing/webhook";
import { PayloadTooLargeError, readLimitedText } from "@/lib/request-body";
import { reportError } from "@/lib/monitoring";

// Subscription events are small; anything bigger is not from Dodo.
const MAX_WEBHOOK_BYTES = 64 * 1024;

export async function POST(request: NextRequest) {
  let rawBody: string;
  try {
    rawBody = await readLimitedText(request, MAX_WEBHOOK_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  // Fail CLOSED: without the signing key nothing can be verified.
  const webhookKey = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!webhookKey) {
    await reportError(
      "dodo-webhook",
      new Error("DODO_PAYMENTS_WEBHOOK_KEY is not set")
    );
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 }
    );
  }

  let dodo;
  try {
    dodo = createDodoClient();
  } catch (error) {
    await reportError("dodo-webhook", error);
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 }
    );
  }

  const headers = {
    "webhook-id": request.headers.get("webhook-id") ?? "",
    "webhook-signature": request.headers.get("webhook-signature") ?? "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
  };

  const result = await handleDodoWebhook(rawBody, headers, {
    verify: (body, h) =>
      dodo.webhooks.unwrap(body, { headers: h, key: webhookKey }),
    apply: async (args) => {
      const { data, error } = await createAdminClient().rpc(
        "apply_subscription_event",
        args
      );
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row.outcome !== "string") {
        throw new Error("Unexpected apply_subscription_event result");
      }
      return {
        outcome: row.outcome as ApplyOutcome,
        granted: Number(row.granted ?? 0),
      };
    },
    planForProductId,
    report: reportError,
  });

  return NextResponse.json(result.body, { status: result.status });
}
