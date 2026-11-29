import { NextResponse } from "next/server";

import { createServerSupabaseClient } from "@/lib/supabase/server";

const MAX_COMMENT_LENGTH = 1000;
const MAX_SUBMISSIONS_PER_DAY = 20;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanComment(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, MAX_COMMENT_LENGTH);
  return text.length > 0 ? text : null;
}

// POST: record the thumbs up/down. Returns the row id so the optional comment
// can be attached afterwards (PATCH) without creating a second row.
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { helpful?: unknown; comment?: unknown; overall_score?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body.helpful !== "boolean") {
    return NextResponse.json(
      { error: "helpful must be a boolean" },
      { status: 400 }
    );
  }

  const score =
    typeof body.overall_score === "number" &&
    Number.isInteger(body.overall_score) &&
    body.overall_score >= 0 &&
    body.overall_score <= 100
      ? body.overall_score
      : null;

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("feedback")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);

  if ((count ?? 0) >= MAX_SUBMISSIONS_PER_DAY) {
    return NextResponse.json(
      { error: "Too many submissions today" },
      { status: 429 }
    );
  }

  const { data, error } = await supabase
    .from("feedback")
    .insert({
      user_id: user.id,
      helpful: body.helpful,
      comment: cleanComment(body.comment),
      overall_score: score,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[feedback] insert failed", error?.code);
    return NextResponse.json(
      { error: "Could not save feedback" },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: data.id });
}

// PATCH: attach/replace the comment on the user's own feedback row.
export async function PATCH(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { id?: unknown; comment?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body.id !== "string" || !UUID_RE.test(body.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const { error } = await supabase
    .from("feedback")
    .update({ comment: cleanComment(body.comment) })
    .eq("id", body.id)
    .eq("user_id", user.id);

  if (error) {
    console.error("[feedback] update failed", error.code);
    return NextResponse.json(
      { error: "Could not save feedback" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
