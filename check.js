// node check.js: fails if session reading breaks (e.g. Claude Code changes its file format).
if (process.env.CC_DESK_APP) process.exit(0); // set by the Update button: this dev check must not fail a finished update
const assert = require('assert'), S = require('./sessions');
(async () => {
  const { items: list, total } = S.list();
  assert(total >= list.length, 'total wrong');
  assert(list.length > 0, 'no sessions found');
  const titled = list.filter(s => !s.empty);
  assert(titled.length > list.length / 2, 'most sessions have no title, title parsing broke');
  assert(!titled.some(s => s.title.startsWith('<command-name>')), 'raw /clear titles leaking through');
  const live = S.live();
  assert(Object.keys(live.byId).length > 0, 'no live session found (this check runs inside one)');
  { // the first prompt past the 256 KB head still names the chat
    const fs = require('fs'), os = require('os'), path = require('path'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'check-'));
    const dir = path.join(home, '.claude/projects/p'), id = '77777777-7777-4777-8777-000000000001'; fs.mkdirSync(dir, { recursive: true });
    const row = (type, content) => JSON.stringify({ type, message: { content } }) + '\n', pad = row('assistant', 'x'.repeat(1000)).repeat(300);
    fs.writeFileSync(path.join(dir, id + '.jsonl'), pad + row('user', 'deep first prompt') + pad + row('user', 'a later prompt'));
    const got = require('child_process').execFileSync(process.execPath, ['-e', "const s=require('./sessions').list().items[0];process.stdout.write(JSON.stringify([s.title,s.empty]))"], { cwd: __dirname, env: { HOME: home } }).toString();
    fs.rmSync(home, { recursive: true, force: true });
    assert.strictEqual(got, '["deep first prompt",false]', 'first prompt past the head lost: ' + got);
  }
  await require('./usage').selfcheck();
  const u = await S.usage(titled[0].file);
  assert(u.turns > 0 && u.output > 0, 'usage parsing broke');
  console.log(`OK: ${list.length} sessions, ${titled.length} titled, live: ${Object.values(live.byId).map(v => v.status).join(',')}, newest usage ${u.turns} turns`);
  console.log(titled.slice(0, 8).map(s => '  ' + s.title).join('\n'));
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
