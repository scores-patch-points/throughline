// Draws one frame of the video at time t. Preview and export both call this, so what you see is what you get.
export const SIZES = { horizontal: [1920, 1080], vertical: [1080, 1920] };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function wrap(ctx, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// Largest size, from max down to min, at which text fits the box.
function fit(ctx, text, font, weight, w, h, max, min, lh = 1.25) {
  for (let size = max; ; size -= 2) {
    ctx.font = `${weight} ${size}px ${font}`;
    const lines = wrap(ctx, text, w);
    if (lines.length * size * lh <= h || size <= min) {
      const room = Math.max(1, Math.floor(h / (size * lh)));
      if (lines.length > room) { lines.length = room; lines[room - 1] = lines[room - 1].replace(/\W*$/, "") + "…"; }
      return { lines, size, lh: size * lh, height: lines.length * size * lh };
    }
  }
}

function lines(ctx, f, x, y) {
  ctx.textBaseline = "top";
  f.lines.forEach((l, i) => ctx.fillText(l, x, y + i * f.lh));
  return y + f.height;
}

function box(ctx, x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

const phraseCache = new WeakMap();
function phrasesOf(words) {
  if (phraseCache.has(words)) return phraseCache.get(words);
  const out = [];
  let cur = [];
  for (const w of words) {
    const last = cur[cur.length - 1];
    if (last && (w.p !== last.p || cur.length >= 16 || (/[.?!]["”']?$/.test(last.w) && cur.length >= 3) || (/,$/.test(last.w) && cur.length >= 10) || w.s - last.e > 1.5)) { out.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  phraseCache.set(words, out);
  return out;
}

function captions(ctx, t, P, R) {
  const ph = phrasesOf(P.words);
  let lo = 0, hi = ph.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ph[m][0].s <= t + 0.05) { k = m; lo = m + 1; } else hi = m - 1; }
  if (k < 0) return;
  const cur = ph[k], sp = P.speakers[cur[0].p] || { label: cur[0].p, color: P.style.text };
  const S = P.style, font = S.font;
  const max = (R.vertical ? 62 : 58) * S.captionScale;
  const text = cur.map((w) => w.w).join(" ");
  const f = fit(ctx, text, font, 600, R.w, R.h - 70, max, 28, 1.3);
  let y = R.y + (R.h - f.height - 58) / 2;
  ctx.textBaseline = "top";
  ctx.font = `500 24px ${S.mono}`;
  ctx.letterSpacing = "4px";
  ctx.fillStyle = sp.color;
  ctx.fillText(sp.label.toUpperCase(), R.x, y);
  ctx.letterSpacing = "0px";
  y += 58;
  ctx.font = `600 ${f.size}px ${font}`;
  let i = 0;
  const space = ctx.measureText(" ").width;
  for (const line of f.lines) {
    let x = R.x;
    for (const tok of line.split(" ")) {
      const w = cur[i++];
      const ww = ctx.measureText(tok).width;
      const live = w && t >= w.s - 0.03 && t < w.e + 0.05;
      if (live) box(ctx, x - 7, y - 2, ww + 14, f.size * 1.16, 9, sp.color);
      ctx.fillStyle = live ? S.bg : w && w.s <= t ? S.text : rgba(S.text, 0.28);
      ctx.fillText(tok, x, y);
      x += ww + space;
    }
    y += f.lh;
  }
}

function tag(ctx, P, name, x, y) {
  const sp = P.speakers[name] || { label: name, color: P.style.text };
  ctx.font = `500 22px ${P.style.mono}`;
  ctx.letterSpacing = "3px";
  ctx.fillStyle = sp.color;
  ctx.textBaseline = "top";
  ctx.fillText(sp.label.toUpperCase(), x, y);
  ctx.letterSpacing = "0px";
  return sp.color;
}

const colorOf = (P, name) => (P.speakers[name] || { color: P.style.accent }).color;

function node(ctx, P, text, x, y, w, h, c, filled, max) {
  box(ctx, x, y, w, h, 30, rgba(c, filled ? 0.22 : 0.08), c, 2.5);
  const f = fit(ctx, text || "…", P.style.font, 600, w - 84, h - 40, max, 24, 1.15);
  ctx.fillStyle = P.style.text;
  ctx.font = `600 ${f.size}px ${P.style.font}`;
  lines(ctx, f, x + 42, y + (h - f.height) / 2);
}

// who (bold) does (speaker color) what (bold), as one short line or two
function triple(ctx, P, q, x, y, w, h, c, max) {
  const parts = [[q.who, P.style.text], [q.does, c], [q.what, P.style.text]].filter((p) => p[0]);
  const words = parts.flatMap(([t, col]) => t.split(/\s+/).map((s) => [s, col]));
  const f = fit(ctx, words.map((p) => p[0]).join(" "), P.style.font, 600, w, h - 28, max, 17, 1.2);
  ctx.font = `600 ${f.size}px ${P.style.font}`;
  ctx.textBaseline = "top";
  const space = ctx.measureText(" ").width;
  let i = 0, yy = y + (h - f.height) / 2;
  for (const line of f.lines) {
    let xx = x;
    for (const tok of line.split(" ")) {
      ctx.fillStyle = words[Math.min(i++, words.length - 1)]?.[1] || P.style.text;
      ctx.fillText(tok, xx, yy);
      xx += ctx.measureText(tok).width + space;
    }
    yy += f.lh;
  }
}

const draws = {
  claim(ctx, sc, P, R, a) {
    const c = colorOf(P, sc.speaker), K = P.style.conceptScale;
    const parts = [sc.who, sc.what].filter(Boolean);
    const h = Math.min(230, R.h * 0.27), link = sc.what ? Math.min(190, R.h * 0.22) : 90;
    let y = R.y + (R.h - (parts.length * h + link)) / 2;
    node(ctx, P, sc.who, R.x, y, R.w, h, c, false, 70 * K);
    y += h;
    ctx.save();
    ctx.globalAlpha *= ease(a * 1.8 - 0.3);
    const cx = R.x + 70;
    ctx.strokeStyle = c; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx, y + link);
    if (sc.what) { ctx.moveTo(cx - 16, y + link - 20); ctx.lineTo(cx, y + link - 2); ctx.lineTo(cx + 16, y + link - 20); }
    ctx.stroke();
    const f = fit(ctx, sc.does, P.style.font, 500, R.w - 130, link - 16, 48 * K, 22);
    ctx.fillStyle = c; ctx.font = `500 ${f.size}px ${P.style.font}`;
    lines(ctx, f, cx + 46, y + (link - f.height) / 2);
    ctx.restore();
    if (sc.what) {
      ctx.save();
      ctx.globalAlpha *= ease(a * 2 - 0.8);
      node(ctx, P, sc.what, R.x, y + link, R.w, h, c, true, 70 * K);
      ctx.restore();
    }
  },
  number(ctx, sc, P, R, a) {
    const c = colorOf(P, sc.speaker), K = P.style.conceptScale;
    const n = fit(ctx, sc.number || "—", P.style.font, 700, R.w, R.h * 0.55, 330 * K, 70, 1.05);
    const sub = [sc.who, sc.does, sc.what].filter(Boolean).join(" ");
    const f = sub ? fit(ctx, sub, P.style.font, 500, R.w, R.h * 0.3, 54 * K, 24) : null;
    let y = R.y + (R.h - n.height - (f ? f.height + 40 : 0)) / 2 + (1 - a) * 30;
    ctx.fillStyle = c;
    ctx.font = `700 ${n.size}px ${P.style.font}`;
    y = lines(ctx, n, R.x, y) + 40;
    if (f) { ctx.fillStyle = P.style.text; ctx.font = `500 ${f.size}px ${P.style.font}`; lines(ctx, f, R.x, y); }
  },
  nest(ctx, sc, P, R, a) {
    const c = colorOf(P, sc.speaker), K = P.style.conceptScale, pad = 42, w = R.w;
    const outer = [sc.who, sc.does, sc.what].filter(Boolean).join(" ");
    const fo = fit(ctx, outer, P.style.font, 600, w - 2 * pad, R.h * 0.34, 64 * K, 26);
    const fi = fit(ctx, sc.inner || "…", P.style.font, 500, w - 4 * pad, R.h * 0.38, 56 * K, 22);
    const H = fo.height + fi.height + 5 * pad;
    let y = R.y + Math.max(0, (R.h - H) / 2);
    box(ctx, R.x, y, w, H, 34, rgba(c, 0.08), c);
    ctx.fillStyle = P.style.text;
    ctx.font = `600 ${fo.size}px ${P.style.font}`;
    y = lines(ctx, fo, R.x + pad, y + pad) + pad;
    ctx.globalAlpha *= ease(a * 1.6 - 0.5);
    box(ctx, R.x + pad, y, w - 2 * pad, fi.height + 2 * pad, 24, rgba(c, 0.24), c);
    ctx.fillStyle = P.style.text;
    ctx.font = `500 ${fi.size}px ${P.style.font}`;
    lines(ctx, fi, R.x + 2 * pad, y + pad);
  },
  split(ctx, sc, P, R, a) {
    let A = { ...sc }, B = sc.other || { who: "", does: "", what: "", speaker: sc.speaker, t: sc.t + 1 };
    if (B.t < A.t) [A, B] = [B, A];
    const gap = 40, h = (R.h - gap) / 2;
    [A, B].forEach((q, i) => {
      const y = R.y + i * (h + gap), c = colorOf(P, q.speaker);
      box(ctx, R.x, y, R.w, h, 28, rgba(c, 0.09), c);
      triple(ctx, P, q, R.x + 38, y, R.w - 76, h, c, 52 * P.style.conceptScale);
    });
  },
  chain(ctx, sc, P, R, a, history) {
    const items = [...history.filter((h) => h.layout === "chain" && h.t < sc.t).slice(-4), sc];
    const indent = R.vertical ? 30 : 42, gap = 30;
    const slot = Math.min(190, (R.h - (items.length - 1) * gap) / items.length);
    let y = R.y + Math.max(0, (R.h - items.length * slot - (items.length - 1) * gap) / 2);
    items.forEach((it, i) => {
      const last = i === items.length - 1, c = colorOf(P, it.speaker);
      const x = R.x + i * indent, w = R.w - (items.length - 1) * indent;
      ctx.save();
      ctx.globalAlpha *= last ? ease(a) : 0.5;
      if (i) {
        ctx.beginPath();
        ctx.moveTo(x - indent + 18, y - gap);
        ctx.arcTo(x - indent + 18, y + slot / 2, x, y + slot / 2, 14);
        ctx.lineTo(x, y + slot / 2);
        ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
      }
      box(ctx, x, y, w, slot, 20, rgba(c, last ? 0.17 : 0.07), c, last ? 2.5 : 1.5);
      triple(ctx, P, it, x + 28, y, w - 56, slot, c, 42 * P.style.conceptScale);
      ctx.restore();
      y += slot + gap;
    });
  },
  action(ctx, sc, P, R, a) {
    let y = R.y + R.h * 0.04;
    const h = fit(ctx, sc.text, P.style.font, 700, R.w, R.h * 0.22, 88 * P.style.conceptScale, 40, 1.12);
    ctx.fillStyle = P.style.text;
    ctx.font = `700 ${h.size}px ${P.style.font}`;
    y = lines(ctx, h, R.x, y) + 44;
    const items = sc.items || [];
    const room = (R.y + R.h - y - (sc.link ? 120 : 0)) / Math.max(1, items.length);
    for (const item of items) {
      const f = fit(ctx, item, P.style.font, 500, R.w - 58, room - 26, 38 * P.style.conceptScale, 19);
      ctx.font = `500 ${f.size}px ${P.style.mono}`;
      ctx.fillStyle = P.style.accent;
      ctx.textBaseline = "top";
      ctx.fillText("→", R.x, y);
      ctx.font = `500 ${f.size}px ${P.style.font}`;
      ctx.fillStyle = P.style.text;
      y = lines(ctx, f, R.x + 58, y) + 28;
    }
    if (sc.link) {
      const f = fit(ctx, sc.link, P.style.mono, 500, R.w - 60, 60, 36, 18);
      box(ctx, R.x, y + 10, R.w, 92, 16, rgba(P.style.accent, 0.15), P.style.accent);
      ctx.fillStyle = P.style.accent;
      ctx.font = `500 ${f.size}px ${P.style.mono}`;
      lines(ctx, f, R.x + 30, y + 10 + (92 - f.height) / 2);
    }
  },
};

export function regions(P) {
  const vertical = P.aspect === "vertical";
  const [W, H] = SIZES[P.aspect];
  if (vertical) return { W, H, vertical,
    concept: { x: 80, y: 260, w: W - 160, h: 960, vertical },
    caption: { x: 80, y: 1280, w: W - 160, h: 470, vertical } };
  const capW = Math.round((W - 96 * 2 - 90) * P.style.split);
  const conW = W - 96 * 2 - 90 - capW, left = P.style.captionSide === "left";
  return { W, H, vertical,
    caption: { x: left ? 96 : 96 + conW + 90, y: 150, w: capW, h: 800, vertical },
    concept: { x: left ? 96 + capW + 90 : 96, y: 140, w: conW, h: 830, vertical } };
}

export function draw(ctx, t, P, duration) {
  const { W, H, vertical, caption, concept } = regions(P);
  const S = P.style;
  if (ctx.canvas.width !== W || ctx.canvas.height !== H) { ctx.canvas.width = W; ctx.canvas.height = H; }
  ctx.globalAlpha = 1;
  ctx.fillStyle = S.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "left";

  const edge = vertical ? 80 : 96;
  ctx.textBaseline = "top";
  ctx.font = `500 24px ${S.mono}`;
  ctx.letterSpacing = "3px";
  ctx.fillStyle = S.accent;
  ctx.fillText(S.brand, edge, vertical ? 110 : 62);

  // legend
  if (S.legend) {
    const people = Object.values(P.speakers);
    ctx.font = `500 21px ${S.mono}`;
    ctx.letterSpacing = "1px";
    const widths = people.map((s) => ctx.measureText(s.label).width + 34);
    let x = vertical ? edge : W - edge - widths.reduce((a, b) => a + b, 0) - (people.length - 1) * 38;
    const y = vertical ? 176 : 62;
    people.forEach((s, i) => {
      ctx.beginPath(); ctx.arc(x + 9, y + 12, 9, 0, 7); ctx.fillStyle = s.color; ctx.fill();
      ctx.fillStyle = rgba(S.text, 0.75);
      ctx.fillText(s.label, x + 34, y);
      x += widths[i] + 38;
    });
  }
  ctx.letterSpacing = "0px";

  const scenes = P.scenes.filter((s) => s.on);
  let idx = -1;
  for (let i = 0; i < scenes.length; i++) { if (scenes[i].t <= t) idx = i; else break; }
  if (idx >= 0) {
    const sc = scenes[idx], a = (t - sc.t) / 0.7;
    ctx.save();
    ctx.globalAlpha = sc.layout === "chain" ? 1 : ease(a);
    (draws[sc.layout] || draws.claim)(ctx, sc, P, concept, clamp(a, 0, 1), scenes.slice(0, idx));
    ctx.restore();
  }

  captions(ctx, t, P, caption);

  const by = vertical ? H - 100 : H - 52;
  ctx.font = `400 20px ${S.mono}`;
  ctx.fillStyle = rgba(S.text, 0.38);
  ctx.textBaseline = "top";
  ctx.fillText(`${clock(t)} / ${clock(duration)}`, edge, by - 40);
  box(ctx, edge, by, W - 2 * edge, 4, 2, rgba(S.accent, 0.15));
  box(ctx, edge, by, Math.max(4, (W - 2 * edge) * clamp(t / (duration || 1), 0, 1)), 4, 2, S.accent);
}
