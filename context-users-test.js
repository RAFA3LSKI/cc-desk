// node context-users-test.js — the Enhance context on setups unlike the author's, plus the faults found on a real 6,000-note vault.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const context = require('./context');
const made = [];
const user = files => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'u-')); made.push(home);
  for (const [f, s] of Object.entries(files)) { const p = path.join(home, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof s === 'function' ? s(home) : s); }
  return home;
};
const OBS = 'Library/Application Support/obsidian/obsidian.json', mem = d => '.claude/projects/' + d.replace(/[^a-zA-Z0-9]/g, '-') + '/memory';
const run = (home, draft, o = {}) => context(draft, { home, cwd: home, chat: () => [], ...o });
const tests = {
  'brand new user: nothing on disk'() { assert.strictEqual(run(user({}), 'build me a website'), ''); },
  'no Obsidian, a project with only AGENTS.md and README.md'() {
    const h = user({ 'shop/AGENTS.md': 'AGENTS-RULE', 'shop/README.md': 'README-FACT a bakery site' });
    const out = run(h, 'fix the checkout page', { cwd: path.join(h, 'shop') });
    assert(out.includes('AGENTS-RULE') && out.includes('README-FACT'), out);
  },
  'working in a subfolder: memory of the project root is found'() {
    const h = user({}), root = path.join(h, 'app');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true }); fs.mkdirSync(path.join(h, mem(root)), { recursive: true });
    fs.writeFileSync(path.join(h, mem(root), 'MEMORY.md'), 'ROOT-MEMORY');
    assert(run(h, 'fix the login', { cwd: path.join(root, 'src') }).includes('ROOT-MEMORY'));
  },
  'two vaults open: both searched, a closed one is not'() {
    const h = user({ 'a/Garden.md': 'tomato seedlings VAULT-A', 'b/Garden.md': 'tomato seedlings VAULT-B', 'c/Garden.md': 'tomato seedlings VAULT-C',
      [OBS]: h => JSON.stringify({ vaults: { a: { path: h + '/a', open: true }, b: { path: h + '/b', open: true }, c: { path: h + '/c' } } }) });
    const out = run(h, 'plan my tomato seedlings');
    assert(out.includes('VAULT-A') && out.includes('VAULT-B') && !out.includes('VAULT-C'), out);
  },
  'broken or missing vault list does not break the rest'() {
    for (const bad of ['not json', '{}', '{"vaults":{"x":{"path":"/nope","open":true}}}']) assert(run(user({ [OBS]: bad, '.claude/CLAUDE.md': 'KEEP' }), 'anything at all').includes('KEEP'), bad);
  },
  'file names, ids and links are not mistaken for keys'() {
    const keep = ['2026-12-03-brand-call-with-the-whole-team-notes', 'originSessionId 0e742d02-a294-462e-8931-cd990ce5360d', 'https://claude.ai/code/artifact/0e742d02-a294-462e-8931-cd990ce5360d', 'chat_cost_baseline_2026_11_24_measurements'];
    const out = run(user({ '.claude/CLAUDE.md': keep.join('\n') }), 'anything at all');
    for (const k of keep) assert(out.includes(k), 'wrongly redacted: ' + k + '\n' + out);
  },
  'real secrets are still removed'() {
    const secrets = ['sk-ant-api03-AbCd1234EfGh5678IjKl9012MnOp', 'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8', 'AIzaSyD4x8Qw2Er5Ty7Ui9Op1As3Df6Gh8Jk0Lz', 'Ab1'.repeat(9) + '.FILLER.' + 'cD2'.repeat(11), // bot-token shape, built here so no token-like text sits in the file
'a3f9c1e7b2d84f60a1c5e9b7d3f2a8c4', 'xoxb-1234567890-0987654321-AbCdEfGhIjKl'];
    const out = run(user({ '.claude/CLAUDE.md': secrets.map(s => 'use ' + s + ' here').join('\n') }), 'anything at all');
    for (const s of secrets) assert(!out.includes(s.slice(-14)), 'leaked ' + s + '\n' + out);
  },
  'old copies in archive and backup folders are left out'() {
    const h = user({ 'v/Roster.md': 'avatar roster LIVE', 'v/log/archive/Roster.md': 'avatar roster ARCHIVED', 'v/_backups-2026-11-02/Roster.md': 'avatar roster BACKUP', 'v/_Index.md': 'avatar roster INDEX-FILE',
      [OBS]: h => JSON.stringify({ vaults: { a: { path: h + '/v', open: true } } }) });
    const out = run(h, 'update the avatar roster');
    assert(out.includes('LIVE') && out.includes('INDEX-FILE') && !/ARCHIVED|BACKUP/.test(out), out);
  },
  'a vault too big to read in time: the newest notes are the ones read'() {
    const h = user({ 'v/a-old.md': 'kayak repair OLD-NOTE', 'v/z-new.md': 'kayak repair NEW-NOTE', [OBS]: h => JSON.stringify({ vaults: { a: { path: h + '/v', open: true } } }) });
    fs.utimesSync(path.join(h, 'v/a-old.md'), new Date(2020, 0, 1), new Date(2020, 0, 1));
    const out = run(h, 'kayak repair guide', { maxFiles: 1 });
    assert(out.includes('NEW-NOTE') && !out.includes('OLD-NOTE'), out);
  },
};
let bad = 0;
for (const [name, t] of Object.entries(tests)) { try { t(); console.log('PASS', name); } catch (e) { bad++; console.log('FAIL', name, '—', e.message.split('\n')[0].slice(0, 200)); } }
for (const h of made) fs.rmSync(h, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
