// Run: ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron dictate-test.js  (needs macOS `say`)
// A spoken test phrase must come back with its key words; silence must come back empty.
const assert = require('assert'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dict-')), a = path.join(d, 't.aiff'), w = path.join(d, 't.wav');
execFileSync('say', ['-o', a, 'Refactor the session sidebar so the tests run.']); execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', a, w]);
const b = fs.readFileSync(w), n = (b.length - 44) >> 1, pcm = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + n * 2));
(async () => {
  const { transcribe } = require('./dictate'), t0 = Date.now(), out = await transcribe(Float32Array.from(pcm, v => v / 32768)), ms = Date.now() - t0;
  assert(/session sidebar/i.test(out), 'transcript wrong: ' + out);
  assert.strictEqual(await transcribe(new Float32Array(16000)), '', 'silence should give empty text');
  const { clean } = require('./dictate');
  assert.strictEqual(clean('um so the the cloud code uh thing, hmm works'), 'So the Claude Code thing, works');
  console.log('OK:', JSON.stringify(out), ms + ' ms (incl. model load)');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
