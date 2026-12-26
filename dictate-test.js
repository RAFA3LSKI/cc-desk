// Run: ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron dictate-test.js  (needs macOS `say`, Greek voice "Melina")
// Spoken English and Greek must come back right (language forced and auto), a 40 s clip must not lose its tail, silence must come back empty.
const assert = require('assert'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dict-'));
const pcm = (voice, text) => {
  const a = path.join(d, 't.aiff'), w = path.join(d, 't.wav'); execFileSync('say', [...(voice ? ['-v', voice] : []), '-o', a, text]); execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', a, w]);
  const b = fs.readFileSync(w), n = (b.length - 44) >> 1; return Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + n * 2)), v => v / 32768);
};
// Text cleanup cases: [heard, wanted]. All run, then one assert, so every broken case shows at once.
const CASES = [
  // repeated words: numbers and real doubles stay, stutters and loops go
  ['2 2 4', '2 2 4'], ['I had had enough.', 'I had had enough.'], ['that that is fine', 'That that is fine'], ['no no no', 'No no no'], ['very very good', 'Very very good'],
  ['σιγά σιγά, πολύ πολύ καλό', 'Σιγά σιγά, πολύ πολύ καλό'], ['very very very very good', 'Very good'], ['the the the end', 'The end'],
  // fillers
  ['uh-huh yes', 'Uh-huh yes'], ['we need to, uh, go', 'We need to go'], ['it works um.', 'It works.'], ['Hello. um, so it works.', 'Hello. So it works.'], ['Is it done? uh yes', 'Is it done? Yes'], ['Um, hello', 'Hello'], ['a 5 mm screw', 'A 5 mm screw'],
  // casing of the first word
  ['iPhone app is broken', 'iPhone app is broken'], ['npm install the package', 'npm install the package'], ['readme.md needs work', 'readme.md needs work'], ['~/claude-desk is busy', '~/claude-desk is busy'], ['git status first', 'git status first'],
  // dictionary and tool names
  ['the obsidian.md file in ~/κλοντ/notes', 'The obsidian.md file in ~/κλοντ/notes'], ['open obsidian.', 'Open Obsidian.'], ['push to git hub', 'Push to GitHub'], ['ask son it to build it', 'Ask Sonnet to build it'], ['the cloud is down', 'The cloud is down'],
  // hyphen after a two-word name, and a command name after a filler
  ['a cloud code-based app', 'A Claude Code-based app'], ['open obsidian-skills', 'Open obsidian-skills'], ['git push. um, npm test', 'git push. npm test'],
  // spoken commands, only when set off by punctuation
  ['Run the fix, new paragraph, then commit it.', 'Run the fix\n\nThen commit it.'], ['First point. New line. Second point.', 'First point.\nSecond point.'], ['Hello, new line', 'Hello\n'], ['Κάνε αυτό, νέα γραμμή, μετά το άλλο.', 'Κάνε αυτό\nΜετά το άλλο.'],
  ['Add a new line to the file.', 'Add a new line to the file.'], ['We launch a new line, of shoes.', 'We launch a new line, of shoes.'],
  ['First point. New line. New line. Second point.', 'First point.\n\nSecond point.'], ['Done. Um, uh, so it works.', 'Done. So it works.'], ['my son it\'s raining', 'My son it\'s raining'],
  // silence and noise inventions
  ['you', ''], ['You.', ''], ['Thanks for watching!', ''], ['Υπότιτλοι AUTHORWAVE', ''], ['Υποτιτλισμός AUTHORWAVE', ''], ['[BLANK_AUDIO]', ''], ['(music)', ''], ['*coughs*', ''], ['♪ ♪', ''], ['. . .', ''],
  ['Thank you.', 'Thank you.'], ['Are you there?', 'Are you there?'], ['(a) first (b) second', '(a) first (b) second'],
];
const textTests = async () => {
  const { clean, friendly } = require('./dictate');
  const bad = CASES.map(([i, want]) => [i, want, clean(i)]).filter(([, want, got]) => got !== want).map(([i, want, got]) => `${JSON.stringify(i)} -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`);
  // a failed model download reads as a sentence, not a stack message
  if (!friendly || !/internet/i.test(friendly(new Error('fetch failed')).message)) bad.push('friendly: network error not explained');
  if (!friendly || !/disk is full/i.test(friendly(new Error('ENOSPC: no space left on device')).message)) bad.push('friendly: full disk not explained');
  // your own word list and the Groq vocabulary hint: run in a throwaway HOME with a fake Groq, no network
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dict-home-')), realHome = process.env.HOME, realFetch = global.fetch; let hint = '';
  fs.writeFileSync(path.join(home, '.claude-desk.json'), JSON.stringify({ dictation: { engine: 'groq', groqKey: 'test', replace: { 'cash word': '$& $1', '': 'X' } } }));
  process.env.HOME = home; global.fetch = async (u, o) => { hint = o.body.get('prompt'); return { ok: true, json: async () => ({ text: 'the cash word' }) }; };
  try {
    const got = await require('./dictate').transcribe(Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 5) * 0.3), null, 'en');
    if (got !== 'The $& $1') bad.push('user dictionary: ' + JSON.stringify(got));
    const words = hint.split(', '); if (new Set(words).size !== words.length) bad.push('Groq hint repeats words: ' + hint);
  } finally { process.env.HOME = realHome; global.fetch = realFetch; }
  assert(!bad.length, `${bad.length} text problems\n` + bad.join('\n'));
};
(async () => {
  const { transcribe, clean } = require('./dictate');
  await textTests();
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
  let seed = 1; const noise = Float32Array.from({ length: 48000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1) * 0.05);
  assert.strictEqual(await transcribe(noise, null, 'auto'), '', 'noise should give empty text');
  console.log('OK:', JSON.stringify(o1), '| Greek ok (el + auto) | long clip ' + Math.round(long.length / 16000) + ' s ok |', Math.round((Date.now() - t0) / 1000) + ' s total incl. model load');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
