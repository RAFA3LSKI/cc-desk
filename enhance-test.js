// node enhance-test.js — the Enhance pipeline with a fake claude: what each step is shown, and that the web step never sees private notes.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'enh-')), put = (f, s) => { const p = path.join(home, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
put('.claude/CLAUDE.md', 'PRIVATE-RULE');
put('Library/Application Support/obsidian/obsidian.json', JSON.stringify({ vaults: { a: { path: path.join(home, 'vault'), open: true } } }));
put('vault/Extinct animals.md', 'PRIVATE-NOTE deep research on extinct animals');
// fake shell: logs each call's args and stdin; the web step answers with research notes (or SKIP), the writer with a prompt.
const sh = put('fakesh', `#!/bin/sh
n=$(ls "$LOG" | wc -l | tr -d ' '); { echo "ARGS $* PWD $(pwd)"; echo "$DESK_ENHANCE_SYSTEM" | grep -E "^Today is|order stays|ADDED|never inside"; cat; } > "$LOG/$n"
if grep -q 'only notes' "$LOG/$n" && ! grep -q WebSearch "$LOG/$n"; then printf '===NOTES===\\nx\\n'; elif grep -q 'dressed marker' "$LOG/$n" && ! grep -q WebSearch "$LOG/$n"; then printf 'PROMPT BODY\\n**=== notes ===**\\nassumed Y\\n'; elif grep -q 'with notes' "$LOG/$n" && ! grep -q WebSearch "$LOG/$n"; then printf 'PROMPT BODY\\n===NOTES===\\nassumed X\\n'; elif grep -q WebSearch "$LOG/$n"; then if grep -q 'yes do it' "$LOG/$n"; then echo SKIP; else echo RESEARCH-NOTES; fi; else echo FINAL-PROMPT; fi
`);
fs.chmodSync(sh, 0o755);
const enhance = require('./enhance');
const run = async (draft, mode, extra) => {
  const LOG = fs.mkdtempSync(path.join(home, 'log-'));
  const out = await enhance(draft, { env: { ...process.env, HOME: home, SHELL: sh, LOG }, cwd: home, mode, ...extra, sessionId: 'x', chat: () => [{ k: 'user', text: 'PRIVATE-CHAT extinct animals' }] });
  return { out, calls: fs.readdirSync(LOG).sort().map(f => fs.readFileSync(path.join(LOG, f), 'utf8')) };
};
(async () => {
  let r = await run('do deep research on extinct animals', 'quick');
  assert.deepStrictEqual(r.out, { text: '[enhanced]\nFINAL-PROMPT', notes: '' }); assert.strictEqual(r.calls.length, 1, 'quick is one call');
  for (const w of ['PRIVATE-RULE', 'PRIVATE-NOTE', 'PRIVATE-CHAT', 'do deep research']) assert(r.calls[0].includes(w), 'writer missing ' + w);
  assert(!r.calls[0].includes('WebSearch'), 'quick has no web tools');
  r = await run('do deep research on extinct animals, mail me at a@b.com', 'deep');
  assert.strictEqual(r.calls.length, 2, 'deep is search then write'); const [web, write] = r.calls;
  assert(web.includes('WebSearch') && web.includes('do deep research'), 'web step gets the draft');
  assert(!/PRIVATE|a@b\.com/.test(web), 'web step saw private data:\n' + web);
  assert(!web.split('\n')[0].includes('WebFetch'), 'web step must not open arbitrary addresses: claude -p puts the account email in its context');
  assert(!web.includes('PWD ' + fs.realpathSync(home) + '\n'), 'web step must not run in the home folder');
  assert(write.includes('RESEARCH-NOTES') && write.includes('PRIVATE-NOTE') && !write.includes('WebSearch'), 'writer gets research + context, no web tools');
  r = await run('yes do it', 'deep');
  assert(!r.calls[1].includes('<web_research>'), 'SKIP is not passed on as research');
  r = await run('do deep research on extinct animals', 'quick', { notes: false });
  assert(r.calls[0].includes('PRIVATE-RULE') && !r.calls[0].includes('PRIVATE-NOTE'), 'notes switch off still sends notes');
  assert(r.calls[0].includes('Today is ' + new Date().toISOString().slice(0, 10)), 'writer is told the date');
  r = await run('plan it with notes', 'quick');
  assert.deepStrictEqual(r.out, { text: '[enhanced]\nPROMPT BODY', notes: 'assumed X' }, 'notes stay out of the sendable text');
  r = await run('a dressed marker', 'quick');
  assert.deepStrictEqual(r.out, { text: '[enhanced]\nPROMPT BODY', notes: 'assumed Y' }, 'a dressed-up marker still splits');
  assert.strictEqual(require('./enhance').split('[chat: X]\n[enhanced]\nBODY', 'd').text, '[chat: X]\n[enhanced]\nBODY', 'enhancing twice keeps one stamp');
  await assert.rejects(run('only notes', 'quick'), /empty rewrite/, 'an empty rewrite keeps the draft');
  r = await run('/compact with notes', 'quick');
  assert.strictEqual(r.out.text, 'PROMPT BODY', 'a command stays first');
  for (const rule of ['An order stays an order', 'ADDED (not in my draft', 'never inside it']) assert(r.calls[0].includes(rule), 'writer not told: ' + rule);
  fs.rmSync(home, { recursive: true, force: true });
  console.log('ENHANCE OK');
})().catch(e => { console.error(e.message); process.exit(1); });
