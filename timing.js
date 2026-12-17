// How long things are on screen. The watch page and the exported video both use this file, so they can't disagree.
export const RULES = {
  min: 4,          // seconds. nothing appears for less than this
  max: 12,         // seconds. nothing stays longer than this (unless you set a length by hand)
  gap: 0.6,        // seconds of clear screen between two cards
  settle: 1.5,     // seconds to notice a card and find your place on it
  wordsPerSec: 3,  // reading speed while also listening
  maxDelay: 6,     // a card the engine picked may wait this long for room. later than that, it's stale and is dropped
  holdAfter: 3,    // a card that came up on a reference ("there was coverage...") stays at least this long after the claim itself is said
  lead: 1.5,       // seconds a card arrives BEFORE the word that needs it, so it's readable when the word is said
};
// The moment a card is needed: when the word it's about is actually spoken, within the sentence it belongs to.
export function neededAt(c, words, key = c.cue || c.term) {
  if (!words?.length || c.by === "hand") return c.t;
  const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const keys = String(key || "").split(/\s+/).map(norm).filter(Boolean);
  const hit = words.find((w) => w.s >= c.t - 0.05 && w.s < c.t + 25 && keys.some((k) => norm(w.w) === k || (k.length > 3 && norm(w.w).startsWith(k.replace(/s$/, "")))));
  return hit ? hit.s : c.t;
}
const rank = (c) => (c.by === "hand" ? 0 : c.layout === "source" ? 1 : 2);
export function lengthOf(c) {
  if (Number.isFinite(c.dur) && c.dur > 0) return Math.max(1, c.dur);
  const words = `${c.term || ""} ${c.show?.text || ""}`.trim().split(/\s+/).length;
  return Math.min(RULES.max, Math.max(RULES.min, RULES.settle + words / RULES.wordsPerSec));
}
// cards in, cards with { start, end } out. Cards you placed get their spot first, then sources, then the engine's picks.
// { words } lets cards key off the spoken word. { live: true } is for live audio: nobody knows what's about to be said,
// so there is no lead time and nothing from later in the recording.
export function schedule(cards, { words = null, live = false } = {}) {
  if (live) cards = cards.filter((c) => c.show?.when !== "later");
  cards = cards.map((c) => {
    if (c.by === "hand") return { ...c, ref: c };
    const need = neededAt(c, words);
    const claim = c.cue && c.about ? neededAt(c, words, c.about) : need;
    return { ...c, ref: c, need, claim, t: Math.max(0, need - (live ? 0 : RULES.lead)) };
  });
  const placed = [];
  for (const c of [...cards].sort((a, b) => rank(a) - rank(b) || a.t - b.t)) {
    const want = lengthOf(c), least = Math.min(want, RULES.min);
    let start = c.t;
    for (const p of [...placed].sort((a, b) => a.start - b.start)) {
      if (start < p.end + RULES.gap && start + least + RULES.gap > p.start) start = p.end + RULES.gap;
    }
    if (start - c.t > RULES.maxDelay && c.by !== "hand") continue;
    const next = placed.filter((p) => p.start > start).sort((a, b) => a.start - b.start)[0];
    const end = Math.min(Math.max(start + want, (c.claim ?? 0) + RULES.holdAfter), next ? next.start - RULES.gap : Infinity);
    if (end - start < least - 0.01 && c.by !== "hand") continue;
    placed.push({ ...c, start, end: Math.max(end, start + 1) });
  }
  return placed.sort((a, b) => a.start - b.start);
}
// research results become cards. Dismissed ones never appear; unapproved ones appear only where asked for.
export function sourceCards(research, { includeUnapproved }) {
  return (research || []).flatMap((r) => {
    if (r.status === "dismissed" || (r.status !== "approved" && !includeUnapproved)) return [];
    const s = (r.sources || []).find((x) => x.check === "verified");
    if (!s) return [];
    return [{ t: r.t, cue: r.cue || r.term, about: r.term, layout: "source", term: r.headline || r.term, show: { text: s.quote }, link: s.url, outlet: s.outlet, date: s.date || null, rid: r.id, approved: r.status === "approved" }];
  });
}
