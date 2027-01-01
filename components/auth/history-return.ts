export function historyReturn() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/dashboard\/history(?:\/[0-9a-f-]{36})?$/i.test(next)
    ? next
    : null;
}
