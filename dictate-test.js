// Run: ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron dictate-test.js  (needs macOS `say`, Greek voice "Melina")
// Spoken English and Greek must come back right (language forced and auto), a 40 s clip must not lose its tail, silence must come back empty.
const assert = require('assert'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dict-'));
const pcm = (voice, text) => {
  const a = path.join(d, 't.aiff'), w = path.join(d, 't.wav'); execFileSync('say', [...(voice ? ['-v', voice] : []), '-o', a, text]); execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', a, w]);
  const b = fs.readFileSync(w), n = (b.length - 44) >> 1; return Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + n * 2)), v => v / 32768);
};
(async () => {
  const { transcribe, clean } = require('./dictate');
  assert.strictEqual(clean('um so the the cloud code uh thing, hmm works'), 'So the Claude Code thing, works');
  assert.strictEqual(clean('εεε θέλω να να δούμε το Κλοντ Κοντ'), 'Θέλω να δούμε το Claude Code', 'Greek filler / stutter / dictionary');
  const en = pcm(null, 'Refactor the session sidebar so the tests run.'), t0 = Date.now(), o1 = await transcribe(en, null, 'en');
  assert(/session sidebar/i.test(o1), 'English wrong: ' + o1);
  const el = pcm('Melina', 'Θέλω να προσθέσουμε μια νέα λειτουργία στην εφαρμογή, ώστε να γράφει ό,τι λέω στα ελληνικά.');
  for (const l of ['el', 'auto']) { const o = await transcribe(el, null, l); assert(/λειτουργία/.test(o) && /ελληνικά/.test(o), `Greek (${l}) wrong: ` + o); }
  const S = ['Refactor the session sidebar so the tests run.', 'Then update the changelog with the new dictation feature.', 'Please rename the settings page to preferences.', 'After that deploy the helper to the staging server.',
    'The usage chart should show cost per day in euros.', 'Add a keyboard shortcut for splitting the window vertically.', 'Finally write a summary of everything that changed today.', 'And remind me to review the pull request tomorrow morning.'];
  const parts = S.map(s => pcm(null, s)), gap = 24000, long = new Float32Array(parts.reduce((n, p) => n + p.length + gap, 0)); let at = 0; for (const p of parts) { long.set(p, at); at += p.length + gap; } // 40+ s: needs chunking
  const ol = await transcribe(long, null, 'en'), keys = ['sidebar', 'changelog', 'preferences', 'staging', 'euros', 'vertically', 'summary', 'request'], miss = keys.filter(k => !new RegExp(k, 'i').test(ol));
  assert(long.length / 16000 > 31, 'test clip must be over 30 s'); assert(!miss.length, `long clip lost: ${miss} :: ` + ol.slice(-120));
  assert(ol.length < S.join(' ').length * 1.3, 'long clip looped: ' + ol.length + ' chars');
  assert.strictEqual(await transcribe(new Float32Array(16000), null, 'auto'), '', 'silence should give empty text');
  console.log('OK:', JSON.stringify(o1), '| Greek ok (el + auto) | long clip ' + Math.round(long.length / 16000) + ' s ok |', Math.round((Date.now() - t0) / 1000) + ' s total incl. model load');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
