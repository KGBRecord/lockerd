// Who left the friend list since last time, as far as this browser has seen it.
export type Known = { uid: string; name: string };
export type Lost = Known & { at: string };

// ponytail: an empty list is indistinguishable from a failed read, so it changes nothing;
// losing your very last friend goes unrecorded.
export function diffFriends(before: Known[], lost: Lost[], now: Known[], today: string) {
  if (!now.length) return { known: before, lost };
  const here = new Set(now.map((p) => p.uid));
  // A profile that failed to load has no name: keep the one we had.
  const known = now.map((p) => (p.name ? p : (before.find((b) => b.uid === p.uid) ?? p)));
  const gone = before.filter((p) => !here.has(p.uid)).map((p) => ({ ...p, at: today }));
  return { known, lost: [...gone, ...lost.filter((p) => !here.has(p.uid) && !gone.some((g) => g.uid === p.uid))].slice(0, 100) };
}
