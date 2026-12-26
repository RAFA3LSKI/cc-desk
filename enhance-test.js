// node enhance-test.js — the Enhance pipeline with a fake claude: what each step is shown, and that the web step never sees private notes.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'enh-')), put = (f, s) => { const p = path.join(home, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
put('.claude/CLAUDE.md', 'PRIVATE-RULE');
put('Library/Application Support/obsidian/obsidian.json', JSON.stringify({ vaults: { a: { path: path.join(home, 'vault'), open: true } } }));
put('vault/Extinct animals.md', 'PRIVATE-NOTE deep research on extinct animals');
// fake shell: logs each call's args and stdin; the web step answers with research notes (or SKIP), the writer with a prompt.
const sh = put('fakesh', `#!/bin/sh
n=$(ls "$LOG" | wc -l | tr -d ' '); { echo "ARGS $* PWD $(pwd)"; echo "$DESK_ENHANCE_SYSTEM" | grep -E "^Today is|order stays|ADDED|never inside|notes marker|MY-WORD"; cat; } > "$LOG/$n"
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
  put('.claude-desk-words.md', 'MY-WORD: ship means push to the live site\n');
  let r = await run('do deep research on extinct animals', 'quick');
  assert(r.calls[0].includes('MY-WORD'), 'your own word list did not reach the writer');
  assert.deepStrictEqual(r.out, { text: 'FINAL-PROMPT', notes: '', questions: [] }); assert.strictEqual(r.calls.length, 1, 'quick is one call');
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
  assert.deepStrictEqual(r.out, { text: 'PROMPT BODY', notes: 'assumed X', questions: [] }, 'notes stay out of the sendable text');
  r = await run('a dressed marker', 'quick');
  assert.deepStrictEqual(r.out, { text: 'PROMPT BODY', notes: 'assumed Y', questions: [] }, 'a dressed-up marker still splits');
  assert(require('./enhance').split('Keep it.\nThe marker ===NOTES=== must be stripped.\nLast line.', 'd').text.endsWith('Last line.'), 'a marker quoted mid-sentence must not cut the rewrite');
  assert.strictEqual(require('./enhance').split('BODY\n=====NOTES=====\nx', 'd').notes, 'x', 'a longer marker still splits');
  // marker cut (review of 1c26d42, finding 1 and B): with the call's tagged marker, a quoted plain marker never cuts, and same-line notes still split
  const split = require('./enhance').split, M = '===NOTES-ab12cd===';
  for (const l of ['===NOTES=== goes on its own line after the prompt.', 'End with a line that is exactly ===NOTES===', '===NOTES===', '## Assumptions (edit before sending)']) {
    const o = split(`Do it.\n${l}\nLast line.\n${M}\nassumed X`, 'd', M);
    assert(o.text.endsWith('Last line.') && o.notes === 'assumed X', 'quoted marker cut the rewrite: ' + l);
  }
  assert.strictEqual(split(`B. ${M} assumed X`, 'd', M).notes, 'assumed X', 'same-line notes leaked into the prompt');
  assert.strictEqual(split('Split on ===NOTES=== here.\nLast line.', 'd', M).text, 'Split on ===NOTES=== here.\nLast line.', 'no notes at all: nothing cut');
  assert.strictEqual(split('B\n===NOTES===\nmid\n===NOTES===\nx', 'd', M).notes, 'x', 'tag dropped: the last own-line marker splits');
  const q = split(`B\n${M}\nassumed X\nASK: What do you see now?\n- ASK: What proves it works?\n**ASK:** What must not break?\nASK: a fourth?`, 'd', M);
  assert.deepStrictEqual([q.notes, q.questions], ['assumed X', ['What do you see now?', 'What proves it works?', 'What must not break?']]);
  put('.claude/state/enhance-answers.jsonl', JSON.stringify({ q: 'What proves it?', a: 'LOGGED-ANSWER' }) + '\n');
  r = await run('fix it', 'quick');
  assert(r.calls[0].includes('LOGGED-ANSWER') && r.calls[0].includes('The notes marker is ===NOTES-'), 'writer not shown earlier answers or the marker');
  await assert.rejects(run('only notes', 'quick'), /empty rewrite/, 'an empty rewrite keeps the draft');
  r = await run('/compact with notes', 'quick');
  assert.strictEqual(r.out.text, 'PROMPT BODY', 'a command stays first');
  for (const rule of ['An order stays an order', 'ADDED (not in my draft', 'never inside it']) assert(r.calls[0].includes(rule), 'writer not told: ' + rule);
  // GPT engine (Settings > Enhance engine): one codex call that gets the rules and the draft, nothing of the writer's own.
  const seen = path.join(home, 'codex-seen'), codex = put('fakecodex', `#!/bin/sh
{ echo "ARGS $*"; env; ls -A "$CODEX_HOME"; ls -l "$CODEX_HOME"; cat; } >> "${seen}"
[ -f "${home}/codex-fail" ] && { echo "boom: not allowed" >&2; exit 3; }
while [ $# -gt 0 ]; do [ "$1" = -o ] && printf 'GPT PROMPT\\n' > "$2"; shift; done
`);
  fs.chmodSync(codex, 0o755);
  put('.claude-desk.json', JSON.stringify({ enhanceEngine: 'gpt' })); put('.codex/auth.json', '{}'); put('.codex/AGENTS.md', 'PRIVATE-AGENTS');
  const gsh = put('gsh', `#!/bin/sh\ncase "$2" in *"claude -p"*) echo CLAUDE-CALLED >> "${seen}";; *) exec /bin/sh -c "$2";; esac\n`); fs.chmodSync(gsh, 0o755);
  const gpt = () => run('do deep research on extinct animals, mail me at a@b.com', 'deep', { env: { ...process.env, HOME: home, SHELL: gsh, DESK_CODEX: codex, OPENAI_API_KEY: 'PRIVATE-KEY' }, notes: true });
  r = await gpt();
  assert.strictEqual(r.out.text, 'GPT PROMPT'); 
  const got = fs.readFileSync(seen, 'utf8'); assert(!got.includes('CLAUDE-CALLED'), 'claude was called with the GPT engine');
  assert(got.includes('do deep research') && got.includes('An order stays an order'), 'codex gets the draft and the rules');
  assert(!/PRIVATE|LOGGED-ANSWER|a@b\.com/.test(got), 'codex saw private data:\n' + got.match(/.*(PRIVATE|LOGGED-ANSWER|a@b).*/)?.[0]);
  assert(/^CODEX_HOME=(?!.*enh-[^\/]*\/\.codex$).*enhance-gpt-/m.test(got), 'codex ran with the real codex home (AGENTS.md, config, memories)');
  assert(/auth\.json -> .*\.codex\/auth\.json/.test(got), 'auth.json is linked, never copied');
  for (const f of ['--sandbox read-only', '--disable shell_tool', '--disable unified_exec', '--disable apps', '--disable plugins', '--disable code_mode_host', '--disable multi_agent_v2', '--disable goals', '--disable sleep_tool', 'agents.enabled=false', 'web_search="disabled"', '--ephemeral']) assert(got.includes(f), 'codex call lacks ' + f);
  assert(r.out.notes.includes('[email]'), 'a redacted draft is not mentioned');
  const swap = put('swapcodex', `#!/bin/sh\nrm "$CODEX_HOME/auth.json"; echo REFRESHED > "$CODEX_HOME/auth.json"\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && echo ok > "$2"; shift; done\n`); fs.chmodSync(swap, 0o755);
  await run('x y', 'deep', { env: { ...process.env, HOME: home, SHELL: gsh, DESK_CODEX: swap } });
  assert.strictEqual(fs.readFileSync(path.join(home, '.codex/auth.json'), 'utf8'), 'REFRESHED\n', 'a refreshed login was deleted with the temp folder');
  put('codex-fail', ''); await assert.rejects(gpt(), /boom/, 'a failed codex call must reject so the box keeps the draft');
  const fresh = fs.mkdtempSync(path.join(home, 'new-'));
  assert.strictEqual(require('child_process').execFileSync(process.execPath, ['-e', "process.stdout.write(require('./settings').get().desk.enhanceEngine)"], { cwd: __dirname, env: { HOME: fresh } }).toString(), 'claude', 'default engine');
  // add-on switch: a missing, empty or {} settings.json can be switched on; broken JSON is refused and left alone
  for (const [name, text] of [['no .claude dir', null], ['empty file', ''], ['{}', '{}'], ['broken', '{oops']]) {
    const h = fs.mkdtempSync(path.join(home, 'set-')), f = path.join(h, '.claude/settings.json');
    if (text !== null) { fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, text); }
    const flip = on => require('child_process').execFileSync(process.execPath, ['-e', `require('./settings').set('desk.addon', ${on})`], { cwd: __dirname, env: { HOME: h }, stdio: 'pipe' });
    if (name === 'broken') {
      assert.throws(() => flip(true), /unreadable/, 'broken settings.json must be refused');
      assert.strictEqual(fs.readFileSync(f, 'utf8'), text, 'broken settings.json was changed');
      assert(!fs.existsSync(path.join(h, '.claude-desk.json')), 'switch saved although the hooks were not');
      continue;
    }
    for (const on of [true, false, true]) flip(on);
    assert(/addon\/nudge\.py/.test(fs.readFileSync(f, 'utf8')), 'add-on hooks missing: ' + name);
  }
  fs.rmSync(home, { recursive: true, force: true });
  console.log('ENHANCE OK');
})().catch(e => { console.error(e.message); process.exit(1); });
