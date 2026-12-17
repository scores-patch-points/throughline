import { analyze, LAYOUTS, sentencesOf, loadReader } from "./engine.js";
import { draw } from "./render.js";
import { transcribe } from "./transcribe.js";
import { drawStage } from "./stage.js";
import { schedule, sourceCards } from "./timing.js";
import { readAll } from "./engine.js";
import { readConversation } from "./reading.js";

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, kids = []) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const PALETTE = ["#b8b0e0", "#7ab6a0", "#e0c898", "#d98f8f", "#8fb3d9", "#d9a6cf"];
// The theme is data. A white-label build swaps theme.json and nothing else.
const DEFAULT_STYLE = { brand: "", bg: "#101418", text: "#eef1f4", accent: "#8ab4f8", font: "Archivo, system-ui, sans-serif",
  mono: 'ui-monospace, "SF Mono", Menlo, monospace', legend: true, captionScale: 1, conceptScale: 1, split: 0.42, captionSide: "left" };

// cards: what the listener picked or you placed (null until a recording has been read by the listener); research: sources found for it; gfp: background / happening / meaning per sentence
const P = { words: [], speakers: {}, scenes: [], cards: null, research: [], statements: null, auto: false, layout: undefined, three: true, aspect: "horizontal", style: { ...DEFAULT_STYLE } };
let timed = null, sample = false;
function cardsNow() {
  if (!timed) timed = schedule([...P.cards, ...sourceCards(P.research, { includeUnapproved: !recording })], { words: P.words });
  return timed;
}
function paintFrame(t) {
  if (P.cards) drawStage(ctx, t, { ...P, cards: cardsNow() }); else draw(ctx, t, P, duration);
}
let theme = {};
const audio = new Audio();
audio.preload = "auto";
let file = null, duration = 0, recording = null, objectUrl = null;

const ctx = $("#view").getContext("2d");
const status = (msg) => { $("#status").textContent = msg; };
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const parseTime = (s) => String(s).trim().split(":").reduce((a, x) => a * 60 + (parseFloat(x) || 0), 0);

function frame() {
  const t = audio.currentTime || 0;
  paintFrame(t);
  if (document.activeElement !== $("#seek")) $("#seek").value = t;
  $("#time").textContent = `${fmt(t)} / ${fmt(duration)}`;
  $("#play").textContent = audio.paused ? "Play" : "Pause";
  const on = P.scenes.filter((s) => s.on && s.t <= t).at(-1);
  document.querySelectorAll("#scenes .card").forEach((c) => c.classList.toggle("now", c.dataset.id === on?.id));
  if (recording && (t >= recording.to || audio.ended)) recording.stop();
  requestAnimationFrame(frame);
}

// The project's audio: the original, and a cleaned version if one has been made. They are never mixed or overwritten.
let tracks = {}, activeTrack = "original";
function newAudio(name, src, blob = null) {
  tracks = { original: { name, src, blob } };
  activeTrack = "original";
  setAudio(src, blob);
  $("#cleanResult").replaceChildren(); $("#projectFiles").replaceChildren(); syncTracks();
}
function useTrack(role) {
  const tr = tracks[role];
  if (!tr || role === activeTrack || recording) return;
  const at = audio.currentTime, playing = !audio.paused;
  activeTrack = role;
  setAudio(tr.src, tr.blob);
  audio.addEventListener("loadedmetadata", () => { audio.currentTime = at; if (playing) audio.play(); }, { once: true });
  syncTracks();
}
function syncTracks() {
  $("#ab").hidden = !tracks.cleaned;
  document.querySelectorAll("#ab button").forEach((b) => b.classList.toggle("on", b.dataset.a === activeTrack));
}
async function blobOf(tr) {
  if (tr.blob) return tr.blob;
  const r = await fetch(tr.src);
  if (!r.ok) throw new Error(`couldn't read ${tr.name}`);
  return (tr.blob = await r.blob());
}
function setAudio(src, blob = null) {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = blob ? URL.createObjectURL(blob) : null;
  audio.src = objectUrl || src;
  audio.onloadedmetadata = () => {
    duration = audio.duration;
    $("#seek").max = duration;
    $("#to").value = fmt(duration);
  };
}

function ensureSpeakers() {
  const names = [...new Set(P.words.map((w) => w.p))];
  for (const n of names) P.speakers[n] ??= { label: n, color: (theme.speakers || PALETTE)[Object.keys(P.speakers).length % 6] };
}

let running = 0;
async function runEngine() {
  const mine = ++running;
  if (P.cards && !P.auto) { timed = null; renderScenes(); return status(""); }
  if (P.words.length) { // the reading runs here, in the browser: the three zones, from what has been said
    status("Reading the conversation…");
    const sents = await readAll(P.words, (x) => mine === running && status(`Reading the conversation… ${Math.round(x * 100)}%`));
    if (mine !== running) return;
    P.statements = readConversation(sents); P.auto = true; P.cards = (P.cards ?? []).filter((c) => c.by === "hand"); timed = null;
    renderScenes(); return status("");
  }
  status("Reading the conversation…");
  const res = await analyze(P.words, { density: +$("#density").value,
    onProgress: (x) => mine === running && status(`Reading the conversation… ${Math.round(x * 100)}%`) });
  if (mine !== running) return;
  // keep whatever a person already changed by hand
  const edited = new Map(P.scenes.filter((s) => s.edited).map((s) => [s.id, s]));
  const ids = new Set(res.scenes.map((s) => s.id));
  P.scenes = [...res.scenes.map((s) => edited.get(s.id) || s), ...[...edited.values()].filter((s) => !ids.has(s.id) && s.manual)].sort((a, b) => a.t - b.t);
  $("#summary").textContent = `${res.stats.sentences} sentences, ${res.stats.completeClaims} complete claims, ${P.scenes.length} concepts. About: ${res.topics.map((t) => t[0]).join(", ") || "nothing recurring yet"}.`;
  renderScenes();
  status("");
}

function load(words, read = null) {
  P.words = words;
  P.cards = read?.cards ?? null; P.research = read?.research ?? []; P.statements = read?.statements ?? null; P.layout = read?.layout; P.auto = false; timed = null; sample = !!read;
  P.speakers = {};
  P.scenes = [];
  ensureSpeakers();
  renderLines(); renderPeople();
  return runEngine();
}

/* ---------- cards ---------- */
const KINDS = [["background", "Background"], ["name card", "What's that?"], ["bring it back", "Earlier"], ["the chain", "This connects"], ["source", "Source"]];
async function saveCards() {
  timed = null;
  if (!sample) return;
  const r = await fetch("api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(P.cards) }).catch(() => null);
  status(r?.ok ? "" : "That change is on screen but couldn't be saved. Is the app running with node serve.mjs?");
}
function renderCards() {
  const approved = P.research.filter((r) => r.status === "approved").length, waiting = P.research.filter((r) => r.status === "found").length;
  const z = P.statements ? `${P.statements.says.length} lines for what’s happening, ${P.statements.means.length} for what it means, ${P.statements.background.length} for background. ` : "";
  $("#summary").textContent = `${z}${P.cards.length} cards, ${approved + waiting} sources${waiting ? ` (${waiting} waiting for your OK; they stay out of the export until then)` : ""}.`;
  const rows = [...P.cards.map((c) => ({ t: c.t, c })), ...P.research.filter((r) => r.status !== "dismissed").map((r) => ({ t: sourceCards([r], { includeUnapproved: true })[0]?.t ?? 0, r }))].sort((a, b) => a.t - b.t);
  $("#scenes").replaceChildren(...rows.map(({ t, c, r }) => {
    const card = el("div", { className: "card" });
    const jump = el("button", { className: "t", textContent: fmt(t), title: "Go to this moment" });
    jump.onclick = () => { const hit = cardsNow().find((x) => (c ? x.ref === c : x.rid === r.id)); audio.currentTime = (hit ? hit.start : t) + 0.7; };
    if (r) {
      const sc = sourceCards([r], { includeUnapproved: true })[0];
      const link = el("a", { href: sc?.link || "#", target: "_blank", rel: "noopener", textContent: "Read it ↗" }); link.style.color = "var(--accent)";
      const no = el("button", { textContent: "Not this" });
      const judge = async (st) => {
        const res = await fetch(`api/research?id=${r.id}&status=${st}`, { method: "POST" }).catch(() => null);
        if (!res?.ok) return status("Couldn't save that. Is the app running with node serve.mjs?");
        r.status = st; timed = null; renderCards();
      };
      no.onclick = () => judge("dismissed");
      const btns = [link];
      if (r.status !== "approved") { const ok = el("button", { className: "primary", textContent: "Approve" }); ok.onclick = () => judge("approved"); btns.push(ok); }
      btns.push(no);
      card.append(el("div", { className: "row" }, [jump, el("strong", { className: "grow", textContent: "Source: " + (sc?.term || "") })]),
        el("div", { textContent: sc ? "“" + sc.show.text + "”" : "" }), el("div", { className: "row" }, btns));
      return card;
    }
    const kind = el("select", { className: "grow" }, KINDS.map(([v, name]) => el("option", { value: v, textContent: name, selected: v === c.layout })));
    const del = el("button", { textContent: "Remove" });
    del.onclick = () => { P.cards = P.cards.filter((x) => x !== c); saveCards(); renderCards(); };
    kind.onchange = () => { c.layout = kind.value; c.by = "hand"; saveCards(); };
    const term = el("input", { type: "text", value: c.term, placeholder: "Headline" });
    term.oninput = () => { c.term = term.value; c.by = "hand"; timed = null; }; // on screen as you type
    term.onchange = saveCards;
    const text = el("textarea", { value: c.show.text, rows: 2 });
    text.oninput = () => { c.show = { ...c.show, text: text.value }; c.by = "hand"; timed = null; };
    text.onchange = saveCards;
    card.append(el("div", { className: "row" }, [jump, kind, del]), term, text);
    return card;
  }));
}

/* ---------- concepts (recordings the listener hasn't read yet) ---------- */
function renderScenes() {
  $("#density").parentElement.hidden = !!P.cards; $("#threeBox").hidden = !P.cards;
  if (P.cards) return renderCards();
  const box = $("#scenes");
  box.replaceChildren(...P.scenes.map((sc) => {
    const touch = () => { sc.edited = true; };
    const card = el("div", { className: "card" + (sc.on ? "" : " off") });
    card.dataset.id = sc.id;
    card.style.setProperty("--c", P.speakers[sc.speaker]?.color || P.style.accent);
    const show = el("input", { type: "checkbox", checked: sc.on, title: "Show this" });
    show.onchange = () => { sc.on = show.checked; touch(); card.classList.toggle("off", !sc.on); };
    const jump = el("button", { className: "t", textContent: fmt(sc.t), title: "Go to this moment" });
    jump.onclick = () => { audio.currentTime = sc.t + 0.9; };
    const layout = el("select", { className: "grow" },
      Object.entries(LAYOUTS).map(([v, name]) => el("option", { value: v, textContent: name + (v === sc.auto ? "  (auto)" : ""), selected: v === sc.layout })));
    layout.onchange = () => {
      sc.layout = layout.value; touch();
      if (sc.layout === "action") { sc.items ??= [sc.text]; sc.link ??= ""; }
      if (sc.layout === "split" && !sc.other) sc.other = { who: "", does: "", what: "", speaker: sc.speaker, t: sc.t + 1 };
      renderScenes(); audio.currentTime = sc.t + 0.9;
    };
    card.append(el("div", { className: "row" }, [show, jump, layout]));
    if (sc.why) card.append(el("div", { className: "why", textContent: "Picked because " + sc.why }));
    const field = (name, get, set) => {
      const t = el("textarea", { value: get() || "", rows: 2 });
      t.oninput = () => { set(t.value); touch(); };
      card.append(el("label", { className: "f" }, [name, t]));
    };
    const f = (name, key) => field(name, () => sc[key], (v) => { sc[key] = v; });
    const claim = () => { f("Who", "who"); f("Does", "does"); f("What", "what"); };
    if (sc.layout === "number") { f("Number", "number"); claim(); }
    else if (sc.layout === "nest") { claim(); f("Claim inside it", "inner"); }
    else if (sc.layout === "split") {
      claim();
      for (const [name, k] of [["Other side: who", "who"], ["Other side: does", "does"], ["Other side: what", "what"]]) field(name, () => sc.other?.[k], (v) => { sc.other[k] = v; });
    } else if (sc.layout === "action") {
      f("Headline", "text");
      field("Asks, one per line", () => (sc.items || []).join("\n"), (v) => { sc.items = v.split("\n").filter(Boolean); });
      f("Link (check it before you publish)", "link");
    } else claim();
    if (sc.source) card.append(el("div", { className: "why", textContent: "From: “" + sc.source + "”" }));
    return card;
  }));
}

$("#addScene").onclick = () => {
  const t = audio.currentTime;
  if (P.cards) {
    P.cards.push({ t: +t.toFixed(1), layout: "background", term: "New card", show: { text: "", t, speaker: "", when: "now" }, by: "hand" });
    P.cards.sort((a, b) => a.t - b.t);
    saveCards(); return renderCards();
  }
  const s = sentencesOf(P.words).filter((x) => x.s <= t + 0.1).at(-1);
  if (!s) return status("Load something first.");
  P.scenes.push({ id: "m" + Date.now(), t: s.s, speaker: s.p, layout: "claim", auto: null, why: "", on: true, edited: true, manual: true,
    who: "", does: "", what: "", inner: "", number: "", source: s.text, other: null });
  P.scenes.sort((a, b) => a.t - b.t);
  renderScenes();
};
$("#three").onchange = () => { P.three = $("#three").checked; };
$("#density").onchange = () => P.words.length && runEngine();

/* ---------- transcript ---------- */
function replaceSentence(old, text, speaker) {
  const i = P.words.findIndex((w) => w === old[0]);
  const toks = text.trim() ? text.trim().split(/\s+/) : [];
  let next;
  if (toks.length === old.length) next = old.map((w, k) => ({ ...w, w: toks[k], p: speaker }));
  else {
    const s = old[0].s, e = old[old.length - 1].e, total = toks.reduce((a, x) => a + x.length + 1, 0) || 1;
    let at = s;
    next = toks.map((x) => { const d = (e - s) * (x.length + 1) / total; const w = { w: x, s: +at.toFixed(2), e: +(at + d).toFixed(2), p: speaker }; at += d; return w; });
  }
  P.words = [...P.words.slice(0, i), ...next, ...P.words.slice(i + old.length)]; timed = null;
  return next;
}

function renderLines() {
  const groups = [];
  let k = 0;
  for (const s of sentencesOf(P.words)) {
    const n = s.text.split(" ").length;
    groups.push(P.words.slice(k, k + n));
    k += n;
  }
  $("#lines").replaceChildren(...groups.map((group) => {
    let words = group;
    const card = el("div", { className: "card" });
    const paint = () => card.style.setProperty("--c", P.speakers[words[0]?.p]?.color || P.style.accent);
    paint();
    const jump = el("button", { className: "t", textContent: fmt(words[0].s) });
    jump.onclick = () => { if (words.length) audio.currentTime = words[0].s; };
    const who = el("select", { className: "grow" }, Object.entries(P.speakers).map(([id, s]) => el("option", { value: id, textContent: s.label, selected: id === words[0].p })));
    const text = el("textarea", { value: words.map((w) => w.w).join(" "), rows: 1 });
    const commit = () => {
      if (!words.length) return;
      words = replaceSentence(words, text.value, who.value);
      if (!words.length) card.remove(); else paint();
    };
    who.onchange = commit;
    text.oninput = commit;
    card.append(el("div", { className: "row" }, [jump, who]), text);
    return card;
  }));
}

$("#rerun").onclick = async () => { if (!P.words.length) return status("Load something first."); await runEngine(); renderLines(); };
$("#addSpeaker").onclick = () => {
  const name = `Speaker ${Object.keys(P.speakers).length + 1}`;
  P.speakers[name] = { label: name, color: PALETTE[Object.keys(P.speakers).length % 6] };
  renderLines(); renderPeople();
};

/* ---------- look ---------- */
function renderPeople() {
  $("#people").replaceChildren(...Object.values(P.speakers).map((s) => {
    const color = el("input", { type: "color", value: s.color });
    color.oninput = () => { s.color = color.value; };
    color.onchange = () => { renderLines(); renderScenes(); };
    const name = el("input", { type: "text", value: s.label });
    name.oninput = () => { s.label = name.value; };
    name.onchange = renderLines;
    return el("div", { className: "row" }, [color, el("span", { className: "grow" }, [name])]);
  }));
}
function syncStyle() {
  document.querySelectorAll("[data-style]").forEach((i) => {
    const k = i.dataset.style;
    if (i.type === "checkbox") i.checked = P.style[k]; else i.value = P.style[k];
  });
  document.querySelectorAll("#aspect button").forEach((b) => b.classList.toggle("on", b.dataset.v === P.aspect));
}
document.querySelectorAll("[data-style]").forEach((i) => {
  i.oninput = () => { P.style[i.dataset.style] = i.type === "checkbox" ? i.checked : i.type === "range" ? +i.value : i.value; };
});
document.querySelectorAll("#aspect button").forEach((b) => { b.onclick = () => { if (recording) return; P.aspect = b.dataset.v; syncStyle(); }; });

/* ---------- source ---------- */
document.querySelectorAll("nav button").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("nav button, section").forEach((n) => n.classList.remove("on"));
    b.classList.add("on");
    $("#" + b.dataset.tab).classList.add("on");
  };
});

$("#demo").onclick = async () => {
  try {
    status("Loading the interview…");
    newAudio("interview.mp3", "demo/interview.mp3");
    file = null;
    const get = (f, or) => fetch("demo/" + f, { cache: "no-store" }).then((r) => (r.ok ? r.json() : or)).catch(() => or);
    const [words, saved, listener, research, statements, rules] = await Promise.all([get("words.json", null), get("cards.json", null), get("listener.json", null), get("research.json", []), get("statements.json", null), get("layout-rules.json", null)]);
    if (!words) throw new Error("the transcript is missing");
    const cards = saved ?? listener?.listeners?.[0]?.shown ?? null;
    await load(words, cards && { cards, research, statements, layout: rules });
    document.querySelector('[data-tab="concepts"]').click();
  } catch (e) { status("Couldn't load the sample: " + e.message); }
};

$("#audioFile").onchange = (e) => {
  file = e.target.files[0];
  if (!file) return;
  newAudio(file.name, null, file);
  $("#transcribe").disabled = false;
  status(`${file.name} is ready. Transcribe it, or add a transcript.`);
};

$("#transcribe").onclick = async () => {
  $("#transcribe").disabled = true;
  try {
    const words = await transcribe(file, status);
    if (!words.length) throw new Error("no speech was found in that file");
    await load(words);
    document.querySelector('[data-tab="transcript"]').click();
  } catch (e) { status("Transcription failed: " + e.message); }
  $("#transcribe").disabled = false;
};

export function parseTranscript(name, raw, total) {
  if (/\.json$/i.test(name)) return JSON.parse(raw);
  const blocks = [];
  const secs = (s) => parseTime(s.replace(",", "."));
  if (/\.(srt|vtt)$/i.test(name)) {
    for (const chunk of raw.replace(/\r/g, "").split(/\n\n+/)) {
      const m = chunk.match(/([\d:.,]+)\s*-->\s*([\d:.,]+)[^\n]*\n([\s\S]+)/);
      if (!m) continue;
      let text = m[3].replace(/\n/g, " "), p = "Speaker 1";
      const v = text.match(/^<v ([^>]+)>/) || text.match(/^([A-Z][\w .'-]{1,40}):\s/);
      if (v) { p = v[1]; text = text.slice(v[0].length); }
      blocks.push({ s: secs(m[1]), e: secs(m[2]), p, text: text.replace(/<[^>]+>/g, "") });
    }
  } else {
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+([^:]{1,60}):\s*(.+)/);
      if (m) blocks.push({ s: secs(m[1]), p: m[2].trim(), text: m[3] });
    }
    blocks.forEach((b, i) => { b.e = blocks[i + 1]?.s ?? Math.min(total || Infinity, b.s + b.text.split(/\s+/).length * 0.4); if (b.e <= b.s) b.e = b.s + 1; });
  }
  const words = [];
  for (const b of blocks) {
    const toks = b.text.trim().split(/\s+/).filter(Boolean), all = toks.reduce((a, x) => a + x.length + 1, 0);
    let at = b.s;
    for (const x of toks) { const d = (b.e - b.s) * (x.length + 1) / all; words.push({ w: x, s: +at.toFixed(2), e: +(at + d).toFixed(2), p: b.p }); at += d; }
  }
  return words;
}

$("#textFile").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const words = parseTranscript(f.name, await f.text(), duration);
    if (!Array.isArray(words) || !words.length || typeof words[0].w !== "string") throw new Error("I couldn't find timed lines in that file");
    await load(words);
    document.querySelector('[data-tab="concepts"]').click();
  } catch (err) { status("Couldn't use that transcript: " + err.message); }
};

const sha256 = async (blob) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");

$("#save").onclick = async () => {
  if (!P.words.length) return status("Load something first.");
  try {
    status("Preparing the project…");
    const files = [], out = [];
    for (const [role, tr] of Object.entries(tracks)) {
      const blob = await blobOf(tr);
      files.push({ role, name: tr.name, bytes: blob.size, sha256: await sha256(blob) });
      out.push({ name: tr.name, blob });
    }
    const project = { format: "conversation-video-project", version: 1, ...P, audio: { active: activeTrack, files } };
    out.unshift({ name: "project.json", blob: new Blob([JSON.stringify(project, null, 1)], { type: "application/json" }) });
    window.__lastProject = out;
    $("#projectFiles").replaceChildren(...out.map((f) => {
      const a = el("a", { download: f.name, href: URL.createObjectURL(f.blob), textContent: `↓ ${f.name}  (${f.blob.size > 1e6 ? (f.blob.size / 1e6).toFixed(1) + " MB" : Math.ceil(f.blob.size / 1e3) + " KB"})` });
      a.style.color = "var(--accent)";
      return a;
    }));
    status(files.length ? "Project is ready: the JSON, and each audio file on its own." : "Project is ready. There's no audio loaded, so it's just the JSON.");
  } catch (e) { status("Couldn't export the project: " + e.message); }
};

$("#openProject").onchange = async (e) => {
  try {
    const picked = [...e.target.files], doc = picked.find((f) => /\.json$/i.test(f.name));
    if (!doc) throw new Error("pick the project .json too");
    const p = JSON.parse(await doc.text());
    if (!Array.isArray(p.words)) throw new Error("that isn't a project file");
    const { audio: meta, format, version, ...rest } = p;
    const found = {}, missing = [];
    for (const want of meta?.files || []) {
      let hit = null;
      for (const f of picked) if (f !== doc && f.size === want.bytes && (await sha256(f)) === want.sha256) { hit = f; break; }
      if (hit) found[want.role] = { name: want.name, blob: hit }; else missing.push(want.name);
    }
    Object.assign(P, { cards: null, research: [], statements: null, three: true }, rest, { style: { ...DEFAULT_STYLE, ...p.style } });
    timed = null; sample = false; $("#three").checked = P.three;
    const role = found[meta?.active] ? meta.active : Object.keys(found)[0];
    tracks = found;
    if (role) { activeTrack = role; setAudio(null, found[role].blob); }
    syncTracks();
    renderLines(); renderScenes(); renderPeople(); syncStyle();
    status(missing.length ? `Project opened. Still need: ${missing.join(", ")}` : "Project opened.");
  } catch (err) { status("Couldn't open that: " + err.message); }
};

/* ---------- audio cleanup, through Slate on this computer ---------- */
fetch("api/slate").then((r) => (r.ok ? r.json() : { available: false })).catch(() => ({ available: false }))
  .then(({ available }) => { $("#cleanBox").hidden = !available; $("#cleanOff").hidden = available; });
document.querySelectorAll("#ab button").forEach((b) => { b.onclick = () => useTrack(b.dataset.a); });
const api = async (path, init) => {
  const r = await fetch(path, init), body = await r.json();
  if (!r.ok) throw new Error(body.error || r.statusText);
  return body;
};
$("#cleanCheck").onclick = async () => {
  const tr = tracks.original, box = $("#cleanResult");
  if (!tr) return status("Load some audio first.");
  $("#cleanCheck").disabled = true;
  box.replaceChildren(el("div", { className: "hint", textContent: "Listening…" }));
  try {
    const blob = await blobOf(tr);
    const r = await api(`api/clean/check?ext=${encodeURIComponent(tr.name.split(".").pop())}`, { method: "POST", body: blob });
    box.replaceChildren(el("strong", { textContent: r.heard }), el("div", { textContent: r.words }),
      ...(r.facts || []).map((f) => el("div", { className: "hint", textContent: "• " + f })),
      ...r.options.map((o) => {
        const b = el("button", { textContent: o.name + (o.recommended ? "  (recommended)" : "") + (o.steps.length ? `  · about ${o.estimate}` : "") });
        b.onclick = async () => {
          if (!o.steps.length) { useTrack("original"); return status("Leaving the audio as it is."); }
          box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
          const t0 = Date.now(), tick = setInterval(() => status(`Cleaning: ${o.name}… ${fmt((Date.now() - t0) / 1000)}`), 1000);
          try {
            const done = await api(`api/clean/apply?id=${r.id}&option=${o.n}`, { method: "POST" });
            clearInterval(tick);
            if (!done.changed) return status("Slate didn't change anything.");
            const res = await fetch(`api/clean/result?id=${done.id}`);
            if (!res.ok) throw new Error("couldn't fetch the cleaned audio");
            tracks.cleaned = { name: tr.name.replace(/\.[^.]+$/, "") + " - cleaned.wav", blob: await res.blob() };
            activeTrack = "original"; useTrack("cleaned");
            $("#projectFiles").replaceChildren();
            status("Done. Flip between Original and Cleaned to compare. Your original is untouched.");
          } catch (e) { status("Clean-up failed: " + e.message); }
          finally { clearInterval(tick); box.querySelectorAll("button").forEach((x) => { x.disabled = false; }); }
        };
        return b;
      }),
      el("div", { className: "hint", textContent: r.guarantee }));
  } catch (e) { box.replaceChildren(); status("Couldn't check the audio: " + e.message); }
  $("#cleanCheck").disabled = false;
};

/* ---------- transport + export ---------- */
$("#play").onclick = async () => {
  if (!audio.src) return status("Load something first.");
  if (actx && actx.state !== "running") await actx.resume(); // once an export has routed the sound through the audio engine, it has to be awake to be heard
  audio.paused ? audio.play() : audio.pause();
};
$("#seek").oninput = () => { audio.currentTime = +$("#seek").value; };
$("#useNow").onclick = () => { $("#from").value = fmt(audio.currentTime); };
$("#short").onclick = () => { $("#to").value = fmt(Math.min(duration, parseTime($("#from").value) + 75)); };

let actx = null, tap = null;
$("#render").onclick = async () => {
  if (!audio.src || !P.words.length) return status("Load something first.");
  const from = parseTime($("#from").value), to = Math.min(duration, parseTime($("#to").value) || duration);
  if (to <= from) return status("“To” has to be later than “From”.");
  if (!actx) {
    actx = new AudioContext();
    const src = actx.createMediaElementSource(audio);
    src.connect(actx.destination);
    tap = actx.createMediaStreamDestination();
    src.connect(tap);
  }
  await actx.resume();
  const type = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  audio.pause();
  audio.currentTime = from;
  await new Promise((r) => audio.addEventListener("seeked", r, { once: true }));
  recording = { to, stop() {} }; timed = null; // from here on, only approved sources are in the picture
  paintFrame(from);
  const stream = new MediaStream([...$("#view").captureStream(30).getVideoTracks(), ...tap.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
  const chunks = [];
  let cancelled = false;
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    $("#render").disabled = false; $("#cancel").hidden = true; timed = null;
    stream.getVideoTracks().forEach((t) => t.stop());
    if (cancelled) return status("Export cancelled.");
    const blob = new Blob(chunks, { type }), ext = type.includes("mp4") ? "mp4" : "webm";
    const a = el("a", { download: `video-${P.aspect}.${ext}`, href: URL.createObjectURL(blob), textContent: `Download video-${P.aspect}.${ext} (${(blob.size / 1e6).toFixed(1)} MB)` });
    a.style.color = "var(--accent)";
    $("#result").replaceChildren(a);
    window.__lastExport = blob;
    status("Done.");
  };
  recording = { to, stop() { recording = null; audio.pause(); if (rec.state !== "inactive") rec.stop(); } };
  $("#cancel").onclick = () => { cancelled = true; recording?.stop(); };
  $("#render").disabled = true; $("#cancel").hidden = false; $("#result").replaceChildren();
  status(`Recording ${fmt(to - from)}…`);
  rec.start(1000);
  await audio.play();
};

/* ---------- boot ---------- */
try {
  const r = await fetch("theme.json");
  if (r.ok) { theme = await r.json(); Object.assign(DEFAULT_STYLE, theme.style || {}); Object.assign(P.style, theme.style || {}); }
} catch {}
syncStyle();
requestAnimationFrame(frame);
loadReader().catch((e) => status("The reading engine didn't load: " + e.message));
// a sample is offered only if one is shipped next to the app
fetch("demo/words.json", { method: "HEAD" }).then((r) => { if (r.ok) { $("#demo").hidden = false; $("#demo").click(); } }).catch(() => {});
window.__app = { get actx() { return actx; }, P, audio, runEngine, parseTranscript };
