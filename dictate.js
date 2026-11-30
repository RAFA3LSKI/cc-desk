// Dictation engine: Whisper (base.en, ~80 MB) via transformers.js on onnxruntime-node. Runs on any Mac/PC, no compile, no key, offline.
// The model downloads once on first use into ~/.claude-desk-models. Audio in = Float32Array, 16 kHz mono.
const path = require('path'), os = require('os');
const MODEL = process.env.DESK_STT_MODEL || 'onnx-community/whisper-base.en'; // ponytail: whisper-small.en is ~2x slower and a bit more accurate; swap here if base mishears
const fs = require('fs');
// Spoken-text cleanup, instant and free (no model call): drops um/uh, collapses stutters ("the the"), then applies the dictionary.
// Dictionary = ~/.claude-desk.json "dictation": {"replace": {"heard": "wanted"}}; these built-ins are always on. ponytail: regex, not an LLM pass; add a Haiku rewrite only if this proves too crude.
const BUILTIN = { 'cloud code': 'Claude Code', 'clawed code': 'Claude Code', 'claude, code': 'Claude Code', 'cc desk': 'CC Desk', 'obsidian': 'Obsidian' };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function clean(text) {
  let user = {}; try { user = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude-desk.json'), 'utf8')).dictation.replace || {}; } catch {}
  let t = text.replace(/\b(?:u+m+|u+h+|e+r+m+|h+m+)\b[,.]?\s*/gi, '').replace(/\b(\w+)(\s+\1\b)+/gi, '$1').replace(/\s{2,}/g, ' ').trim();
  for (const [from, to] of Object.entries({ ...BUILTIN, ...user })) t = t.replace(new RegExp('\\b' + esc(from) + '\\b', 'gi'), to);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
exports.clean = clean;
let asr = null, onProgress = () => {};
async function load() {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = path.join(os.homedir(), '.claude-desk-models');
  return pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', progress_callback: p => onProgress(p) });
}
exports.transcribe = async (audio, progress) => {
  onProgress = progress || (() => {});
  let e = 0; for (let i = 0; i < audio.length; i++) e += audio[i] * audio[i];
  if (audio.length < 4800 || Math.sqrt(e / audio.length) < 0.003) return ''; // under 0.3 s or silent: Whisper would invent "you"/"Thank you"
  if (!asr) asr = load().catch(e => { asr = null; throw e; });
  const { text } = await (await asr)(audio);
  return clean(text.trim().replace(/^\[.*?\]$/, '')); // pure noise comes back as "[BLANK_AUDIO]"
};
