function stamp(date: Date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
}

// Calendar apps need CRLF and folded content lines. All fields here are ASCII.
export function calendarReminder(url: string, start: Date, pending: number) {
  const summary =
    pending > 0
      ? "Review " + pending + " resume suggestion" + (pending === 1 ? "" : "s")
      : "Follow up on saved job match";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Get Resume AI//Job reminders//EN",
    "BEGIN:VEVENT",
    "UID:" + crypto.randomUUID() + "@getresume-ai",
    "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + stamp(start),
    "DTEND:" + stamp(new Date(start.getTime() + 15 * 60000)),
    "CLASS:PRIVATE",
    "SUMMARY:" + summary,
    "DESCRIPTION:Open your saved report (sign-in required) " + url,
    "URL:" + url,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT10M",
    "DESCRIPTION:" + summary,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map((line) => line.match(/.{1,72}/g)?.join("\r\n ") ?? "")
    .join("\r\n");
}
