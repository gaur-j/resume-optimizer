import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarReminder } from "@/lib/reminder";

test("reminders include the private link, UTC time, review count and alarm", () => {
  const url = "https://example.com/dashboard/history/" + crypto.randomUUID();
  const text = calendarReminder(url, new Date("2030-03-15T14:00:00Z"), 3);
  assert.ok(text.split("\r\n").every((line) => line.length <= 75));
  assert.ok(text.replace(/\r\n /g, "").includes("URL:" + url));
  assert.match(text, /SUMMARY:Review 3 resume suggestions/);
  assert.match(text, /DTSTART:20300315T140000Z/);
  assert.match(text, /DTEND:20300315T141500Z/);
  assert.match(text, /TRIGGER:-PT10M/);
  assert.match(
    calendarReminder(url, new Date(), 0),
    /Follow up on saved job match/,
  );
});
