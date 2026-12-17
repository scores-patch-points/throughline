const process = { env: {} };
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};

// stub.js
var init_stub = __esm({
  "stub.js"() {
  }
});

// ../../../../../../../Users/mlacy/Downloads/workspace/Panini/reader/adapters/text/feature-place.js
var PLACED = /^(aux|cop|nsubj|csubj|expl|mark|obj)(:pass)?$/;
var placeKey = (deprel, kidRels) => `${String(deprel).split(":")[0]}~${[...new Set(kidRels.filter((r) => PLACED.test(r)))].sort().join(",")}`;
function misread(table, rows) {
  if (!table?.uposAt) return [];
  const kids = /* @__PURE__ */ new Map();
  for (const r of rows) (kids.get(r.head) ?? kids.set(r.head, []).get(r.head)).push(r.deprel);
  return rows.flatMap((r, i) => {
    if (r.upos !== "NOUN") return [];
    const u = table.uposAt[placeKey(r.deprel, kids.get(r.id) ?? [])], n = u ? Object.values(u).reduce((a, b) => a + b, 0) : 0;
    return u && n >= 10 && (u.VERB ?? 0) / n >= 0.9 ? [i] : [];
  });
}
function over(c, p) {
  const T = Object.keys(c).length, n = Object.values(c).reduce((a, b) => a + b, 0), out = {};
  for (const v of /* @__PURE__ */ new Set([...Object.keys(p), ...Object.keys(c)])) out[v] = ((c[v] ?? 0) + T * (p[v] ?? 0)) / (n + T);
  return out;
}
var shares = (c) => {
  const n = Object.values(c).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(c).map(([v, x]) => [v, x / n]));
};
function weigh(table, form, upos, place) {
  const all = table.end?.[`|${upos}`];
  if (!all) return null;
  const base2 = shares(all), chars = [...String(form).toLowerCase()];
  let p = base2, held = 0;
  for (let k = 1; k <= chars.length; k++) {
    const c = table.end[`${chars.slice(-k).join("")}|${upos}`];
    if (!c) break;
    p = over(c, p);
    held = k;
  }
  const own = table.wordN?.[`${chars.join("")}|${upos}`];
  if (own) p = over(own, p);
  if (!held && !own) return null;
  const at = table.place?.[`${upos}|${place}`], q = at ? over(at, base2) : base2;
  return Object.fromEntries(Object.entries(p).map(([v, x]) => [v, base2[v] ? x * q[v] / base2[v] : 0]));
}
var heaviest = (among, w) => among.reduce((best, c) => (w[c] ?? 0) > (w[best] ?? 0) ? c : best, among[0]);
function applyPlace(table, rows) {
  if (!table) return rows;
  const kids = /* @__PURE__ */ new Map();
  for (const r of rows) (kids.get(r.head) ?? kids.set(r.head, []).get(r.head)).push(r.deprel);
  return rows.map((r) => {
    if (!/^(VERB|AUX)$/.test(r.upos)) return r;
    const k = placeKey(r.deprel, kids.get(r.id) ?? []), w = `${String(r.form).toLowerCase()}|${r.upos}`;
    let v = table.form[`${w}|${k}`];
    const unmet = table.form[`${w}|${k}`] == null && !(w in table.seen);
    if (v == null && table.end && (table.word[w] || unmet || table.wordN?.[w])) {
      const wt = weigh(table, r.form, r.upos, k);
      if (wt) v = heaviest(table.word[w] ?? Object.keys(wt), wt);
    }
    if (v == null && !table.end) {
      const f = String(r.form).toLowerCase(), own = table.word[w] ?? (unmet ? table.end3[`${f.slice(-3)}|${r.upos}`] ?? table.end2[`${f.slice(-2)}|${r.upos}`] : null), at = table.place[`${r.upos}|${k}`];
      if (own && at) v = heaviest(own, at);
    }
    if (v == null) return r;
    const have = r.feats && r.feats !== "_" ? Object.fromEntries(r.feats.split("|").map((x) => x.split("="))) : {};
    for (const n of table.verbal) delete have[n];
    v.split("|").forEach((x, i) => {
      if (x) have[table.verbal[i]] = x;
    });
    const feats = Object.keys(have).sort().map((n) => `${n}=${have[n]}`).join("|");
    return { ...r, feats: feats || "_" };
  });
}

// ../../../../../../../Users/mlacy/Downloads/workspace/Panini/reader/adapters/text/english-parser.js
var Perceptron = class _Perceptron {
  constructor(classes) {
    this.classes = classes;
    this.n = classes.length;
    this.index = new Map(classes.map((c, i) => [c, i]));
    this.w = /* @__PURE__ */ new Map();
    this.tot = /* @__PURE__ */ new Map();
    this.ts = /* @__PURE__ */ new Map();
    this.i = 0;
  }
  scores(feats) {
    const s = new Float64Array(this.n);
    for (const f of feats) {
      const w = this.w.get(f);
      if (!w) continue;
      for (let c = 0; c < this.n; c++) s[c] += w[c];
    }
    return s;
  }
  best(feats, valid2 = null) {
    const s = this.scores(feats);
    let bi = -1, bv = -Infinity;
    for (let c = 0; c < this.n; c++) {
      if (valid2 && !valid2[c]) continue;
      if (s[c] > bv || s[c] === bv && bi >= 0 && this.classes[c] < this.classes[bi]) {
        bv = s[c];
        bi = c;
      }
    }
    return bi;
  }
  // ADDITIVE, NEVER CALLED BY best() ABOVE (2026-09-26): best() already
  // computes this same score array and then throws away everything except
  // the winning index, at every one of its 6 real call sites in this file --
  // none of them expect a changed return shape, so best() itself stays
  // untouched. This exposes the margin between the top class and the
  // runner-up: a standard linear-classifier confidence measure, not an
  // invented threshold -- no cutoff is applied here, the raw margin is
  // handed to whichever future caller decides what to do with it (the
  // real prerequisite for a register/confidence-aware backoff, found
  // missing while diagnosing why "Photosynthesis converts..." mistagged
  // "converts" as NOUN with no way for a caller to have known the decision
  // was close or confident).
  bestWithMargin(feats, valid2 = null) {
    const s = this.scores(feats);
    let bi = -1, bv = -Infinity, second = -Infinity;
    for (let c = 0; c < this.n; c++) {
      if (valid2 && !valid2[c]) continue;
      if (s[c] > bv || s[c] === bv && bi >= 0 && this.classes[c] < this.classes[bi]) {
        second = bv;
        bv = s[c];
        bi = c;
      } else if (s[c] > second) second = s[c];
    }
    return { index: bi, margin: bi < 0 ? null : second === -Infinity ? Infinity : bv - second };
  }
  update(truth, guess, feats) {
    this.i++;
    if (truth === guess) return;
    for (const f of feats) {
      let w = this.w.get(f);
      if (!w) {
        w = new Float32Array(this.n);
        this.w.set(f, w);
        this.tot.set(f, new Float32Array(this.n));
        this.ts.set(f, new Float32Array(this.n));
      }
      const tot = this.tot.get(f), ts = this.ts.get(f);
      for (const [c, v] of [[truth, 1], [guess, -1]]) {
        tot[c] += (this.i - ts[c]) * w[c];
        ts[c] = this.i;
        w[c] += v;
      }
    }
  }
  tick() {
    this.i++;
  }
  average() {
    for (const [f, w] of this.w) {
      const tot = this.tot.get(f), ts = this.ts.get(f);
      let any = false;
      for (let c = 0; c < this.n; c++) {
        const t = tot[c] + (this.i - ts[c]) * w[c];
        w[c] = t / Math.max(1, this.i);
        if (w[c] !== 0) any = true;
      }
      if (!any) this.w.delete(f);
    }
    this.tot = null;
    this.ts = null;
  }
  toJSON() {
    const w = {};
    for (const [f, arr] of this.w) {
      const pairs = [];
      for (let c = 0; c < this.n; c++) if (arr[c] !== 0) pairs.push(c, Math.round(arr[c] * 1e4) / 1e4);
      if (pairs.length) w[f] = pairs;
    }
    return { classes: this.classes, w };
  }
  static fromJSON(j) {
    const p = new _Perceptron(j.classes);
    for (const [f, pairs] of Object.entries(j.w)) {
      const arr = new Float32Array(p.n);
      for (let k = 0; k < pairs.length; k += 2) arr[pairs[k]] = pairs[k + 1];
      p.w.set(f, arr);
    }
    return p;
  }
};
var CLITIC = /^(.+?)(n['’]t|['’](?:s|re|ve|ll|m|d|S|RE|VE|LL|M|D))$/;
var NEGATIVE_CLITIC = /^(.+?)(N['’]T)$/;
var KEEP_WHOLE = /^(?:https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|\d+(?:[.,:]\d+)+|[A-Za-z]\.(?:[A-Za-z]\.)+|(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Mt|vs|etc|Prof|Gen|Col|Capt|Lt|Rev|Hon|No)\.)$/;
function tokenize(text) {
  const out = [];
  const raw = String(text ?? "");
  const re = /\S+/g;
  let m;
  while (m = re.exec(raw)) {
    let chunk = m[0];
    let at = m.index;
    const pieces = [];
    if (KEEP_WHOLE.test(chunk)) {
      pieces.push(chunk);
    } else {
      const lead = [];
      while (chunk.length > 1 && /^[\p{P}\p{S}]/u.test(chunk) && !/^['’][a-z]/i.test(chunk.slice(0, 2))) {
        lead.push(chunk[0]);
        chunk = chunk.slice(1);
      }
      if (/^['’]\S/.test(chunk) && !/^['’](s|re|ve|ll|m|d|t)\b/i.test(chunk)) {
        lead.push(chunk[0]);
        chunk = chunk.slice(1);
      }
      const trail = [];
      while (chunk.length > 1 && /[\p{P}\p{S}]$/u.test(chunk) && !KEEP_WHOLE.test(chunk)) {
        trail.unshift(chunk[chunk.length - 1]);
        chunk = chunk.slice(0, -1);
      }
      pieces.push(...lead);
      const c = CLITIC.exec(chunk) || NEGATIVE_CLITIC.exec(chunk);
      if (c && c[1].length) {
        pieces.push(c[1], c[2]);
      } else if (chunk.includes("\u2014") || chunk.includes("--")) {
        for (const p of chunk.split(/(—|--)/)) if (p) pieces.push(p);
      } else pieces.push(chunk);
      pieces.push(...trail);
    }
    for (const p of pieces) {
      const i = raw.indexOf(p, at);
      out.push({ form: p, start: i, end: i + p.length });
      at = i + p.length;
    }
  }
  return out;
}
var SENTENCE = new Intl.Segmenter("en", { granularity: "sentence" });
function applyRule(form, rule) {
  const [cut, add] = [Number(rule.split(":")[0]), rule.split(":").slice(1).join(":")];
  const base2 = form.toLowerCase();
  return base2.slice(0, base2.length - cut) + add;
}
function lemmaAndFeats(lexicon, form, upos) {
  const lf = form.toLowerCase();
  const hit = lexicon.form[`${lf}|${upos}`];
  if (hit) {
    const [lemma, feats] = hit.split("	");
    return { lemma: upos === "PROPN" && lemma.toLowerCase() === lf ? form : lemma, feats, basis: "form" };
  }
  for (const k of [3, 2, 1]) {
    const r = lexicon.suffix[`${lf.slice(-k)}|${k}|${upos}`];
    if (r) {
      const [rule, feats] = r.split("	"), cut = Number(rule.split(":")[0]);
      if (cut > k || lf.length - cut + rule.split(":").slice(1).join(":").length < 3) continue;
      const lemma = applyRule(form, rule);
      return { lemma: upos === "PROPN" ? form : lemma, feats, basis: `ending -${lf.slice(-k)}` };
    }
  }
  return { lemma: upos === "PROPN" ? form : lf, feats: lexicon.upos[upos] ?? "_", basis: "word class" };
}
var CLOSED_UPOS = Object.freeze(["ADP", "AUX", "CCONJ", "DET", "PART", "PRON", "SCONJ"]);
function priorLemma(model2, form, upos) {
  const forms = model2?.morphology?.forms;
  if (!forms) return null;
  const lf = String(form).toLowerCase();
  if (model2.lexicon.form[`${lf}|${upos}`]) return null;
  return (forms[lf] ?? []).find((l) => l !== lf && model2.lexicon.form[`${l}|${upos}`]) ?? null;
}

// ../../../../../../../Users/mlacy/Downloads/workspace/Panini/reader/adapters/text/ud-parser.js
init_stub();
init_stub();
init_stub();
init_stub();
var norm = (w) => w === "ROOT" ? w : /\d/.test(w) ? w.replace(/\d/g, "#").toLowerCase() : w.toLowerCase();
var dist = (d) => d <= 4 ? String(d) : d <= 7 ? "5-7" : "8+";
var _attrs = /* @__PURE__ */ new Map();
var attr = (feats, key) => {
  if (!feats || feats === "_") return "_";
  let o = _attrs.get(feats);
  if (o === void 0) {
    o = /* @__PURE__ */ new Map();
    for (const x of feats.split("|")) {
      const i = x.indexOf("=");
      if (i >= 0) {
        const k = x.slice(0, i);
        if (!o.has(k)) o.set(k, x.slice(i + 1));
      }
    }
    if (_attrs.size > 1e5) _attrs.clear();
    _attrs.set(feats, o);
  }
  const v = o.get(key);
  return v === void 0 ? "_" : v;
};
var CASE_KARAKA = { Nom: "kart\u1E5B", Acc: "karman", Ins: "kara\u1E47a", Dat: "samprad\u0101na", Abl: "ap\u0101d\u0101na", Loc: "adhikara\u1E47a" };
var PARTICLE_KARAKA = { "\u628A": "karman", "\u88AB": "karman", "\u7D66": "samprad\u0101na", "\u5411": "samprad\u0101na", "\u5F9E": "ap\u0101d\u0101na", "\u5728": "adhikara\u1E47a", "\u65BC": "adhikara\u1E47a", "\u7528": "kara\u1E47a", "\u4EE5": "kara\u1E47a", "\u6642": "k\u0101la", "\u6642\u5019": "k\u0101la", "\u56E0": "hetu", "\u56E0\u70BA": "hetu", "\u70BA": "prayojana", "\u70BA\u4E86": "prayojana" };
function karakaOf(form, upos, feats) {
  const caseVal = attr(feats, "Case");
  if (caseVal !== "_" && CASE_KARAKA[caseVal]) return CASE_KARAKA[caseVal];
  const pk = PARTICLE_KARAKA[String(form ?? "").trim()];
  if (pk) return pk;
  if (upos === "PRON" || upos === "PROPN") return "kart\u1E5B";
  if (upos === "ADP") return "adhikara\u1E47a";
  return null;
}
function newState(n, T = null) {
  const punct = T && T.some((t, k) => k > 0 && t !== "PUNCT") ? T.map((t) => t === "PUNCT") : null;
  return { n, punct, i: 1, stack: [0], head: new Int32Array(n).fill(-1), label: new Array(n).fill(null), left: Array.from({ length: n }, () => []), right: Array.from({ length: n }, () => []) };
}
var top = (st) => st.stack[st.stack.length - 1];
function features(st, W, T, F, C = null, Lm = null, sink = null) {
  const f = [];
  const add = sink ?? ((k, ...v) => f.push(k + "" + v.join("")));
  const s0 = st.stack.length ? top(st) : -1, n0 = st.i < st.n ? st.i : -1, n1 = st.i + 1 < st.n ? st.i + 1 : -1, n2 = st.i + 2 < st.n ? st.i + 2 : -1;
  const w = (k) => k < 0 ? "\u2205" : W[k], t = (k) => k < 0 ? "\u2205" : T[k];
  const h = (k) => k > 0 && st.head[k] >= 0 ? st.head[k] : -1, lab = (k) => k > 0 && st.label[k] ? st.label[k] : "\u2205";
  const lc = (k, j = 0) => k > 0 && st.left[k].length > j ? st.left[k][j] : -1, rc = (k, j = 0) => k > 0 && st.right[k].length > j ? st.right[k][st.right[k].length - 1 - j] : -1;
  const s0h = h(s0), s0h2 = h(s0h), s0l = lc(s0), s0r = rc(s0), n0l = lc(n0), s0l2 = lc(s0, 1), s0r2 = rc(s0, 1), n0l2 = lc(n0, 1);
  const d = s0 > 0 && n0 > 0 ? dist(n0 - s0) : "\u2205";
  const vl = (k) => k > 0 ? st.left[k].length : 0, vr = (k) => k > 0 ? st.right[k].length : 0;
  const setL = (k) => k > 0 ? st.left[k].map((x) => st.label[x]).sort().join("|") : "\u2205", setR = (k) => k > 0 ? st.right[k].map((x) => st.label[x]).sort().join("|") : "\u2205";
  add("b");
  add("s0w", w(s0));
  add("s0t", t(s0));
  add("s0wt", w(s0), t(s0));
  add("n0w", w(n0));
  add("n0t", t(n0));
  add("n0wt", w(n0), t(n0));
  add("n1w", w(n1));
  add("n1t", t(n1));
  add("n1wt", w(n1), t(n1));
  add("n2w", w(n2));
  add("n2t", t(n2));
  add("n2wt", w(n2), t(n2));
  add("s0wt.n0wt", w(s0), t(s0), w(n0), t(n0));
  add("s0wt.n0w", w(s0), t(s0), w(n0));
  add("s0w.n0wt", w(s0), w(n0), t(n0));
  add("s0wt.n0t", w(s0), t(s0), t(n0));
  add("s0t.n0wt", t(s0), w(n0), t(n0));
  add("s0w.n0w", w(s0), w(n0));
  add("s0t.n0t", t(s0), t(n0));
  add("n0t.n1t", t(n0), t(n1));
  add("n0t.n1t.n2t", t(n0), t(n1), t(n2));
  add("s0t.n0t.n1t", t(s0), t(n0), t(n1));
  add("s0ht.s0t.n0t", t(s0h), t(s0), t(n0));
  add("s0t.s0lt.n0t", t(s0), t(s0l), t(n0));
  add("s0t.s0rt.n0t", t(s0), t(s0r), t(n0));
  add("s0t.n0t.n0lt", t(s0), t(n0), t(n0l));
  add("s0w.d", w(s0), d);
  add("s0t.d", t(s0), d);
  add("n0w.d", w(n0), d);
  add("n0t.d", t(n0), d);
  add("s0w.n0w.d", w(s0), w(n0), d);
  add("s0t.n0t.d", t(s0), t(n0), d);
  add("s0w.vr", w(s0), vr(s0));
  add("s0t.vr", t(s0), vr(s0));
  add("s0w.vl", w(s0), vl(s0));
  add("s0t.vl", t(s0), vl(s0));
  add("n0w.vl", w(n0), vl(n0));
  add("n0t.vl", t(n0), vl(n0));
  add("s0hw", w(s0h));
  add("s0ht", t(s0h));
  add("s0l", lab(s0));
  add("s0h2w", w(s0h2));
  add("s0h2t", t(s0h2));
  add("s0hl", lab(s0h));
  add("s0lw", w(s0l));
  add("s0lt", t(s0l));
  add("s0ll", lab(s0l));
  add("s0rw", w(s0r));
  add("s0rt", t(s0r));
  add("s0rl", lab(s0r));
  add("n0lw", w(n0l));
  add("n0lt", t(n0l));
  add("n0ll", lab(n0l));
  add("s0l2w", w(s0l2));
  add("s0l2t", t(s0l2));
  add("s0l2l", lab(s0l2));
  add("s0r2w", w(s0r2));
  add("s0r2t", t(s0r2));
  add("s0r2l", lab(s0r2));
  add("n0l2w", w(n0l2));
  add("n0l2t", t(n0l2));
  add("n0l2l", lab(n0l2));
  add("s0t.s0lt.s0l2t", t(s0), t(s0l), t(s0l2));
  add("s0t.s0rt.s0r2t", t(s0), t(s0r), t(s0r2));
  add("s0t.s0ht.s0h2t", t(s0), t(s0h), t(s0h2));
  add("n0t.n0lt.n0l2t", t(n0), t(n0l), t(n0l2));
  if (C) {
    const c = (k, g) => k < 0 ? "\u2205" : C[k]?.[g] ?? "-";
    add("s0c1", c(s0, 0));
    add("n0c1", c(n0, 0));
    add("n1c1", c(n1, 0));
    add("s0c2", c(s0, 1));
    add("n0c2", c(n0, 1));
    add("s0c1.n0c1", c(s0, 0), c(n0, 0));
    add("s0c2.n0t", c(s0, 1), t(n0));
    add("s0t.n0c2", t(s0), c(n0, 1));
    add("s0hc1.s0c1.n0c1", c(s0h, 0), c(s0, 0), c(n0, 0));
    add("n0c1.n1c1", c(n0, 0), c(n1, 0));
  }
  if (F) {
    const fa = (k, key) => k < 0 ? "_" : attr(F[k], key);
    add("s0case", fa(s0, "Case"));
    add("n0case", fa(n0, "Case"));
    add("n1case", fa(n1, "Case"));
    add("s0case.n0case", fa(s0, "Case"), fa(n0, "Case"));
    add("s0case.s0t", fa(s0, "Case"), t(s0));
    add("n0case.n0t", fa(n0, "Case"), t(n0));
    const ka = (k) => k < 0 ? "\u2205" : karakaOf(W[k], T[k], F[k]) ?? "\u2205";
    add("s0k", ka(s0));
    add("n0k", ka(n0));
    add("n1k", ka(n1));
    add("s0k.n0k", ka(s0), ka(n0));
    add("s0k.s0t", ka(s0), t(s0));
    add("n0k.n0t", ka(n0), t(n0));
    add("s0k.n0t", ka(s0), t(n0));
    add("n0k.s0t", ka(n0), t(s0));
    add("s0num", fa(s0, "Number"));
    add("n0num", fa(n0, "Number"));
    add("s0gen", fa(s0, "Gender"));
    add("n0gen", fa(n0, "Gender"));
    add("s0pers", fa(s0, "Person"));
    add("n0pers", fa(n0, "Person"));
    add("s0case.s0ht", fa(s0, "Case"), t(s0h));
  }
  {
    const su = (k, n) => w(k).slice(-n);
    for (const [name, k] of [["s0", s0], ["n0", n0], ["n1", n1]]) {
      add(name + "s1", su(k, 1));
      add(name + "s2", su(k, 2));
      add(name + "s3", su(k, 3));
      add(name + "s4", su(k, 4));
      add(name + "sh", shapeOf(w(k)));
    }
  }
  if (Lm) {
    const l = (k) => k < 0 ? "\u2205" : Lm[k];
    add("s0l", l(s0));
    add("n0l", l(n0));
    add("n1l", l(n1));
    add("n2l", l(n2));
    add("s0l.n0l", l(s0), l(n0));
    add("s0l.s0t", l(s0), t(s0));
    add("n0l.n0t", l(n0), t(n0));
    add("s0l.n0t", l(s0), t(n0));
    add("n0l.s0t", l(n0), t(s0));
  }
  add("s0w.sr", w(s0), setR(s0));
  add("s0t.sr", t(s0), setR(s0));
  add("s0w.sl", w(s0), setL(s0));
  add("s0t.sl", t(s0), setL(s0));
  add("n0w.sl", w(n0), setL(n0));
  add("n0t.sl", t(n0), setL(n0));
  return f;
}
function moveSet(labels) {
  const m = ["SHIFT", "REDUCE", ...labels.map((l) => `L:${l}`), ...labels.map((l) => `R:${l}`)];
  return { names: m, L0: 2, R0: 2 + labels.length, nl: labels.length };
}
function valid(st, M) {
  const s0 = top(st), buf = st.i < st.n, v = new Array(M.names.length).fill(false);
  v[0] = buf;
  v[1] = s0 > 0 && st.head[s0] >= 0;
  const canL = buf && s0 > 0 && st.head[s0] < 0, canR = buf && s0 >= 0;
  for (let k = 0; k < M.nl; k++) {
    v[M.L0 + k] = canL;
    v[M.R0 + k] = canR;
  }
  if (s0 === 0) {
    for (let k = 0; k < M.nl; k++) if (M.names[M.R0 + k] !== "R:root") v[M.R0 + k] = false;
  }
  if (s0 > 0) {
    const ri = M.names.indexOf("R:root");
    if (ri >= 0) v[ri] = false;
  }
  if (st.punct && buf) for (let k = 0; k < M.nl; k++) {
    if (st.punct[st.i]) {
      v[M.L0 + k] = false;
      if (s0 === 0) v[M.R0 + k] = false;
    }
    if (s0 > 0 && st.punct[s0]) v[M.R0 + k] = false;
  }
  return v;
}
function apply(st, a, M) {
  const s0 = top(st);
  if (a === 0) {
    st.stack.push(st.i);
    st.i++;
    return;
  }
  if (a === 1) {
    st.stack.pop();
    return;
  }
  if (a < M.R0) {
    st.head[s0] = st.i;
    st.label[s0] = M.names[a].slice(2);
    st.left[st.i].unshift(s0);
    st.stack.pop();
    return;
  }
  st.head[st.i] = s0;
  st.label[st.i] = M.names[a].slice(2);
  st.right[s0].push(st.i);
  st.stack.push(st.i);
  st.i++;
}
var clone = (st) => ({ n: st.n, punct: st.punct, i: st.i, stack: st.stack.slice(), head: st.head.slice(), label: st.label.slice(), left: st.left.map((x) => x.slice()), right: st.right.map((x) => x.slice()) });
function beamStep(items, parser, M, W, T, F, size, Cl = null, Lm = null) {
  const cand = [];
  for (const it of items) {
    if (it.st.i >= it.st.n) {
      cand.push({ ...it, done: true });
      continue;
    }
    const v = valid(it.st, M), f = features(it.st, W, T, F, Cl, Lm), s = parser.scores(f);
    for (let a = 0; a < v.length; a++) if (v[a]) cand.push({ it, a, f, score: it.score + s[a] });
  }
  cand.sort((x, y) => y.score - x.score);
  return cand.slice(0, size).map((c) => {
    if (c.done) return c;
    const st = clone(c.it.st);
    apply(st, c.a, M);
    return { st, score: c.score, moves: [...c.it.moves, c.a], steps: [...c.it.steps, [c.f, c.a]] };
  });
}
var H = (h, x) => {
  h = Math.imul(h ^ x, 2654435761);
  return h ^ h >>> 15;
};
function featureIndex(p) {
  return featureIndexOf(p.w, p.classes);
}
function featureIndexFromJSON(pj) {
  const n = pj.classes.length, row = new Float32Array(n);
  const rows = (function* () {
    for (const [key, pairs] of Object.entries(pj.w)) {
      row.fill(0);
      for (let k = 0; k < pairs.length; k += 2) row[pairs[k]] = pairs[k + 1];
      yield [key, row];
    }
  })();
  return featureIndexOf(rows, pj.classes, Object.keys(pj.w).length);
}
function featureIndexOf(entries, classes, size = entries.size) {
  const vid = /* @__PURE__ */ new Map(), tid = /* @__PURE__ */ new Map();
  const idOf = (m, s) => {
    let i = m.get(s);
    if (i === void 0) {
      i = m.size;
      m.set(s, i);
    }
    return i;
  };
  const E = size;
  const idsStart = new Int32Array(E + 1), nzStart = new Int32Array(E + 1), next = new Int32Array(E).fill(-1);
  const ids = [], nzI = [], nzV = [];
  let bits = 16;
  while (1 << bits < E * 2) bits++;
  const mask = (1 << bits) - 1;
  const heads = new Int32Array(mask + 1).fill(-1);
  let e = 0;
  for (const [key, arr] of entries) {
    const cut = key.indexOf("");
    if (cut < 0) return null;
    const parts = [idOf(tid, key.slice(0, cut))];
    for (const v of key.slice(cut + 1).split("")) parts.push(idOf(vid, v));
    idsStart[e] = ids.length;
    for (const x of parts) ids.push(x);
    nzStart[e] = nzI.length;
    for (let c = 0; c < arr.length; c++) if (arr[c] !== 0) {
      nzI.push(c);
      nzV.push(arr[c]);
    }
    let h = parts.length;
    for (const x of parts) h = H(h, x);
    h &= mask;
    next[e] = heads[h];
    heads[h] = e;
    e++;
  }
  idsStart[E] = ids.length;
  nzStart[E] = nzI.length;
  const small = new Int32Array(256).fill(-1);
  for (let k = 0; k < 256; k++) {
    const id = vid.get(String(k));
    if (id !== void 0) small[k] = id;
  }
  return { vid, tid, heads, mask, next, small, idsStart, idsPool: Int32Array.from(ids), nzStart, nzIdx: Int32Array.from(nzI), nzVal: Float32Array.from(nzV), n: classes.length, classes };
}
var TEMPLATES = ["b", "s0w", "s0t", "s0wt", "n0w", "n0t", "n0wt", "n1w", "n1t", "n1wt", "n2w", "n2t", "n2wt", "s0wt.n0wt", "s0wt.n0w", "s0w.n0wt", "s0wt.n0t", "s0t.n0wt", "s0w.n0w", "s0t.n0t", "n0t.n1t", "n0t.n1t.n2t", "s0t.n0t.n1t", "s0ht.s0t.n0t", "s0t.s0lt.n0t", "s0t.s0rt.n0t", "s0t.n0t.n0lt", "s0w.d", "s0t.d", "n0w.d", "n0t.d", "s0w.n0w.d", "s0t.n0t.d", "s0w.vr", "s0t.vr", "s0w.vl", "s0t.vl", "n0w.vl", "n0t.vl", "s0hw", "s0ht", "s0l", "s0h2w", "s0h2t", "s0hl", "s0lw", "s0lt", "s0ll", "s0rw", "s0rt", "s0rl", "n0lw", "n0lt", "n0ll", "s0l2w", "s0l2t", "s0l2l", "s0r2w", "s0r2t", "s0r2l", "n0l2w", "n0l2t", "n0l2l", "s0t.s0lt.s0l2t", "s0t.s0rt.s0r2t", "s0t.s0ht.s0h2t", "n0t.n0lt.n0l2t", "s0c1", "n0c1", "n1c1", "s0c2", "n0c2", "s0c1.n0c1", "s0c2.n0t", "s0t.n0c2", "s0hc1.s0c1.n0c1", "n0c1.n1c1", "s0case", "n0case", "n1case", "s0case.n0case", "s0case.s0t", "n0case.n0t", "s0k", "n0k", "n1k", "s0k.n0k", "s0k.s0t", "n0k.n0t", "s0k.n0t", "n0k.s0t", "s0num", "n0num", "s0gen", "n0gen", "s0pers", "n0pers", "s0case.s0ht", "s0s1", "s0s2", "s0s3", "s0s4", "s0sh", "n0s1", "n0s2", "n0s3", "n0s4", "n0sh", "n1s1", "n1s2", "n1s3", "n1s4", "n1sh", "n0l", "n1l", "n2l", "s0l.n0l", "s0l.s0t", "n0l.n0t", "s0l.n0t", "n0l.s0t", "s0w.sr", "s0t.sr", "s0w.sl", "s0t.sl", "n0w.sl", "n0t.sl"];
function templateIds(ix) {
  const o = /* @__PURE__ */ Object.create(null);
  for (const t of TEMPLATES) o[t] = ix.tid.get(t) ?? -1;
  return o;
}
var vidOf = (ix, x) => {
  const id = ix.vid.get(x);
  return id === void 0 ? -1 : id;
};
function sentenceIds(ix, W, T, F, C, Lm) {
  const n = W.length, I = (x) => vidOf(ix, x), A = () => new Int32Array(n);
  const X = { n, w: A(), t: A(), lm: A(), cas: A(), num: A(), gen: A(), pers: A(), ka: A(), sh: A(), s1: A(), s2: A(), s3: A(), s4: A(), c0: A(), c1: A() };
  for (let k = 0; k < n; k++) {
    const wk = W[k];
    X.w[k] = I(wk);
    X.t[k] = I(T[k]);
    X.lm[k] = Lm ? I(Lm[k]) : -1;
    if (F) {
      X.cas[k] = I(attr(F[k], "Case"));
      X.num[k] = I(attr(F[k], "Number"));
      X.gen[k] = I(attr(F[k], "Gender"));
      X.pers[k] = I(attr(F[k], "Person"));
      X.ka[k] = I(karakaOf(W[k], T[k], F[k]) ?? "\u2205");
    }
    X.s1[k] = I(wk.slice(-1));
    X.s2[k] = I(wk.slice(-2));
    X.s3[k] = I(wk.slice(-3));
    X.s4[k] = I(wk.slice(-4));
    X.sh[k] = I(shapeOf(wk));
    if (C) {
      X.c0[k] = I(C[k]?.[0] ?? "-");
      X.c1[k] = I(C[k]?.[1] ?? "-");
    }
  }
  X.NONE = I("\u2205");
  X.UNDER = I("_");
  X.EMPTY = I("");
  X.NONE_SH = I(shapeOf("\u2205"));
  X.NONE_S = [I("\u2205".slice(-1)), I("\u2205".slice(-2)), I("\u2205".slice(-3)), I("\u2205".slice(-4))];
  X.hasF = !!F;
  X.hasC = !!C;
  X.hasLm = !!Lm;
  return X;
}
function featuresFast(ix, TP, st, X, emit) {
  const s0 = st.stack.length ? top(st) : -1, n0 = st.i < st.n ? st.i : -1, n1 = st.i + 1 < st.n ? st.i + 1 : -1, n2 = st.i + 2 < st.n ? st.i + 2 : -1;
  const NONE = X.NONE;
  const w = (k) => k < 0 ? NONE : X.w[k], t = (k) => k < 0 ? NONE : X.t[k];
  const h = (k) => k > 0 && st.head[k] >= 0 ? st.head[k] : -1;
  const lab = (k) => k > 0 && st.label[k] ? vidOf(ix, st.label[k]) : NONE;
  const lc = (k, j = 0) => k > 0 && st.left[k].length > j ? st.left[k][j] : -1, rc = (k, j = 0) => k > 0 && st.right[k].length > j ? st.right[k][st.right[k].length - 1 - j] : -1;
  const s0h = h(s0), s0h2 = h(s0h), s0l = lc(s0), s0r = rc(s0), n0l = lc(n0), s0l2 = lc(s0, 1), s0r2 = rc(s0, 1), n0l2 = lc(n0, 1);
  const d = s0 > 0 && n0 > 0 ? vidOf(ix, dist(n0 - s0)) : NONE;
  const num = (x) => x < 256 ? ix.small[x] : vidOf(ix, String(x));
  const vl = (k) => num(k > 0 ? st.left[k].length : 0), vr = (k) => num(k > 0 ? st.right[k].length : 0);
  const setL = (k) => k > 0 ? vidOf(ix, st.left[k].map((x) => st.label[x]).sort().join("|")) : NONE, setR = (k) => k > 0 ? vidOf(ix, st.right[k].map((x) => st.label[x]).sort().join("|")) : NONE;
  const e1 = (tp, a) => emit(TP[tp], 1, a, 0, 0, 0), e2 = (tp, a, b) => emit(TP[tp], 2, a, b, 0, 0), e3 = (tp, a, b, c) => emit(TP[tp], 3, a, b, c, 0), e4 = (tp, a, b, c, dd) => emit(TP[tp], 4, a, b, c, dd);
  emit(TP.b, 1, X.EMPTY, 0, 0, 0);
  e1("s0w", w(s0));
  e1("s0t", t(s0));
  e2("s0wt", w(s0), t(s0));
  e1("n0w", w(n0));
  e1("n0t", t(n0));
  e2("n0wt", w(n0), t(n0));
  e1("n1w", w(n1));
  e1("n1t", t(n1));
  e2("n1wt", w(n1), t(n1));
  e1("n2w", w(n2));
  e1("n2t", t(n2));
  e2("n2wt", w(n2), t(n2));
  e4("s0wt.n0wt", w(s0), t(s0), w(n0), t(n0));
  e3("s0wt.n0w", w(s0), t(s0), w(n0));
  e3("s0w.n0wt", w(s0), w(n0), t(n0));
  e3("s0wt.n0t", w(s0), t(s0), t(n0));
  e3("s0t.n0wt", t(s0), w(n0), t(n0));
  e2("s0w.n0w", w(s0), w(n0));
  e2("s0t.n0t", t(s0), t(n0));
  e2("n0t.n1t", t(n0), t(n1));
  e3("n0t.n1t.n2t", t(n0), t(n1), t(n2));
  e3("s0t.n0t.n1t", t(s0), t(n0), t(n1));
  e3("s0ht.s0t.n0t", t(s0h), t(s0), t(n0));
  e3("s0t.s0lt.n0t", t(s0), t(s0l), t(n0));
  e3("s0t.s0rt.n0t", t(s0), t(s0r), t(n0));
  e3("s0t.n0t.n0lt", t(s0), t(n0), t(n0l));
  e2("s0w.d", w(s0), d);
  e2("s0t.d", t(s0), d);
  e2("n0w.d", w(n0), d);
  e2("n0t.d", t(n0), d);
  e3("s0w.n0w.d", w(s0), w(n0), d);
  e3("s0t.n0t.d", t(s0), t(n0), d);
  e2("s0w.vr", w(s0), vr(s0));
  e2("s0t.vr", t(s0), vr(s0));
  e2("s0w.vl", w(s0), vl(s0));
  e2("s0t.vl", t(s0), vl(s0));
  e2("n0w.vl", w(n0), vl(n0));
  e2("n0t.vl", t(n0), vl(n0));
  e1("s0hw", w(s0h));
  e1("s0ht", t(s0h));
  e1("s0l", lab(s0));
  e1("s0h2w", w(s0h2));
  e1("s0h2t", t(s0h2));
  e1("s0hl", lab(s0h));
  e1("s0lw", w(s0l));
  e1("s0lt", t(s0l));
  e1("s0ll", lab(s0l));
  e1("s0rw", w(s0r));
  e1("s0rt", t(s0r));
  e1("s0rl", lab(s0r));
  e1("n0lw", w(n0l));
  e1("n0lt", t(n0l));
  e1("n0ll", lab(n0l));
  e1("s0l2w", w(s0l2));
  e1("s0l2t", t(s0l2));
  e1("s0l2l", lab(s0l2));
  e1("s0r2w", w(s0r2));
  e1("s0r2t", t(s0r2));
  e1("s0r2l", lab(s0r2));
  e1("n0l2w", w(n0l2));
  e1("n0l2t", t(n0l2));
  e1("n0l2l", lab(n0l2));
  e3("s0t.s0lt.s0l2t", t(s0), t(s0l), t(s0l2));
  e3("s0t.s0rt.s0r2t", t(s0), t(s0r), t(s0r2));
  e3("s0t.s0ht.s0h2t", t(s0), t(s0h), t(s0h2));
  e3("n0t.n0lt.n0l2t", t(n0), t(n0l), t(n0l2));
  if (X.hasC) {
    const c = (k, g) => k < 0 ? NONE : g === 0 ? X.c0[k] : X.c1[k];
    e1("s0c1", c(s0, 0));
    e1("n0c1", c(n0, 0));
    e1("n1c1", c(n1, 0));
    e1("s0c2", c(s0, 1));
    e1("n0c2", c(n0, 1));
    e2("s0c1.n0c1", c(s0, 0), c(n0, 0));
    e2("s0c2.n0t", c(s0, 1), t(n0));
    e2("s0t.n0c2", t(s0), c(n0, 1));
    e3("s0hc1.s0c1.n0c1", c(s0h, 0), c(s0, 0), c(n0, 0));
    e2("n0c1.n1c1", c(n0, 0), c(n1, 0));
  }
  if (X.hasF) {
    const fa = (k, arr) => k < 0 ? X.UNDER : arr[k], C_ = X.cas;
    e1("s0case", fa(s0, C_));
    e1("n0case", fa(n0, C_));
    e1("n1case", fa(n1, C_));
    e2("s0case.n0case", fa(s0, C_), fa(n0, C_));
    e2("s0case.s0t", fa(s0, C_), t(s0));
    e2("n0case.n0t", fa(n0, C_), t(n0));
    const ka = (k) => k < 0 ? NONE : X.ka[k];
    e1("s0k", ka(s0));
    e1("n0k", ka(n0));
    e1("n1k", ka(n1));
    e2("s0k.n0k", ka(s0), ka(n0));
    e2("s0k.s0t", ka(s0), t(s0));
    e2("n0k.n0t", ka(n0), t(n0));
    e2("s0k.n0t", ka(s0), t(n0));
    e2("n0k.s0t", ka(n0), t(s0));
    e1("s0num", fa(s0, X.num));
    e1("n0num", fa(n0, X.num));
    e1("s0gen", fa(s0, X.gen));
    e1("n0gen", fa(n0, X.gen));
    e1("s0pers", fa(s0, X.pers));
    e1("n0pers", fa(n0, X.pers));
    e2("s0case.s0ht", fa(s0, C_), t(s0h));
  }
  {
    const su = (k, m) => k < 0 ? X.NONE_S[m - 1] : m === 1 ? X.s1[k] : m === 2 ? X.s2[k] : m === 3 ? X.s3[k] : X.s4[k], sh = (k) => k < 0 ? X.NONE_SH : X.sh[k];
    e1("s0s1", su(s0, 1));
    e1("s0s2", su(s0, 2));
    e1("s0s3", su(s0, 3));
    e1("s0s4", su(s0, 4));
    e1("s0sh", sh(s0));
    e1("n0s1", su(n0, 1));
    e1("n0s2", su(n0, 2));
    e1("n0s3", su(n0, 3));
    e1("n0s4", su(n0, 4));
    e1("n0sh", sh(n0));
    e1("n1s1", su(n1, 1));
    e1("n1s2", su(n1, 2));
    e1("n1s3", su(n1, 3));
    e1("n1s4", su(n1, 4));
    e1("n1sh", sh(n1));
  }
  if (X.hasLm) {
    const l = (k) => k < 0 ? NONE : X.lm[k];
    e1("s0l", l(s0));
    e1("n0l", l(n0));
    e1("n1l", l(n1));
    e1("n2l", l(n2));
    e2("s0l.n0l", l(s0), l(n0));
    e2("s0l.s0t", l(s0), t(s0));
    e2("n0l.n0t", l(n0), t(n0));
    e2("s0l.n0t", l(s0), t(n0));
    e2("n0l.s0t", l(n0), t(s0));
  }
  e2("s0w.sr", w(s0), setR(s0));
  e2("s0t.sr", t(s0), setR(s0));
  e2("s0w.sl", w(s0), setL(s0));
  e2("s0t.sl", t(s0), setL(s0));
  e2("n0w.sl", w(n0), setL(n0));
  e2("n0t.sl", t(n0), setL(n0));
}
function idEmitter(ix, hits) {
  const tup = new Int32Array(5);
  return (tp, nv, a, b, c, d) => {
    if (tp < 0 || a < 0 || nv > 1 && b < 0 || nv > 2 && c < 0 || nv > 3 && d < 0) return;
    tup[0] = tp;
    tup[1] = a;
    tup[2] = b;
    tup[3] = c;
    tup[4] = d;
    const len = nv + 1;
    let hh = len;
    for (let j = 0; j < len; j++) hh = H(hh, tup[j]);
    hh &= ix.mask;
    for (let e = ix.heads[hh]; e >= 0; e = ix.next[e]) {
      const s = ix.idsStart[e];
      if (ix.idsStart[e + 1] - s !== len) continue;
      let same = true;
      for (let j = 0; j < len; j++) if (ix.idsPool[s + j] !== tup[j]) {
        same = false;
        break;
      }
      if (same) {
        hits.push(e);
        return;
      }
    }
  };
}
function indexSink(ix, hits) {
  const tup = new Int32Array(8), vid = ix.vid, small = ix.small, empty = vid.get("") ?? -1;
  const idOfValue = (x) => {
    if (typeof x === "string") {
      const id2 = vid.get(x);
      return id2 === void 0 ? -1 : id2;
    }
    if (x == null) return empty;
    if (typeof x === "number" && x >= 0 && x < 256 && (x | 0) === x) return small[x];
    const id = vid.get(String(x));
    return id === void 0 ? -1 : id;
  };
  return function(k, a, b, c, d) {
    const t = ix.tid.get(k);
    if (t === void 0) return;
    const nv = arguments.length - 1;
    if (nv > 4) throw new Error(`featureIndex sink: ${nv} values for ${k}; the sink takes at most 4`);
    tup[0] = t;
    let len = 1, id;
    if (nv === 0) {
      if (empty < 0) return;
      tup[len++] = empty;
    } else {
      if ((id = idOfValue(a)) < 0) return;
      tup[len++] = id;
      if (nv > 1) {
        if ((id = idOfValue(b)) < 0) return;
        tup[len++] = id;
      }
      if (nv > 2) {
        if ((id = idOfValue(c)) < 0) return;
        tup[len++] = id;
      }
      if (nv > 3) {
        if ((id = idOfValue(d)) < 0) return;
        tup[len++] = id;
      }
    }
    let h = len;
    for (let j = 0; j < len; j++) h = H(h, tup[j]);
    h &= ix.mask;
    for (let e = ix.heads[h]; e >= 0; e = ix.next[e]) {
      const a2 = ix.idsStart[e], b2 = ix.idsStart[e + 1];
      if (b2 - a2 !== len) continue;
      let same = true;
      for (let j = 0; j < len; j++) if (ix.idsPool[a2 + j] !== tup[j]) {
        same = false;
        break;
      }
      if (same) {
        hits.push(e);
        return;
      }
    }
  };
}
function bestOf(ix, hits, valid2) {
  const n = ix.n, s = ix.scoreBuf ??= new Float64Array(n), nzStart = ix.nzStart, nzIdx = ix.nzIdx, nzVal = ix.nzVal, classes = ix.classes;
  s.fill(0);
  for (let j = 0; j < hits.length; j++) {
    const e = hits[j];
    for (let k = nzStart[e], z = nzStart[e + 1]; k < z; k++) s[nzIdx[k]] += nzVal[k];
  }
  let bi = -1, bv = -Infinity;
  for (let c = 0; c < n; c++) {
    if (valid2 && !valid2[c]) continue;
    const x = s[c];
    if (x > bv || x === bv && bi >= 0 && classes[c] < classes[bi]) {
      bv = x;
      bi = c;
    }
  }
  return bi;
}
function parseWith(parser, M, W, T, F, beam = 1, Cl = null, Lm = null) {
  let st;
  if (beam > 1) {
    let items = [{ st: newState(W.length, T), score: 0, moves: [], steps: [] }], guard = 0;
    while (items.some((x) => x.st.i < x.st.n) && guard++ < 4 * W.length + 10) items = beamStep(items, parser, M, W, T, F, beam, Cl, Lm);
    st = items[0].st;
  } else {
    st = newState(W.length, T);
    let guard = 0;
    const ix = parser.fx ?? null, hits = [];
    const viaSink = ix && process.env.KHORA_PARSER_SINK === "1", sink = viaSink ? indexSink(ix, hits) : null;
    const X = ix && !viaSink ? sentenceIds(ix, W, T, F, Cl, Lm) : null, TP = X ? ix.TP ??= templateIds(ix) : null, emit = X ? idEmitter(ix, hits) : null;
    while (st.i < st.n && guard++ < 4 * st.n + 10) {
      const v = valid(st, M);
      if (!v.some(Boolean)) break;
      if (X) {
        hits.length = 0;
        featuresFast(ix, TP, st, X, emit);
        apply(st, bestOf(ix, hits, v), M);
      } else if (ix) {
        hits.length = 0;
        features(st, W, T, F, Cl, Lm, sink);
        apply(st, bestOf(ix, hits, v), M);
      } else apply(st, parser.best(features(st, W, T, F, Cl, Lm), v), M);
    }
  }
  return finish(st);
}
function finish(st0) {
  const st = { ...st0, head: st0.head.slice(), label: st0.label.slice() };
  let root = -1;
  for (let k = 1; k < st.n; k++) if (st.head[k] === 0) {
    root = k;
    break;
  }
  if (root < 0) {
    for (let k = 1; k < st.n; k++) if (st.head[k] < 0 && !st.punct?.[k]) {
      root = k;
      st.head[k] = 0;
      st.label[k] = "root";
      break;
    }
  }
  for (let k = 1; k < st.n; k++) if (st.head[k] < 0) {
    if (root < 0) {
      root = k;
      st.head[k] = 0;
      st.label[k] = "root";
    } else {
      st.head[k] = root;
      st.label[k] = st.punct?.[k] ? "punct" : "dep";
    }
  }
  for (let k = 1; k < st.n; k++) if (st.head[k] === 0 && k !== root) {
    st.head[k] = root;
    st.label[k] = "parataxis";
  }
  return st;
}
var shapeOf = (w) => w.replace(/[A-Z]+/g, "X").replace(/[a-z]+/g, "x").replace(/[0-9]+/g, "d").replace(/\p{L}+/gu, "l").slice(0, 8);
function tagFeats(i, F, L, prev, prev2, lex, cl = null, sink = null) {
  const f = [], add = sink ?? ((k, ...v) => f.push(k + "" + v.join("")));
  const w = F[i], lw = L[i], at = (k) => k < 0 ? "<s>" : k >= F.length ? "</s>" : L[k];
  const lx = (k) => lex && k >= 0 && k < F.length ? lex.get(L[k]) ?? "-" : "?";
  add("b");
  add("w", lw);
  add("t1", prev);
  add("t2", prev2);
  add("t12", prev, prev2);
  add("t1w", prev, lw);
  for (let n = 1; n <= 4; n++) {
    if (lw.length > n) {
      add(`s${n}`, lw.slice(-n));
    }
    if (lw.length > n && n <= 3) add(`p${n}`, lw.slice(0, n));
  }
  add("sh", shapeOf(w));
  add("cap", /^\p{Lu}/u.test(w) ? i === 0 ? "first" : "mid" : "no");
  add("dig", /\d/.test(w) ? "y" : "n");
  add("hy", w.includes("-") ? "y" : "n");
  add("w-1", at(i - 1));
  add("w-2", at(i - 2));
  add("w+1", at(i + 1));
  add("w+2", at(i + 2));
  add("w-1w", at(i - 1), lw);
  add("ww+1", lw, at(i + 1));
  add("s3-1", at(i - 1).slice(-3));
  add("s3+1", at(i + 1).slice(-3));
  add("t1w+1", prev, at(i + 1));
  if (cl) {
    const c = (k, g) => k < 0 || k >= F.length ? "\u2205" : cl.get(L[k])?.[g] ?? "-";
    add("c1", c(i, 0));
    add("c2", c(i, 1));
    add("c1-1", c(i - 1, 0));
    add("c1+1", c(i + 1, 0));
    add("t1c2", prev, c(i, 1));
    add("c2s3", c(i, 1), lw.slice(-3));
  }
  add("lx", lx(i));
  add("lx-1", lx(i - 1));
  add("lx+1", lx(i + 1));
  add("lxw", lx(i), lw.slice(-3));
  add("t1lx", prev, lx(i));
  return f;
}
function tagWith(tagger, forms, lex = null, cl = null) {
  const L = forms.map((w) => /^\d/.test(w) ? w.replace(/\d/g, "#") : w.toLowerCase());
  let prev = "<s>", prev2 = "<s2>";
  const out = [];
  const ix = tagger.fx ?? null, hits = [], sink = ix ? indexSink(ix, hits) : null;
  for (let i = 0; i < forms.length; i++) {
    let b;
    if (ix) {
      hits.length = 0;
      tagFeats(i, forms, L, prev, prev2, lex, cl, sink);
      b = bestOf(ix, hits, null);
    } else b = tagger.best(tagFeats(i, forms, L, prev, prev2, lex, cl));
    const t = tagger.classes[b];
    out.push(t);
    prev2 = prev;
    prev = t;
  }
  return out;
}
function loadModel(json, { lex = null, clusters = null, morphology = null, beam = json.meta?.beam ?? 1, fx: prebuilt = null } = {}) {
  let parser;
  if (process.env.KHORA_PARSER_STRINGS === "1") parser = Perceptron.fromJSON(json.parser);
  else {
    let fx = prebuilt ?? featureIndexFromJSON(json.parser), real = null;
    const pj = json.parser;
    const realize = () => real ??= Perceptron.fromJSON(pj);
    parser = new Proxy({}, {
      get: (_, prop) => {
        if (prop === "fx") return fx;
        if (prop === "classes") return pj.classes;
        if (prop === "n") return pj.classes.length;
        const r = realize(), v = r[prop];
        return typeof v === "function" ? v.bind(r) : v;
      },
      set: (_, prop, val) => {
        if (prop === "fx") {
          fx = val;
          return true;
        }
        realize()[prop] = val;
        return true;
      }
    });
  }
  const tagger = Perceptron.fromJSON(json.tagger);
  if (process.env.KHORA_PARSER_STRINGS !== "1") tagger.fx = featureIndex(tagger);
  return { tagger, parser, M: moveSet(json.labels), lexicon: json.lexicon, meta: json.meta, lex, clusters, beam, morphology: morphologyOf(morphology) };
}
var morphologyOf = (m) => m?.forms ? { forms: m.forms, giver: m.provenance?.source ?? "morphology prior" } : null;
function rowLemma(model2, form, tag) {
  const r = lemmaAndFeats(model2.lexicon, form, tag);
  if (!model2.morphology || tag === "PROPN") return r;
  const lemma = priorLemma(model2, form, tag);
  return lemma ? { ...r, lemma } : r;
}
function analyse(model2, forms, givenTags = null, corrected = false) {
  const tags = givenTags ?? tagWith(model2.tagger, forms, model2.lex, model2.clusters);
  const C = model2.clusters ? ["ROOT", ...forms.map((w) => model2.clusters.get(norm(w)) ?? null)] : null;
  const W = ["ROOT", ...forms.map(norm)], T = ["ROOT", ...tags];
  const F = ["_", ...tags.map((t, k) => lemmaAndFeats(model2.lexicon, forms[k], t).feats)];
  const Lm = ["ROOT", ...tags.map((t, k) => norm(lemmaAndFeats(model2.lexicon, forms[k], t).lemma))];
  const st = parseWith(model2.parser, model2.M, W, T, F, model2.beam, C, Lm);
  const first = forms.map((form, k) => {
    const { lemma, feats } = rowLemma(model2, form, tags[k]);
    return { id: k + 1, form, lemma, upos: tags[k], feats, head: st.head[k + 1], deprel: st.label[k + 1] ?? "dep" };
  });
  const wrong = misread(model2.featPlace, first);
  if (!wrong.length || corrected) return applyPlace(model2.featPlace, first);
  return analyse(model2, forms, tags.map((t, k) => wrong.includes(k) ? "VERB" : t), true);
}

// ../../../../../../../Users/mlacy/Downloads/workspace/Panini/reader/adapters/text/nested-clauses.js
var CLAUSAL = Object.freeze({
  root: "root",
  ccomp: "complement",
  xcomp: "open-complement",
  csubj: "subject-clause",
  advcl: "adverbial",
  acl: "adnominal",
  "acl:relcl": "relative",
  parataxis: "parataxis",
  conj: "coordinate",
  list: "list",
  appos: "apposition"
});
var SUBJECT = /* @__PURE__ */ new Set(["nsubj", "nsubj:pass", "csubj", "csubj:pass", "expl", "nsubj:outer"]);
var OBJECT = /* @__PURE__ */ new Set(["obj", "iobj", "dobj"]);
var base = (d) => String(d ?? "").split(":")[0];
function clausesOf(rows) {
  const tok = new Map(rows.map((r) => [r.id, r]));
  const kids = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!kids.has(r.head)) kids.set(r.head, []);
    kids.get(r.head).push(r);
  }
  const isHead = (r) => {
    if (r.upos === "PUNCT") return false;
    const ch = kids.get(r.id) ?? [];
    const hasSubj = ch.some((c) => SUBJECT.has(c.deprel) || SUBJECT.has(base(c.deprel)));
    const hasCop = ch.some((c) => c.deprel === "cop");
    if (hasSubj || hasCop) return true;
    if (r.deprel === "root" && (r.upos === "VERB" || r.upos === "AUX")) return true;
    if (["ccomp", "xcomp", "advcl", "acl", "acl:relcl", "csubj", "parataxis"].includes(r.deprel) && (r.upos === "VERB" || r.upos === "AUX")) return true;
    return false;
  };
  const heads = rows.filter(isHead);
  const headIds = new Set(heads.map((h) => h.id));
  const parentOf = (id) => {
    let h = tok.get(id)?.head;
    const seen = /* @__PURE__ */ new Set();
    while (h && h !== 0 && !seen.has(h)) {
      if (headIds.has(h)) return h;
      seen.add(h);
      h = tok.get(h)?.head;
    }
    return null;
  };
  const owner = /* @__PURE__ */ new Map();
  const ownerOf = (id) => {
    if (owner.has(id)) return owner.get(id);
    let cur = id, guard = 0;
    const chain = [];
    while (cur && guard++ < 200) {
      if (headIds.has(cur)) {
        owner.set(id, cur);
        return cur;
      }
      chain.push(cur);
      cur = tok.get(cur)?.head;
    }
    owner.set(id, null);
    return null;
  };
  const span = (ids) => {
    const rs = ids.map((i) => tok.get(i)).filter(Boolean).sort((a, b) => a.id - b.id);
    return rs.length ? rs : [];
  };
  const text = (rs) => rs.map((r) => r.form).join(" ").replace(/\s+([,.;:!?)])/g, "$1").replace(/([(])\s+/g, "$1");
  const subtree = (id) => {
    const out2 = [];
    const stack = [id];
    while (stack.length) {
      const x = stack.pop();
      out2.push(x);
      for (const c of kids.get(x) ?? []) stack.push(c.id);
    }
    return out2;
  };
  const clauseOf = new Map(heads.map((h, i) => [h.id, `c${i}`]));
  const out = heads.map((h) => {
    const ch = kids.get(h.id) ?? [];
    const id = clauseOf.get(h.id);
    const pid = parentOf(h.id);
    const nested = /* @__PURE__ */ new Set();
    for (const c of heads) if (c.id !== h.id && parentOf(c.id) === h.id) for (const t of subtree(c.id)) nested.add(t);
    const ownIds = subtree(h.id).filter((t) => !nested.has(t));
    const own = span(ownIds).filter((r) => r.upos !== "PUNCT");
    const argOf = (c) => {
      const ids = subtree(c.id).filter((t) => !nested.has(t));
      const rs = span(ids).filter((r) => r.upos !== "PUNCT");
      return { head: c.form, text: text(rs), start: rs[0]?.start ?? null, end: rs.length ? rs[rs.length - 1].end ?? null : null };
    };
    const subj = ch.find((c) => SUBJECT.has(c.deprel) || SUBJECT.has(base(c.deprel)));
    const obj = ch.find((c) => OBJECT.has(c.deprel));
    const mark = ch.find((c) => c.deprel === "mark" || c.deprel === "cc" && false);
    const whAdv = ch.find((c) => c.deprel === "advmod" && /^(when|where|while|whenever|wherever|how|why|before|after|until|since|once|as)$/i.test(c.form));
    const relPro = subj && /^(who|whom|whose|which|that)$/i.test(subj.form) ? subj : ch.find((c) => OBJECT.has(c.deprel) && /^(who|whom|whose|which|that)$/i.test(c.form)) ?? null;
    const aux = ch.filter((c) => c.deprel === "aux" || c.deprel === "aux:pass" || c.deprel === "cop").sort((a, b) => a.id - b.id);
    const hasNegFeature = (c) => typeof c.feats === "string" && c.feats.split("|").some((f) => f === "Polarity=Neg" || f === "PronType=Neg");
    const neg = own.some((c) => hasNegFeature(c) && c.deprel !== "discourse" && c.deprel !== "vocative" && c.deprel !== "punct");
    const compl = heads.filter((c) => parentOf(c.id) === h.id && (c.deprel === "ccomp" || c.deprel === "xcomp" || c.deprel === "csubj")).map((c) => clauseOf.get(c.id));
    const depth = (() => {
      let d = 0, p = pid;
      while (p) {
        d++;
        p = parentOf(p);
      }
      return d;
    })();
    const predText = text([...aux, h].sort((a, b) => a.id - b.id));
    return {
      id,
      head: h.id,
      parent: pid ? clauseOf.get(pid) : null,
      relation: base(h.deprel) === "root" ? "root" : CLAUSAL[h.deprel] ?? CLAUSAL[base(h.deprel)] ?? base(h.deprel),
      deprel: h.deprel,
      marker: mark ? mark.form : whAdv ? whAdv.form : relPro ? relPro.form : null,
      depth,
      polarity: neg ? "-" : "+",
      subject: subj ? argOf(subj) : null,
      predicate: { head: h.form, lemma: h.lemma ?? null, text: predText, upos: h.upos },
      object: obj ? argOf(obj) : null,
      complement: compl,
      own: { text: text(own), tokens: own.map((r) => r.id), start: own[0]?.start ?? null, end: own.length ? own[own.length - 1].end ?? null : null },
      tokens: subtree(h.id).length
    };
  });
  return out;
}

// reader-entry.js
var model = null;
function load(json, lex = null) {
  model = loadModel(json, { lex });
}
function read(sentence) {
  const forms = tokenize(sentence).map((t) => typeof t === "string" ? t : t.form ?? t.text);
  if (!forms.length) return { rows: [], clauses: [] };
  const out = analyse(model, forms);
  return { forms, out, clauses: clausesOf(out.rows ?? out) };
}
export {
  load,
  read
};
