// The picture itself: captions, the card for this moment, and background / what's happening / what it means.
// One renderer for the app's preview, the app's export and the MP4 script, so what you see is what you post.
// Everything is a function of t and of what has been said by t (cards may quote later lines; that switch lives upstream).
const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';
const clamp = (v) => Math.max(0, Math.min(1, v)), ease = (v) => 1 - Math.pow(1 - clamp(v), 3);
const LABEL = { "background": "BACKGROUND", "bring it back": "EARLIER", "the chain": "THIS CONNECTS", "name card": "WHAT'S THAT?", "source": "SOURCE" };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export const DEFAULT_LAYOUT = {
  zones: { says: { label: "WHAT’S HAPPENING", rank: 0, size: 50, min: 28, share: { horizontal: .44, vertical: .42 } }, means: { label: "WHAT IT MEANS", rank: 1, size: 36, min: 20, share: { horizontal: .29, vertical: .3 } }, background: { label: "BACKGROUND", rank: 2, size: 28, min: 16, share: { horizontal: .23, vertical: .24 } } },
  cards: { source: "background", "name card": "background", background: "background", "bring it back": "means", "the chain": "means" }, margin: 80, gap: 14 };
/** What each zone says at time t, as text blocks: lines copied from the conversation, only ever from what has already been said. */
export function zonesAt(st, t) {
  const live = (arr) => { let r = null; for (const x of arr ?? []) { if (x.t > t + 0.05) break; r = x; } return r && t < (r.until ?? Infinity) ? r : null; };
  const says = live(st?.says), means = live(st?.means), bg = (() => { let r = null; for (const x of st?.background ?? []) { if (x.t > t + 0.05) break; r = x; } return r; })();
  const who = (r) => `${r.speaker}, ${fmt(r.at)}${r.snipped ? " · snipped" : ""}`;
  return {
    says: says && { main: `“${says.quote}”`, meta: `— ${who(says)}`, who: says.speaker },
    means: means && { kicker: `${means.rel} ${who(means)}`, main: `“${means.quote}”` },
    background: bg && bg.i !== says?.i && bg.i !== means?.i && { main: `“${bg.quote}”`, meta: `— ${who(bg)}` },
  };
}
const phraseCache = new WeakMap();
function phrasesOf(words) {
  if (phraseCache.has(words)) return phraseCache.get(words);
  const out = []; let cur = [];
  for (const w of words) { const l = cur.at(-1); if (l && (w.p !== l.p || cur.length >= 14 || (/[.?!]$/.test(l.w) && cur.length >= 3))) { out.push(cur); cur = []; } cur.push(w); }
  if (cur.length) out.push(cur);
  phraseCache.set(words, out); return out;
}
function wrap(x, t, width) { const out = []; let line = ""; for (const w of String(t).split(/\s+/)) { const n = line ? line + " " + w : w; if (line && x.measureText(n).width > width) { out.push(line); line = w; } else line = n; } if (line) out.push(line); return out; }
function fit(x, font, t, weight, w, h, max, min, lh) { for (let s = max; ; s -= 2) { x.font = `${weight} ${s}px ${font}`; const lines = wrap(x, t, w); if (lines.length * s * lh <= h || s <= min) return { lines, s, lh: s * lh }; } }

/** drawStage(ctx, t, { words, speakers, style, aspect, cards (already scheduled), statements, three }) */
export function drawStage(x, t, P) {
  const tall = P.aspect === "vertical", CW = tall ? 1080 : 1920, CH = tall ? 1920 : 1080;
  if (x.canvas.width !== CW || x.canvas.height !== CH) { x.canvas.width = CW; x.canvas.height = CH; }
  const S = P.style, F = S.font, TXT = S.text, BG = S.bg, ACC = S.accent;
  const who = (p) => P.speakers[p] ?? { label: p || "", color: ACC };
  const color = (p) => who(p).color || ACC;
  x.save(); x.globalAlpha = 1; x.fillStyle = BG; x.fillRect(0, 0, CW, CH);
  x.textBaseline = "top"; x.textAlign = "left";
  if (S.brand) { x.font = `500 24px ${MONO}`; x.letterSpacing = "3px"; x.fillStyle = ACC; x.fillText(S.brand.toUpperCase(), 80, 62); }
  if (S.legend) {
    let lx = 80; const ly = CH - 80;
    for (const id of Object.keys(P.speakers)) {
      x.letterSpacing = "1px"; x.font = `500 21px ${MONO}`;
      x.beginPath(); x.arc(lx + 9, ly + 12, 9, 0, 7); x.fillStyle = color(id); x.fill();
      x.fillStyle = TXT; x.globalAlpha = .6; x.fillText(who(id).label, lx + 32, ly); x.globalAlpha = 1;
      lx += x.measureText(who(id).label).width + 74;
    }
  }
  x.letterSpacing = "0px";
  let cap, box;
  if (tall) { cap = { x: 80, w: 920, mid: 400, h: 520 }; box = { x: 60, w: 960, top: 760, bottom: 1800 }; }
  else {
    const cw = Math.round(1920 * (S.split ?? .36)) - 130, left = S.captionSide !== "right";
    cap = { x: left ? 80 : 1920 - 80 - cw, w: cw, mid: 540, h: 640 };
    box = { x: left ? cw + 170 : 80, w: 1920 - cw - 250, top: 110, bottom: 970 };
  }
  let p = null; for (const q of phrasesOf(P.words)) { if (q[0].s <= t + 0.05) p = q; else break; }
  if (p) {
    const f = fit(x, F, p.map((w) => w.w).join(" "), 600, cap.w, cap.h, Math.round(52 * (S.captionScale || 1)), 28, 1.32);
    let y = cap.mid - (f.lines.length * f.lh + 54) / 2;
    x.font = `500 22px ${MONO}`; x.letterSpacing = "4px"; x.fillStyle = color(p[0].p); x.fillText(who(p[0].p).label.toUpperCase(), cap.x, y);
    x.letterSpacing = "0px"; y += 54; x.font = `600 ${f.s}px ${F}`;
    const sp = x.measureText(" ").width; let i = 0;
    for (const line of f.lines) {
      let cx = cap.x;
      for (const tok of line.split(" ")) {
        const w = p[i++], ww = x.measureText(tok).width, live = w && t >= w.s - 0.03 && t < w.e + 0.05;
        if (live) { x.fillStyle = color(w.p); x.beginPath(); x.roundRect(cx - 7, y - 3, ww + 14, f.s * 1.17, 9); x.fill(); }
        x.fillStyle = live ? BG : TXT; x.globalAlpha = live || (w && w.s <= t) ? 1 : .26;
        x.fillText(tok, cx, y); x.globalAlpha = 1; cx += ww + sp;
      }
      y += f.lh;
    }
  }
  // ---- the three zones: fixed places, each in its own style; a card takes the place of the zone it belongs to ----
  const Lr = { ...DEFAULT_LAYOUT, ...(P.layout || {}) }, gap = Lr.gap, W = box.w, Hh = box.bottom - box.top, key = tall ? "vertical" : "horizontal";
  const order = Object.entries(Lr.zones).sort((a, b) => a[1].rank - b[1].rank).map(([k]) => k);
  const total = Hh - gap * (order.length - 1); let y0 = box.top; const rect = {};
  for (const k of order) { const h = Math.round(total * Lr.zones[k].share[key]); rect[k] = { x: box.x, y: y0, w: W, h }; y0 += h + gap; }
  const rows = P.three ? zonesAt(P.statements, t) : {};
  const sizes = Object.fromEntries(order.map((k, n) => [k, n ? Math.min(Lr.zones[k].size, Lr.zones[order[n - 1]].size - 4) : Lr.zones[k].size])); // a lower zone is never as big as a higher one
  const card = P.cards.find((c) => c.start <= t && t < c.end), cardZone = card && (Lr.cards[card.layout] ?? "background");
  const fade = card ? ease((t - card.start) / 0.5) * ease((card.end - t) / 0.4) : 0, k2 = S.conceptScale || 1, pad = 34;
  const blocks = (zone) => {
    const base = Math.round(sizes[zone] * k2);
    if (card && cardZone === zone) { const out = [];
      const kicker = card.layout === "source" && (card.outlet || hostOf(card.link)) ? [card.outlet || hostOf(card.link), card.date].filter(Boolean).join("  ·  ").toUpperCase() : LABEL[card.layout] ?? String(card.layout).toUpperCase();
      out.push({ text: kicker, role: "meta" }); if (card.term) out.push({ text: card.term, role: "head", w: 700 }); out.push({ text: "“" + card.show.text + "”", role: "quote" });
      const foot = hostOf(card.link) || (card.show.speaker ? `${who(card.show.speaker).label}, ${card.show.when === "later" ? "later in the conversation" : card.show.when === "earlier" ? "earlier in the conversation" : "just now"}  ·  ${fmt(card.show.t)}` : "");
      if (foot) out.push({ text: foot, role: "meta" }); return { out, base, card: true }; }
    const r = rows[zone]; if (!r) return null; const out = [];
    if (r.kicker) out.push({ text: r.kicker, role: "meta" }); out.push({ text: r.main, role: "head", w: zone === "says" ? 600 : 500 }); if (r.meta) out.push({ text: r.meta, role: "meta" });
    return { out, base };
  };
  const fitBlock = (b, w, h, min) => { // shrink until it fits; then cut the quote at a clause
    const sz = { head: 1, quote: .8, meta: .56 };
    for (let sc = 1; sc >= min / b.base - .001; sc -= .04) {
      let used = 0; const L = b.out.map((l) => { const fs = Math.max(14, Math.round(b.base * sz[l.role] * sc)); x.font = `${l.role === "meta" ? 500 : l.w ?? 500} ${fs}px ${l.role === "meta" ? MONO : F}`; const lines = wrap(x, l.text, w); used += lines.length * fs * 1.26 + 8; return { ...l, fs, lines }; });
      if (used <= h) return { L, used };
    }
    return null;
  };
  const placed = [];
  for (const k of order) {
    const b = blocks(k); if (!b) continue; const R = rect[k], zs = Lr.zones[k], isCard = !!b.card, tint = k === "says" ? color(rows.says?.who) : k === "means" ? ACC : TXT;
    let fitted = fitBlock(b, R.w - 2 * pad - 14, R.h - 2 * pad + 8, zs.min);
    let drop = 0; while (!fitted && b.out.length > 1) { const i = b.out.findIndex((l, n) => n && l.role === "meta"); if (i < 0) break; b.out.splice(i, 1); fitted = fitBlock(b, R.w - 2 * pad - 14, R.h - 2 * pad + 8, zs.min); }
    if (!fitted) { // last resort: cut the quote at a clause with …
      const q = b.out.find((l) => l.role !== "meta" && l.w !== 700) ?? b.out[0]; const ws = q.text.split(" ");
      while (!fitted && ws.length > 6) { ws.pop(); q.text = ws.join(" ").replace(/[,;:]$/, "") + "…”"; fitted = fitBlock(b, R.w - 2 * pad - 14, R.h - 2 * pad + 8, zs.min); }
    }
    if (!fitted) continue;
    x.save(); if (isCard) { x.globalAlpha = fade; x.translate(0, (1 - ease((t - card.start) / 0.5)) * 14); }
    // each zone has its own look
    if (k === "says") { x.fillStyle = tint; x.fillRect(R.x, R.y + 8, 7, R.h - 16); }                                       // the figure: a bar in the speaker's colour, no box
    else if (k === "means") { x.fillStyle = "rgba(184,176,224,.10)"; x.beginPath(); x.roundRect(R.x, R.y, R.w, R.h, 22); x.fill(); x.fillStyle = ACC; x.fillRect(R.x, R.y + 14, 5, R.h - 28); } // the pattern: tinted, with a connector bar
    else { x.fillStyle = TXT; x.globalAlpha *= .05; x.beginPath(); x.roundRect(R.x, R.y, R.w, R.h, 22); x.fill(); x.globalAlpha /= .05; x.strokeStyle = TXT; x.globalAlpha *= .14; x.lineWidth = 2; x.setLineDash([2, 8]); x.beginPath(); x.roundRect(R.x, R.y, R.w, R.h, 22); x.stroke(); x.setLineDash([]); x.globalAlpha /= .14; } // the ground: quiet, dotted
    const tx = R.x + pad + (k === "background" ? 0 : 14);
    let yy = R.y + 14; x.letterSpacing = "3px"; x.font = `600 15px ${MONO}`; x.fillStyle = k === "means" ? ACC : TXT; x.globalAlpha *= k === "says" ? .75 : .6; x.fillText(zs.label, tx, yy); x.globalAlpha /= (k === "says" ? .75 : .6); x.letterSpacing = "0px";
    yy += 30 + Math.max(0, (R.h - 2 * pad + 8 - fitted.used) / (k === "says" ? 3 : 2)); // a little air above, so short text sits in the middle of its zone
    for (const l of fitted.L) {
      x.font = `${l.role === "meta" ? 500 : l.w ?? 500} ${l.fs}px ${l.role === "meta" ? MONO : F}`;
      x.fillStyle = l.role === "meta" ? TXT : k === "means" ? "#d6d0f2" : TXT; x.globalAlpha *= l.role === "meta" ? .55 : k === "background" ? .82 : 1;
      for (const line of l.lines) { x.fillText(line, tx, yy); placed.push({ zone: k, x: tx, y: yy, w: x.measureText(line).width, h: l.fs }); yy += l.fs * 1.26; }
      x.globalAlpha /= l.role === "meta" ? .55 : k === "background" ? .82 : 1; yy += 8;
    }
    x.restore();
  }
  drawStage.last = { placed, rect, W: CW, H: CH, margin: Lr.margin };
  x.restore();
}

/** The no-overlap rule, as a check: text boxes drawn by the last drawStage that touch each other, or sit outside the safe margin. */
export function layoutProblems() {
  const l = drawStage.last; if (!l) return [];
  const bad = [], b = l.placed, m = l.margin ?? 0;
  for (let i = 0; i < b.length; i++) {
    const a = b[i];
    if (a.x < m - 2 || a.x + a.w > l.W - m + 2 || a.y < 0 || a.y + a.h > l.H - 8) bad.push({ why: "outside the safe margin", zone: a.zone });
    for (let j = i + 1; j < b.length; j++) { const c = b[j]; if (a.x < c.x + c.w - 1 && c.x < a.x + a.w - 1 && a.y + a.h * .12 < c.y + c.h * .88 && c.y + c.h * .12 < a.y + a.h * .88 && !(Math.abs(a.y - c.y) < 1 && a.zone === c.zone && a.x !== c.x)) bad.push({ why: `${a.zone} text touches ${c.zone} text` }); }
  }
  return bad;
}
