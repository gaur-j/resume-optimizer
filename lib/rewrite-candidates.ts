// Prioritize less specific bullets. Keep source order within each group.
export function rewriteCandidates(bullets: string[], limit: number) {
  const unique = [...new Set(bullets)];
  const ranked = unique.sort(
    (a, b) => Number(/\d/.test(a)) - Number(/\d/.test(b)),
  );
  return {
    selected: ranked.slice(0, limit),
    remaining: Math.max(0, ranked.length - limit),
  };
}
