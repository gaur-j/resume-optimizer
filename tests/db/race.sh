#!/usr/bin/env bash
# Many requests crediting the SAME payment at once (the browser's
# verify-payment call, Razorpay's webhook, retries, a replayed signature).
# Exactly one may grant credits.
set -euo pipefail

PSQL=(psql -X -w -At -v ON_ERROR_STOP=1)
USER_ID='33333333-3333-3333-3333-333333333333'
N=25

"${PSQL[@]}" -q <<SQL
INSERT INTO auth.users VALUES ('$USER_ID', 'race@example.com') ON CONFLICT DO NOTHING;
DELETE FROM payments WHERE razorpay_order_id = 'order_RACE';
INSERT INTO payments (user_id, razorpay_order_id, amount_inr, scan_credits_granted, status)
VALUES ('$USER_ID', 'order_RACE', 249, 5, 'pending');
SQL

before=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
out=$(mktemp -d)

for i in $(seq "$N"); do
  "${PSQL[@]}" -c "SET ROLE service_role; SELECT outcome FROM grant_credits_for_order('order_RACE', 'pay_RACE', 'sig_RACE');" \
    > "$out/$i.txt" 2>&1 &
done
wait

granted=$(cat "$out"/*.txt | grep -c '^granted$' || true)
processed=$(cat "$out"/*.txt | grep -c '^already_processed$' || true)
after=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
rm -rf "$out"

echo "race: $N concurrent grants -> granted=$granted already_processed=$processed credits $before -> $after"

[ "$granted" -eq 1 ]            || { echo "FAIL  expected exactly 1 grant, got $granted"; exit 1; }
[ "$processed" -eq $((N - 1)) ] || { echo "FAIL  expected $((N - 1)) no-ops, got $processed"; exit 1; }
[ "$after" -eq $((before + 5)) ] || { echo "FAIL  credits must rise by exactly 5"; exit 1; }
echo "PASS  concurrent payment crediting is exactly-once"

# ── subscriptions: webhook retries and overlapping events ───────────────────
# Dodo retries deliveries, and one billing period can be described by more
# than one event. Scans for a period must be granted exactly once.
"${PSQL[@]}" -q <<SQL
INSERT INTO billing_customers (user_id, dodo_customer_id) VALUES ('$USER_ID', 'cus_RACE')
ON CONFLICT DO NOTHING;
SQL

sub_call() { # $1=webhook id  $2=output file
  "${PSQL[@]}" -c "SET ROLE service_role; SELECT outcome || '|' || granted FROM apply_subscription_event('$1', 'subscription.active', now(), 'sub_RACE', 'cus_RACE', 'base', 'active', 'period-1', now() + interval '30 days', false, 30, NULL);" \
    > "$2" 2>&1 &
}

N=20
before=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
out=$(mktemp -d)
for i in $(seq "$N"); do sub_call "wh_SAME" "$out/$i.txt"; done   # same webhook id, N times
wait
applied=$(cat "$out"/*.txt | grep -c '^applied|30$' || true)
dups=$(cat "$out"/*.txt | grep -c '^duplicate|0$' || true)
after=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
rm -rf "$out"
echo "race: $N concurrent identical webhooks -> applied=$applied duplicate=$dups credits $before -> $after"
[ "$applied" -eq 1 ] && [ "$dups" -eq $((N - 1)) ] || { echo "FAIL  expected 1 applied + $((N - 1)) duplicates"; exit 1; }
[ "$after" -eq $((before + 30)) ] || { echo "FAIL  credits must rise by exactly 30"; exit 1; }

before=$after
out=$(mktemp -d)
for i in $(seq "$N"); do sub_call "wh_DIFF_$i" "$out/$i.txt"; done  # N different webhooks, SAME period
wait
granted_rows=$(cat "$out"/*.txt | grep -c '^applied|30$' || true)
after=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
rm -rf "$out"
echo "race: $N concurrent events for one period -> rows that granted=$granted_rows credits $before -> $after"
[ "$granted_rows" -eq 0 ] || { echo "FAIL  period already granted above; nothing may grant again"; exit 1; }
[ "$after" -eq "$before" ] || { echo "FAIL  credits must not change"; exit 1; }

# a brand-new period, hit by N different events at once: exactly one grant
before=$after
out=$(mktemp -d)
for i in $(seq "$N"); do
  "${PSQL[@]}" -c "SET ROLE service_role; SELECT outcome || '|' || granted FROM apply_subscription_event('wh_P2_$i', 'subscription.renewed', now(), 'sub_RACE', 'cus_RACE', 'base', 'active', 'period-2', now() + interval '60 days', false, 30, NULL);" \
    > "$out/$i.txt" 2>&1 &
done
wait
granted_rows=$(cat "$out"/*.txt | grep -c '^applied|30$' || true)
after=$("${PSQL[@]}" -c "SELECT scan_credits FROM users WHERE id = '$USER_ID'")
rm -rf "$out"
echo "race: $N concurrent events for a NEW period -> rows that granted=$granted_rows credits $before -> $after"
[ "$granted_rows" -eq 1 ] || { echo "FAIL  expected exactly 1 grant, got $granted_rows"; exit 1; }
[ "$after" -eq $((before + 30)) ] || { echo "FAIL  credits must rise by exactly 30"; exit 1; }
echo "PASS  concurrent subscription events are exactly-once per billing period"
