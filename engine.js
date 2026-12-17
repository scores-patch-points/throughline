// The engine. Timed words in, scenes out. No language model: sentences are parsed by Panini's
// dependency parser (vendor/panini-reader.js) and everything below is counting and rules.
// It is extractive: every word it puts on screen is a word somebody said.
import * as Panini from "./vendor/panini-reader.js";

export const LAYOUTS = {
  chain: "Chain",
  nest: "Nested",
  number: "Big number",
  split: "Side by side",
  claim: "Who → what",
  action: "Call to action",
};

async function gunzipJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`could not load ${url} (${res.status})`);
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) // some hosts decompress for us, some don't
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return JSON.parse(new TextDecoder().decode(buf));
}

let ready = null;
export function loadReader() {
  ready ??= (async () => {
    const base = new URL("./vendor/", import.meta.url);
    const [model, lex] = await Promise.all([
      gunzipJson(new URL("ud-parser-eng-ewt.json.gz", base)),
      gunzipJson(new URL("unimorph-eng-pos.json.gz", base)),
    ]);
    Panini.load(model, new Map(Object.entries(lex.forms)));
  })();
  return ready;
}

export function sentencesOf(words) {
  const out = [];
  let cur = [], k = 0;
  const flush = () => {
    if (!cur.length) return;
    out.push({ i: out.length, p: cur[0].p, s: cur[0].s, e: cur[cur.length - 1].e, text: cur.map((w) => w.w).join(" "), ws: cur, k0: k });
    k += cur.length;
    cur = [];
  };
  for (const w of words) {
    if (cur.length && w.p !== cur[0].p) flush();
    cur.push(w);
    if ((/[.?!]["”']?$/.test(w.w) && !/^([A-Z]\.)+$/.test(w.w)) || cur.length >= 60) flush();
  }
  flush();
  return out;
}

const NOMINAL = new Set(["NOUN", "PROPN"]);
const lemmaOf = (r) => (r.lemma || r.form).toLowerCase();

function subtree(rows, id) {
  const ids = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of rows) if (ids.has(r.head) && !ids.has(r.id)) { ids.add(r.id); grew = true; }
  }
  return rows.filter((r) => ids.has(r.id));
}

function join(rows) {
  return rows.map((r) => r.form).join(" ")
    .replace(/\s+([,.;:!?%)])/g, "$1").replace(/\s+(n't|'s|'re|'m|'ll|'ve|'d|’s|’re|’m|’ll|’ve|’d|n’t)\b/gi, "$1")
    .replace(/\$\s+/g, "$").replace(/\s+-\s+/g, "-");
}

function tidy(text) {
  let t = text.trim().replace(/^[,;:.\s]+/, "").replace(/[,;:\s]+$/, "");
  for (let prev; prev !== t; ) {
    prev = t;
    t = t.replace(/^(and|but|so|or|well|yeah|yes|no|like|okay|oh|because|you know|I mean)\b[,\s]*/i, "");
  }
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

const NUMWORD = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|[\d,.]+%?|\$[\d,.]+)$/i;
const VAL = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MULT = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
function valueOf(tokens) {
  let total = 0, cur = 0;
  for (let t of tokens) {
    t = t.toLowerCase();
    const n = Number(t.replace(/[$,%]/g, ""));
    if (t && !Number.isNaN(n)) cur += n;
    else if (t in VAL) cur += VAL[t];
    else if (t === "hundred") cur = (cur || 1) * 100;
    else if (t in MULT) { total += (cur || 1) * MULT[t]; cur = 0; }
  }
  return total + cur;
}

export function findNumber(text) {
  const toks = text.replace(/(\d),\s+(?=\d)/g, "$1 or ").replace(/[,.;:!?"“”]+(\s|$)/g, "$1").split(/[\s-]+/);
  const runs = [];
  for (let i = 0; i < toks.length; ) {
    if (!NUMWORD.test(toks[i])) { i++; continue; }
    let j = i;
    while (j < toks.length && NUMWORD.test(toks[j])) j++;
    runs.push({ i, j, v: valueOf(toks.slice(i, j)), next: toks[j], tokens: toks.slice(i, j) });
    i = j;
  }
  const fmt = (v) => v.toLocaleString("en-US");
  for (let k = 0; k + 1 < runs.length; k++) {
    const a = runs[k], b = runs[k + 1];
    if (toks.slice(a.j, b.i).join(" ").toLowerCase() === "out of") return `${fmt(a.v)} of ${fmt(b.v)}`;
  }
  for (const r of runs) {
    const money = /^dollars?$/i.test(r.next || "") || r.tokens[0].startsWith("$");
    const pct = /^percent$/i.test(r.next || "") || /%$/.test(r.tokens.at(-1));
    const year = r.tokens.length > 1 && /^(nineteen|twenty)$/i.test(r.tokens[0]) && !r.tokens.some((t) => t.toLowerCase() in MULT);
    const garbled = r.tokens.filter((t) => /^hundred$/i.test(t)).length > 1 && !r.tokens.some((t) => /^(thousand|million|billion)$/i.test(t));
    if (garbled || year || (r.v >= 1900 && r.v <= 2100 && !money)) continue;
    if (money) return `$${fmt(r.v)}`;
    if (pct) return `${fmt(r.v)}%`;
    if (r.v >= 100) return fmt(r.v);
  }
  return null;
}

function read(sentence) {
  let parsed;
  try { parsed = Panini.read(sentence.text); } catch { parsed = { out: [], clauses: [] }; }
  const rows = Array.isArray(parsed.out) ? parsed.out : parsed.out?.rows || [];
  return { ...sentence, rows, clauses: parsed.clauses || [] };
}

// ---- distillation: a sentence down to who / does / what, using only its own words, in its own order.
const WEAK = /^(i|you|it|that|this|which|what|who|there|one|anything|something|everything|thing|things|lot|kind|way|point|me|us|them|him|her|he|she)$/i;
const KEEP_NP = new Set(["det", "amod", "compound", "nmod:poss", "nummod", "case", "flat", "fixed", "det:predet"]);
const kidsOf = (rows, id) => rows.filter((r) => r.head === id);
function nounPhrase(rows, head) {
  const ids = new Set([head.id]);
  const walk = (h, depth) => {
    for (const k of kidsOf(rows, h.id)) {
      const quant = k.deprel === "nmod" && (h.upos === "DET" || h.upos === "NUM");
      if ((KEEP_NP.has(k.deprel) || quant || (k.deprel === "nmod" && depth === 0 && kidsOf(rows, k.id).length <= 3)) && k.upos !== "PUNCT") { ids.add(k.id); walk(k, depth + 1); }
    }
  };
  walk(head, 0);
  return rows.filter((r) => ids.has(r.id));
}
function claimAt(rows, v) {
  const kids = kidsOf(rows, v.id);
  const subj = kids.find((k) => /^nsubj/.test(k.deprel));
  if (!subj || !(v.upos === "VERB" || v.upos === "AUX" || kids.some((k) => k.deprel === "cop")) || v.lemma === "be") return null;
  // conditions and purposes aren't assertions: "so that they're not shutting it off" must not appear as a fact
  if (kids.some((k) => k.deprel === "mark" && /^(if|so|unless|whether)$/i.test(k.form))) return null;
  const who = nounPhrase(rows, subj);
  const verb = rows.filter((r) => r.id === v.id || (r.head === v.id && (/^(aux|aux:pass|cop|compound:prt)$/.test(r.deprel) || (/^(off|out)$/i.test(r.form) && /^(turn|shut|cut)$/.test(v.lemma)) || (/^(not|n't|n’t|never)$/i.test(r.form) && rows.some((q) => q.id === r.id - 1 && (q.upos === "AUX" || /['’]/.test(q.form)) || (q.id === r.id + 1 && q.id === v.id))))));
  const obj = kids.find((k) => k.deprel === "obj") || kids.find((k) => /^obl(:agent)?$/.test(k.deprel) && kidsOf(rows, k.id).some((x) => x.deprel === "case" && /^(by|for|from|to|on)$/i.test(x.form)));
  const what = obj ? nounPhrase(rows, obj) : [];
  const x = kids.find((k) => /^(xcomp|ccomp)$/.test(k.deprel));
  let inner = [];
  if (x) {
    inner = subtree(rows, x.id).filter((r) => r.upos !== "PUNCT");
    while (inner.length && /^(to|that)$/i.test(inner[0].form)) inner.shift();
    const contiguous = inner.every((r, i) => !i || rows.slice(inner[i - 1].id, r.id - 1).every((m) => m.upos === "PUNCT"));
    if (!contiguous || inner.length < 3 || inner.length > 12) inner = [];
  }
  if ((x || v.lemma === "let") && !inner.length) return null; // half a claim says something its speaker didn't
  const clean = (rs) => join(rs).replace(/^[,\s]+|[,.\s]+$/g, "");
  return { subj, obj, who: clean(who), does: clean(verb), what: clean(what), inner: clean(inner), n: who.length + verb.length + what.length };
}
function distill(s, weight) {
  let best = { who: "", does: "", what: "", inner: "", score: -99 };
  for (const v of s.rows) {
    const c = claimAt(s.rows, v);
    if (!c || !c.who || !c.does || c.n > 14) continue;
    if (!c.what && !c.inner && (c.subj.upos === "PRON" || v.upos !== "VERB")) continue;
    if (WEAK.test(c.who)) continue;
    if (c.obj && (WEAK.test(c.what) || WEAK.test(c.obj.form))) continue;
    if (/^(think|know|guess|mean|say|feel|believe|gonna|go|get)$/i.test(v.lemma) && !c.what) continue;
    let score = 0;
    if (NOMINAL.has(c.subj.upos)) score += 3;
    if (c.obj && NOMINAL.has(c.obj.upos)) score += 3;
    if (c.inner) score += 2;
    if (!c.what && !c.inner) score -= 2;
    for (const r of s.rows) if (weight.has(lemmaOf(r)) && `${c.who} ${c.what}`.includes(r.form)) score += 1.5;
    if (c.subj.upos === "PRON" && !(c.obj && NOMINAL.has(c.obj.upos))) continue;
    if (score > best.score) best = { who: c.who, does: c.does, what: c.what, inner: c.inner, score };
  }
  return best.score < 2 ? { who: "", does: "", what: "", inner: "", score: 0 } : best;
}
function askOf(text) {
  const rules = [[/petition/i, "Sign the petition"], [/town hall/i, "Come to the town hall"], [/share (their|your) (story|experience)/i, "Share your story"], [/contact|find me/i, "Get in touch"], [/donate/i, "Donate"], [/sign up/i, "Sign up"], [/get involved|join/i, "Get involved"], [/\.(com|org|net)\b|website|dot com/i, "Go to the website"]];
  return rules.find(([re]) => re.test(text))?.[1] || "";
}

/** Every sentence of a conversation, parsed in the browser: { i, p, s, e, text, ws (the spoken words), rows (the parse) }. */
export async function readAll(words, onProgress = () => {}) {
  await loadReader();
  const sents = sentencesOf(words), out = [];
  for (let i = 0; i < sents.length; i++) { out.push(read(sents[i])); if (i % 12 === 0) { onProgress(i / sents.length); await new Promise((r) => setTimeout(r)); } }
  onProgress(1);
  return out;
}

export async function analyze(words, { onProgress = () => {}, density = 1 } = {}) {
  await loadReader();
  const sents = sentencesOf(words);
  const read_ = [];
  for (let i = 0; i < sents.length; i++) {
    read_.push(read(sents[i]));
    if (i % 12 === 0) { onProgress(i / sents.length); await new Promise((r) => setTimeout(r)); }
  }

  // What is the conversation about? A word counts only as the who or the what of a complete claim.
  const claims = new Map();
  let complete = 0, clauseCount = 0;
  for (const s of read_) {
    clauseCount += s.clauses.length;
    for (const c of s.clauses) {
      if (!c.subject || !c.object) continue;
      complete++;
      const here = new Set();
      for (const r of s.rows)
        if (NOMINAL.has(r.upos) && (` ${c.subject.text} ${c.object.text} `).includes(` ${r.form} `)) here.add(lemmaOf(r));
      for (const t of here) claims.set(t, (claims.get(t) || 0) + 1);
    }
  }
  const floor = complete > 60 ? 3 : 2;
  const topics = [...claims].filter(([, n]) => n >= floor).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const weight = new Map(topics);

  const cand = [];
  for (const s of read_) {
    const n = s.text.split(/\s+/).length;
    if (n < 6 || /\?["”']?$/.test(s.text)) continue;
    const nouns = new Set(s.rows.filter((r) => NOMINAL.has(r.upos)).map(lemmaOf));
    let topicScore = 0;
    for (const t of nouns) if (weight.has(t)) topicScore += 1 + Math.log2(weight.get(t));
    const agent = s.rows.some((r, k) => r.deprel === "obl:agent" || (r.form.toLowerCase() === "by" && s.rows.slice(0, k).some((x) => /Part/.test(x.feats || "") && x.upos === "VERB")));
    const cause = s.clauses.some((c) => /^(because|so)$/i.test(c.marker || "")) || /\bbecause\b/i.test(s.text);
    const number = findNumber(s.text);
    const said = s.clauses.find((c) => /^(say|tell|claim|argue)$/.test(c.predicate?.lemma || "") && c.subject && !/^(i|you|we)$/i.test(c.subject.text) && s.clauses.some((k) => k.parent === c.id));
    const depth = Math.max(0, ...s.clauses.map((c) => c.depth || 0));
    const full = s.clauses.filter((c) => c.subject && c.object).length;
    let score = topicScore + (agent ? 5 : 0) + (cause ? 2 : 0) + (number ? 6 : 0) + (said ? 2.5 : 0) + Math.min(full, 3);
    if (n > 55) score -= 3;
    const best = distill(s, weight);
    if (!best.who && !number) continue;
    score += best.score;
    cand.push({ s, score, agent, cause, number, said, depth, nouns, best });
  }

  // Keep the strongest sentences, spaced out so each one has time to be read.
  const dur = words.length ? words[words.length - 1].e : 0;
  const want = Math.max(3, Math.round((dur / 38) * density));
  const gap = Math.max(7, 16 / density);
  const picked = [];
  for (const c of [...cand].sort((a, b) => b.score - a.score)) {
    if (picked.length >= want) break;
    if (c.score < 2 || picked.some((p) => Math.abs(p.s.s - c.s.s) < gap)) continue;
    picked.push(c);
  }
  picked.sort((a, b) => a.s.s - b.s.s);

  const scenes = picked.map((c) => {
    const { s } = c;
    const d = c.best;
    let layout = "claim", why = "it's a complete claim about something the conversation keeps returning to";
    if (c.number) { layout = "number"; why = "there's a figure in it"; }
    else if (c.said) { layout = "split"; why = "it reports what someone else says"; }
    else if (c.agent) { layout = "chain"; why = "it names who does this to whom"; }
    else if (d.inner) { layout = "nest"; why = "one claim sits inside another"; }
    else if (c.cause) { layout = "chain"; why = "it says why something happened"; }
    return { id: `s${s.i}-${Math.round(s.s * 10)}`, t: s.s, speaker: s.p, layout, auto: layout, why, on: true,
      who: d.who, does: d.does, what: d.what, inner: d.inner, number: c.number || "", other: null,
      source: s.text, nouns: [...c.nouns] };
  });

  const seen = new Set();
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    if (sc.layout === "number" && !sc.who) {
      const rows = picked[i].s.rows, n = rows.find((r) => r.upos === "NUM" && NOMINAL.has(rows[r.head - 1]?.upos));
      if (n) sc.what = rows[n.head - 1].form;
      continue;
    }
    const key = `${sc.does}|${sc.what.replace(/^the\s+/i, "")}`.toLowerCase();
    if (seen.has(key)) sc.on = false, sc.why += " (off: same claim as an earlier one)";
    seen.add(key);
  }

  // A side-by-side needs a second claim: the closest nearby one about the same things.
  for (const sc of scenes) {
    let best = null, bestScore = 0;
    for (const c of cand) {
      const d = Math.abs(c.s.s - sc.t);
      if (!c.best.who || d < 2 || d > 75 || c.said) continue;
      const shared = sc.nouns.filter((x) => c.nouns.has(x)).length;
      const sc2 = shared * 2 + c.score / 6 - d / 60;
      if (sc2 > bestScore) { bestScore = sc2; best = c; }
    }
    if (best) sc.other = { who: best.best.who, does: best.best.does, what: best.best.what, speaker: best.s.p, t: best.s.s };
    else if (sc.layout === "split") { sc.layout = sc.auto = "claim"; sc.why = "it's a complete claim about something the conversation keeps returning to"; }
    delete sc.nouns;
  }

  // Calls to action, from the last stretch of the conversation.
  const asks = read_.filter((s) => s.s > dur * 0.72 && /\b(petition|town hall|sign up|donate|website|dot com|\.com|\.org|contact|find me|get involved|share (their|your)|come out|join)\b/i.test(s.text)).slice(0, 4);
  if (asks.length) {
    scenes.push({ id: "action", t: asks[asks.length - 1].s, speaker: asks[0].p, layout: "action", auto: "action", why: "this is where they ask people to do something",
      on: true, text: "What you can do", who: "", does: "", what: "", inner: "", number: "", other: null,
      items: [...new Set(asks.map((s) => askOf(s.text)).filter(Boolean))],
      link: (asks.map((s) => s.text.match(/\b[\w-]+\.(com|org|net)\b/i)?.[0]).find(Boolean)) || "" });
    scenes.sort((a, b) => a.t - b.t);
  }

  onProgress(1);
  return { scenes, topics, stats: { sentences: sents.length, clauses: clauseCount, completeClaims: complete } };
}
