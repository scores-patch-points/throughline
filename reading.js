// The reading, in the browser: from timed words to the lines for the three zones (what's happening, what it means, background).
//   Left to right: every choice at sentence i is made from sentences 0..i only, so the same code can run on live speech.
//   Every line is copied from the conversation: a sentence snipped to a whole clause, or a clause cut with … . Nothing is written.
//   A line that would need "they" or "them" explained is not shown; the quote has to stand alone.
// Ported from the Node tools names.mjs and snip.mjs, and from the hand selection made for the first interview (see README).
const FUNCTION = new Set(["DET", "ADP", "CCONJ", "SCONJ", "AUX", "PART", "PRON"]);
const OPENERS = /^(and|so|but|yeah|well|okay|like|right|oh|um|uh)$/i;
const NOMINAL = new Set(["NOUN", "PROPN"]);
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const strip = (s) => String(s).replace(/[^\p{L}\p{N}']/gu, "").toLowerCase();
const isCapWord = (w) => /^[A-Z]/.test(w) || /^[A-Z]{2,}/.test(w);
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** per spoken word: its part of speech, relation, and which word it hangs on, found by walking the parse rows alongside the words */
export function infoOf(s) {
  const rows = s.rows, ws = s.ws, rowWord = new Array(rows.length).fill(-1), spans = []; let r = 0;
  for (let j = 0; j < ws.length; j++) {
    const target = norm(ws[j].w); let acc = "", first = r;
    while (r < rows.length && acc.length < target.length) { acc += norm(rows[r].form); rowWord[r] = j; r++; }
    spans.push(first);
    while (r < rows.length && norm(rows[r].form) === "") r++;
  }
  const byId = new Map(rows.map((x, n) => [x.id, n]));
  return ws.map((w, j) => { const row = rows[spans[j]] ?? {}, h = byId.get(row.head); return { w: w.w, s: w.s, upos: row.upos, deprel: row.deprel || "", lemma: String(row.lemma ?? w.w).toLowerCase(), head: h == null ? -1 : rowWord[h] ?? -1, feats: row.feats }; });
}

/** the full name of a short word, learned from the talk so far: what the speakers say most as the full form, when they go from it to the short word within a few sentences */
export function makeNames() {
  const counts = {}, seen = {}, bare = {}, WINDOW = 10;
  return {
    hear(si, info) {
      for (let j = 0; j < info.length; j++) {
        const x = info[j]; if (!NOMINAL.has(x.upos)) continue;
        const left = []; let k = j - 1;
        while (k >= 0 && ((info[k].head === j && /^(compound|flat)/.test(info[k].deprel) && (NOMINAL.has(info[k].upos))) || (isCapWord(info[k].w) && isCapWord(x.w) && info[k].upos !== "PRON"))) { left.unshift(info[k].w); k--; }
        let full = [...left, x.w].join(" ");
        if (info[j + 1]?.w.toLowerCase() === "of" && info[j + 2] && isCapWord(info[j + 2].w) && !left.length) { const run = []; let m = j + 2; while (info[m] && isCapWord(info[m].w)) run.push(info[m++].w); full = `${x.w} of ${run.join(" ")}`; }
        full = full.replace(/[^\p{L}\p{N}'. -]/gu, "").trim(); const head = x.lemma;
        (counts[head] ??= {})[full] = (counts[head][full] ?? 0) + 1;
        if (full.toLowerCase() === head || full === x.w.replace(/[^\p{L}\p{N}'.-]/gu, "")) (bare[head] ??= []).push(si); else ((seen[head] ??= {})[full] ??= []).push(si);
      }
    },
    /** the name for a short word, or null; a proper name beats a description, and two different names about equally said is left to a person */
    name(head) {
      head = head.toLowerCase(); const forms = Object.entries(counts[head] ?? {}).filter(([f]) => f.split(" ").length > 1 && (seen[head]?.[f] ?? []).some((a) => (bare[head] ?? []).some((b) => Math.abs(a - b) <= WINDOW)));
      const isName = (f) => f.split(" ").some((w) => /^[A-Z]/.test(w));
      forms.sort((a, b) => isName(b[0]) - isName(a[0]) || b[1] - a[1] || b[0].length - a[0].length);
      if (!forms.length) return null; const [best, n] = forms[0], rival = forms.find(([f], i) => i && !f.toLowerCase().includes(best.toLowerCase()) && !best.toLowerCase().includes(f.toLowerCase()));
      return rival && isName(rival[0]) === isName(best) && rival[1] >= n * 0.6 ? null : best;
    },
  };
}

function whole(info) { // one clause, with a subject and a predicate, not ending on a function word
  if (info.length < 3) return false; const last = info.at(-1);
  if (FUNCTION.has(last.upos) && !/^(it|them|him|her|us|me|that|this|these|those|you|they)$/i.test(strip(last.w))) return false;
  return info.some((x) => /^(nsubj|csubj|expl)/.test(x.deprel));
}

/** a sentence snipped to what makes a whole statement, using only the words spoken, in order. → { text, cut, ok, keep } */
export function snip(s, info) {
  const ws = s.ws, drop = new Set(), restart = new Set();
  // caption speaker tags ("[Kai Harris:]") and interruption dashes are not speech
  let crosstalk = false;
  for (let j = 0; j < ws.length; j++) if (/^\[/.test(ws[j].w)) { let k = j; while (k < ws.length && !/\]$/.test(ws[k].w) && k - j < 5) k++; for (let m = j; m <= k && m < ws.length; m++) drop.add(m); crosstalk = true; j = k; }
  ws.forEach((w, j) => { if (/^-{1,3}$|^—$/.test(w.w)) drop.add(j); });
  for (let j = 0; j < ws.length && (OPENERS.test(strip(ws[j].w)) || (drop.has(j - 1) && /^like$/i.test(strip(ws[j].w)))); j++) drop.add(j);
  if (strip(ws[0]?.w) === "you" && strip(ws[1]?.w) === "know") { drop.add(0); drop.add(1); for (let j = 2; j < ws.length && /^like$/i.test(strip(ws[j].w)); j++) drop.add(j); }
  for (let j = 0; j + 1 < ws.length; j++) if (strip(ws[j].w) === "you" && strip(ws[j + 1].w) === "know" && /,$/.test(ws[j + 1].w)) { drop.add(j); drop.add(j + 1); }
  ws.forEach((w, j) => { if (/^like,$/i.test(w.w)) drop.add(j); });
  if (ws.length > 3 && /^you know[?.]$/i.test(ws.slice(-2).map((w) => w.w).join(" "))) { drop.add(ws.length - 1); drop.add(ws.length - 2); }
  for (let j = 1; j < ws.length; j++) if (strip(ws[j].w) && strip(ws[j].w) === strip(ws[j - 1].w)) drop.add(j - 1);
  for (let j = 0; j + 1 < ws.length; j++) if (ws[j + 1].s - ws[j].s >= 1.6 && FUNCTION.has(info[j]?.upos) && !/[.,;?!]$/.test(ws[j].w)) { drop.add(j); restart.add(j); } // stopped on it, then restarted
  const tokens = [];
  for (let j = 0, prev = -1; j < ws.length; j++) {
    if (drop.has(j)) continue;
    if (tokens.length && prev !== j - 1 && !/[,;:.?!]$/.test(tokens.at(-1)) && [...restart].some((r) => r > prev && r < j)) tokens[tokens.length - 1] += ","; // a comma only where a restart was cut out
    tokens.push(ws[j].w); prev = j;
  }
  if (!tokens.length) return { text: "", cut: true, ok: false };
  tokens[tokens.length - 1] = tokens.at(-1).replace(/[,;]+$/, ""); if (!/[.?!]$/.test(tokens.at(-1))) tokens[tokens.length - 1] += ".";
  tokens[0] = tokens[0][0].toUpperCase() + tokens[0].slice(1);
  return { text: tokens.join(" "), cut: drop.size > 0, ok: !crosstalk && whole(info.filter((_, j) => !drop.has(j))) };
}

const THIRD = /^(they|them|their|theirs|he|him|his|she|her|hers|it|its|this|that|these|those|which)$/i;
const PLURAL3 = /^(they|them|their|theirs)(['’]|$)/i; // "they're" too
const CALENDAR = /^(january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|thanksgiving|christmas)$/i;
/** can this sentence be shown on its own? it asserts something, and nothing in it needs a they/them explained */
function standalone(s, info, text) {
  const n = text.split(/\s+/).length; if (n < 7 || n > 60 || /\?["”']?$/.test(text)) return false;
  if (info.some((x) => PLURAL3.test(x.w))) return false; // a they/them nobody has named
  const first = info.find((x) => strip(x.w) === strip(text.split(" ")[0])); if (/^[\p{Lu}][\p{L}]+,$/u.test(text.split(" ")[0]) && first?.upos === "PROPN") return false; // someone being addressed
  const subs = info.filter((x) => /^nsubj/.test(x.deprel)); if (!subs.length) return false;
  const named = info.some((x) => x.upos === "PROPN");
  const base = (x) => strip(x.w).split("'")[0]; // "that's" -> that
  if (subs.some((x) => x.upos === "PRON" && THIRD.test(base(x)) && !(named && /^(he|she)$/i.test(base(x))))) return false; // an it/this/that/he/she with nothing named to stand for
  return info.some((x) => x.deprel === "root" && (x.upos === "VERB" || x.upos === "AUX" || info.some((c) => c.head === info.indexOf(x) && c.deprel === "cop")));
}
function clip(text, info, max = 34) { // a long sentence is cut at a clause with …, and the cut has to keep the main verb; if it can't, the sentence is not used
  const w = text.split(" "); if (w.length <= max) return { text, cut: false };
  const root = info.findIndex((x) => x.deprel === "root"); let k = max; while (k > 12 && !/[,;]$/.test(w[k - 1])) k--;
  if (k <= 12 || root < 0 || root >= k) return null;
  return { text: w.slice(0, k).join(" ").replace(/[,;]$/, "") + "…", cut: true };
}

/** read(sentences) → statements for the three zones: { says, means, background }, each line a quote with who said it and when */
export function readConversation(sents, { gap = 6, returnAfter = 120, backgroundEvery = 18 } = {}) {
  const names = makeNames(), says = [], means = [], background = [], info = [], quotes = [];
  const count = new Map(), lastSaid = new Map(), shown = new Map(), introduced = new Set();
  let lastSay = -99, lastBg = -99;
  const line = (i, q) => ({ i, speaker: sents[i].p, at: sents[i].s, quote: q.text, ...(q.cut ? { snipped: true } : {}) });
  for (let i = 0; i < sents.length; i++) {
    const s = sents[i], inf = infoOf(s); info.push(inf); names.hear(i, inf);
    const sn = snip(s, inf), q0 = sn.text ? clip(sn.text, inf) : null, q = q0 ?? { text: "", cut: false }, stand = !!q0 && sn.ok && standalone(s, inf, sn.text);
    const ents = [...new Set(inf.filter((x) => NOMINAL.has(x.upos) && (x.upos === "PROPN" || /^[A-Z]{2,}$/.test(x.w)) && !CALENDAR.test(x.lemma) && x.lemma.length > 1).map((x) => x.lemma))];
    const nouns = inf.filter((x) => NOMINAL.has(x.upos)).map((x) => x.lemma);
    for (const n of nouns) count.set(n, (count.get(n) ?? 0) + 1);
    quotes[i] = stand ? { ...q, cut: q.cut || sn.cut } : null;
    // pattern: a name the talk left more than a couple of minutes ago comes back
    if (stand) for (const e of ents) { const back = lastSaid.get(e); if (back != null && s.s - sents[back].s >= returnAfter && quotes[back] && !means.some((m) => Math.abs(m.t - s.s) < 20)) { means.push({ t: s.s, until: +(s.s + 11).toFixed(2), rel: "Returns to", ...line(back, quotes[back]) }); break; } }
    // ground: the line where a name or term first turns up, kept until the next one
    if (stand && s.s - lastBg >= backgroundEvery) { const fresh = ents.find((e) => !introduced.has(e)); if (fresh) { background.push({ t: s.s, ...line(i, quotes[i]) }); lastBg = s.s; } }
    for (const e of ents) { introduced.add(e); if (stand) lastSaid.set(e, i); }
    // figure: a statement that stands alone and says something about what the talk has been on
    if (stand && s.s - lastSay >= gap) {
      const topical = nouns.filter((n) => (count.get(n) ?? 0) >= 2).length, num = /\d/.test(s.text), proper = ents.length;
      if (topical + (num ? 3 : 0) + proper >= 2) { says.push({ t: s.s, ...line(i, quotes[i]) }); lastSay = s.s; }
    }
  }
  for (let k = 0; k < says.length; k++) { const nxt = says[k + 1]?.t ?? Infinity, w = says[k].quote.split(/\s+/).length; says[k].until = +Math.min(nxt, says[k].t + Math.min(15, Math.max(8, w * 0.45 + 4))).toFixed(2); }
  return { about: "Read in the browser. Lines copied from the conversation, snipped to whole clauses; cuts marked.", background, says, means, names: Object.fromEntries(Object.keys({}).map(() => [])) };
}
