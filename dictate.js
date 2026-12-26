// Dictation engine. Local: Whisper small (multilingual, English + Greek + 90 more) via transformers.js on onnxruntime-node. Runs on any Mac/PC, no compile, no key, offline.
// Optional: Groq whisper-large-v3-turbo (best accuracy, ~1 s) when ~/.claude-desk.json has dictation.engine = "groq" and a key (dictation.groqKey or env GROQ_API_KEY); falls back to local if the call fails.
// The local model downloads once on first use into ~/.claude-desk-models. Audio in = Float32Array, 16 kHz mono.
const path = require('path'), os = require('os'), fs = require('fs');
const MODEL = process.env.DESK_STT_MODEL || 'onnx-community/whisper-small'; // ponytail: large-v3-turbo is the most accurate local model but took ~8 s per 9 s clip on CPU, too slow; use the Groq engine for that.
const LANGS = { auto: null, en: 'english', el: 'greek' };
const cfg = () => { try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude-desk.json'), 'utf8')).dictation || {}; } catch { return {}; } };

// Spoken-text cleanup, instant and free (no model call): drops um/uh/εεε, collapses stutters ("the the", "και και"), then applies the dictionary.
// Real doubles and numbers are never collapsed. Saying "new line" or "new paragraph" between pauses breaks the line.
// Dictionary = ~/.claude-desk.json "dictation": {"replace": {"heard": "wanted"}}; the built-ins are always on. ponytail: regex, not an LLM pass; add a rewrite pass only if this proves too crude.
// Unicode-aware on purpose: JS \b and \w only know ASCII, so Greek words need \p{L} lookarounds.
const BUILTIN = { 'git hub': 'GitHub', 'son it to': 'Sonnet to', 'cloud code': 'Claude Code', 'clawed code': 'Claude Code', 'claude, code': 'Claude Code', 'cc desk': 'CC Desk', 'obsidian': 'Obsidian', 'κλοντ κοντ': 'Claude Code', 'κλοντ': 'Claude' };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const W = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])';
// A filler with the comma before it and the punctuation after it, so removing it leaves no stray mark. The hyphen guard keeps "uh-huh" whole.
const FILLER = /(,?)[ \t]*(?<![\p{L}\p{N}-])(?:u+m+|u+h+|e+r+m+|h+m+|ε{2,}|εμ+|α{3,}|μ{2,}|χμ+)(?![\p{L}\p{N}-])(?:[ \t]*([,.!?…;]))?[ \t]*/giu;
const STUTTER = new RegExp(W + '([\\p{L}\\p{N}]+)(?:\\s+\\1' + E + ')+', 'giu');
const DOUBLES = new Set(['had', 'that', 'no', 'very', 'really', 'bye', 'σιγά', 'πολύ', 'λίγο', 'ναι', 'όχι']); // said twice or three times on purpose
// Whisper invents these from noise. Only when they are the whole result. ponytail: "Thank you." stays because people do say it.
const INVENTED = /^(?:(?:you|thanks for watching|thank you for watching|(?:υπότιτλοι|υποτιτλισμός) authorwave)[.!]*|(?:\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪\s.,…!?-])+)$/iu;
const BREAK = 'new line|new paragraph|νέα γραμμή|νέα παράγραφος';
const COMMAND = new RegExp('(^|[.,!?;:…])\\s*((?:(?:' + BREAK + ')(?:[.,!?;:…]+\\s*|$))+)', 'giu'); // only when set off by punctuation, so "add a new line to the file" stays
const asTyped = /^(?:\S*(?:\p{Ll}\p{Lu}|[/~_]|\.\p{L})|(?:npm|npx|git|sudo|brew|pip|cd)(?!\S))/u; // iPhone, paths, file names, commands: no capital
const cap = l => asTyped.test(l) ? l : l.charAt(0).toUpperCase() + l.slice(1);
function clean(text) {
  const user = cfg().replace || {};
  let t = text.replace(FILLER, (m, comma, end, at, all) => {
    const before = all.slice(0, at).trimEnd(), starts = /[.!?…]$/.test(before);
    if (end && '.!?…'.includes(end) && before && !starts) return end + ' \x01';
    if (end) return starts ? ' \x01' : ' ';
    return (comma ? ', ' : ' ') + (starts ? '\x01' : '');
  }).replace(/\x01(\s*)(\p{Ll}[^\s\x01]*)/gu, (m, gap, w) => gap + cap(w)).replace(/\x01/g, '');
  t = t.replace(STUTTER, (m, word) => /^\p{N}+$/u.test(word) || (DOUBLES.has(word.toLowerCase()) && m.split(/\s+/).length < 4) ? m : word).replace(/\s{2,}/g, ' ').trim();
  for (const [from, to] of Object.entries({ ...BUILTIN, ...user })) if (from) t = t.replace(new RegExp('(?<![\\p{L}\\p{N}/~_.-])' + esc(from) + '(?![\\p{L}\\p{N}/_' + (/\s/.test(from) ? '' : '-') + ']|\\.[\\p{L}\\p{N}])', 'giu'), () => to);
  t = t.replace(/(.{8,}?)(?:\s*\1){3,}/giu, '$1'); // Whisper sometimes loops one phrase until its token limit; nobody dictates the same phrase 4+ times in a row
  if (INVENTED.test(t)) return '';
  t = t.replace(COMMAND, (m, before, run) => (before === ',' || before === ':' ? '' : before) + run.match(new RegExp(BREAK, 'giu')).map(c => /paragraph|παράγραφος/i.test(c) ? '\n\n' : '\n').join(''));
  return t.split('\n').map(cap).join('\n');
}
exports.clean = clean;

// Trim leading/trailing silence and lift quiet recordings: Whisper drops words from quiet or padded audio. null = silent.
function prep(a) {
  const win = 800, n = Math.floor(a.length / win), rms = i => { let e = 0; for (let k = i * win; k < (i + 1) * win; k++) e += a[k] * a[k]; return Math.sqrt(e / win); };
  let lo = 0, hi = n - 1; while (lo < n && rms(lo) < 0.004) lo++; while (hi > lo && rms(hi) < 0.004) hi--;
  if (lo >= n || (hi - lo + 1) * win < 4800) return null; // under 0.3 s of sound
  const out = a.slice(Math.max(0, (lo - 3) * win), Math.min(a.length, (hi + 4) * win));
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = Math.min(8, 0.9 / (peak || 1)); if (g > 1.2) for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

function wav(a) { // 16 kHz mono 16-bit WAV for the cloud API
  const b = Buffer.alloc(44 + a.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + a.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(a.length * 2, 40);
  for (let i = 0; i < a.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767))), 44 + i * 2);
  return b;
}
async function groq(a, lang, key) {
  const f = new FormData(); f.append('file', new Blob([wav(a)], { type: 'audio/wav' }), 'a.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('temperature', '0'); f.append('response_format', 'json');
  if (lang) f.append('language', lang === 'greek' ? 'el' : 'en');
  f.append('prompt', [...new Set(Object.values({ ...BUILTIN, ...(cfg().replace || {}) }))].join(', ')); // vocabulary hint: biases spelling of your names/terms
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: f, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Groq ' + r.status);
  return (await r.json()).text;
}

// What the mic button shows when the model will not load ("Dictation failed: ...").
const friendly = e => new Error(/ENOSPC/.test(e.message) ? 'the disk is full, so the speech model could not be saved. Free some space and try again.'
  : /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|network|Could not locate file/i.test(e.message) ? 'could not download the speech model. It needs internet the first time only; check the connection and try again.'
  : 'the speech model did not load (' + e.message + '). Try again.');
exports.friendly = friendly;

let asr = null, TF = null, onProgress = () => {};
async function load() {
  TF = await import('@huggingface/transformers'); const { pipeline, env } = TF;
  env.cacheDir = path.join(os.homedir(), '.claude-desk-models');
  return pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', progress_callback: p => onProgress(p) });
}
// transformers.js has no language detection (it silently assumes English and TRANSLATES Greek), so: one decoder step, compare the <|el|> and <|en|> logits. Only these two matter here.
async function detect(a) {
  const { processor, tokenizer, model } = await asr, id = t => tokenizer.convert_tokens_to_ids(t);
  const { input_features } = await processor(a), out = await model({ input_features, decoder_input_ids: new TF.Tensor('int64', BigInt64Array.from([BigInt(id('<|startoftranscript|>'))]), [1, 1]) });
  return out.logits.data[id('<|el|>')] > out.logits.data[id('<|en|>')] ? 'greek' : 'english';
}
// lang: 'auto' | 'en' | 'el'. Returns '' for silence.
exports.transcribe = async (audio, progress, lang = 'auto') => {
  onProgress = progress || (() => {});
  const a = prep(audio); if (!a) return ''; // silent: Whisper would invent "you"/"Thank you"
  const language = LANGS[lang] === undefined ? null : LANGS[lang], c = cfg(), key = c.groqKey || process.env.GROQ_API_KEY;
  let text;
  if (c.engine === 'groq' && key) try { text = await groq(a, language, key); } catch (e) { console.error('dictation: Groq failed, using local:', e.message); }
  if (text === undefined) {
    if (!asr) asr = load().catch(e => { asr = null; throw friendly(e); });
    const lng = language || await detect(a); // auto: pick Greek or English per recording
    // chunk_length_s/stride: without them anything past 30 s is silently cut off
    text = (await (await asr)(a, { task: 'transcribe', language: lng, chunk_length_s: 30, stride_length_s: 5 })).text;
  }
  return clean(text.trim()); // pure noise comes back as "[BLANK_AUDIO]" or "You"; clean() drops those
};
