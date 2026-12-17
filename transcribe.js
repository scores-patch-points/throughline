// In-browser transcription: Whisper via transformers.js, in a worker. The audio never leaves the device;
// the model (about 200 MB) is fetched once and cached by the browser.
const WORKER = `
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6";
let asr = null;
onmessage = async ({ data: audio }) => {
  try {
    if (!asr) {
      const progress_callback = (p) => { if (p.status === "progress" && p.file?.endsWith(".onnx")) postMessage({ status: "Downloading the model… " + Math.round(p.progress) + "%" }); };
      const id = "onnx-community/whisper-base.en_timestamped";
      let gpu = null; try { gpu = await navigator.gpu?.requestAdapter(); } catch {}
      asr = await pipeline("automatic-speech-recognition", id, gpu
        ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, progress_callback }
        : { device: "wasm", dtype: "q8", progress_callback });
    }
    // Ten-minute-safe: transcribe in 28s windows, cut at the quietest point near each boundary.
    const sr = 16000, words = [];
    let start = 0;
    while (start < audio.length) {
      let end = Math.min(audio.length, start + 28 * sr);
      if (end < audio.length) {
        let best = end, quiet = Infinity;
        for (let c = end - 4 * sr; c < end; c += 800) {
          let e = 0; for (let k = c; k < c + 3200 && k < end; k++) e += audio[k] * audio[k];
          if (e < quiet) { quiet = e; best = c + 1600; }
        }
        end = best;
      }
      postMessage({ status: "Transcribing… " + Math.round(start / audio.length * 100) + "%" });
      const out = await asr(audio.subarray(start, end), { return_timestamps: "word" });
      for (const c of out.chunks || []) {
        const w = c.text.trim();
        if (!w) continue;
        const s = start / sr + c.timestamp[0], e = start / sr + (c.timestamp[1] ?? c.timestamp[0] + 0.3);
        words.push({ w, s: +s.toFixed(2), e: +e.toFixed(2), p: "Speaker 1" });
      }
      start = end;
    }
    postMessage({ words });
  } catch (err) { postMessage({ error: String(err?.message || err) }); }
};`;

export async function transcribe(file, onStatus) {
  onStatus("Reading the audio…");
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  let mono = buf.getChannelData(0);
  if (buf.numberOfChannels > 1) {
    mono = new Float32Array(mono);
    const r = buf.getChannelData(1);
    for (let i = 0; i < mono.length; i++) mono[i] = (mono[i] + r[i]) / 2;
  }
  const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  const worker = new Worker(url, { type: "module" });
  try {
    return await new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(new Error(e.message || "the transcriber could not start"));
      worker.onmessage = ({ data }) => {
        if (data.status) onStatus(data.status);
        else if (data.error) reject(new Error(data.error));
        else resolve(data.words);
      };
      worker.postMessage(mono);
    });
  } finally { worker.terminate(); URL.revokeObjectURL(url); }
}
