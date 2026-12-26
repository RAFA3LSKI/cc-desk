// node update-test.js: the Update button end to end in a temp clone with a local remote. npm, claude, codesign are stubs; nothing real is touched.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), vm = require('vm');
const { execFileSync, execFile } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')), bin = path.join(tmp, 'bin'), remote = path.join(tmp, 'remote'), app = path.join(tmp, 'app'), home = path.join(tmp, 'home');
const put = (f, s, mode) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); if (mode) fs.chmodSync(f, mode); };
for (const s of ['claude', 'xcode-select', 'codesign']) put(path.join(bin, s), '#!/bin/sh\nexit 0\n', 0o755);
put(path.join(bin, 'shell'), '#!/bin/sh\nexec /bin/bash -c "$2"\n', 0o755); // stands in for the login shell, keeps our PATH
// stub npm ci: what a real one leaves behind, or a failure when $NPM_FAIL is set
put(path.join(bin, 'npm'), `#!/bin/sh
[ -z "$NPM_FAIL" ] || { echo "npm error code ENOTFOUND" >&2; echo "npm error network request to registry.npmjs.org failed" >&2; exit 1; }
E=node_modules/electron; mkdir -p $E/dist/Electron.app/Contents/MacOS node_modules/.bin
echo '{"version":"1.0.0"}' > $E/package.json; : > $E/install.js; : > $E/dist/Electron.app/Contents/Info.plist
printf '#!/bin/sh\\n' > $E/dist/Electron.app/Contents/MacOS/Electron; printf '#!/bin/sh\\n' > node_modules/.bin/electron-rebuild
chmod +x $E/dist/Electron.app/Contents/MacOS/Electron node_modules/.bin/electron-rebuild
`, 0o755);
put(path.join(app, 'Contents/Info.plist'), '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleVersion</key><string>1.0.0</string></dict></plist>');
fs.mkdirSync(home);
const env = { PATH: bin + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin', HOME: home, SHELL: path.join(bin, 'shell'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { env }).toString();
for (const f of ['install.sh', 'check.js']) put(path.join(remote, f), fs.readFileSync(path.join(__dirname, f)), 0o755);
put(path.join(remote, '.gitignore'), 'node_modules\n');
git(tmp, 'init', '-q', '-b', 'main', remote); git(remote, 'add', '.'); git(remote, 'commit', '-qm', 'one');
const clone = path.join(tmp, 'clone'); git(tmp, 'clone', '-q', remote, clone);
const release = n => { put(path.join(remote, n), n); git(remote, 'add', n); git(remote, 'commit', '-qm', n); };

// main.js's own update code, run against the clone
const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const src = main.slice(main.indexOf('const git = (args, cb)'), main.indexOf('setTimeout(checkUpdate')) + main.slice(main.indexOf("ipcMain.handle('doUpdate'"), main.indexOf('// Connections ='));
function run(extra = {}) {
  const got = { sent: null, relaunched: false }; let doUpdate;
  const ctx = vm.createContext({ require, __dirname: clone, SMOKE: false, live: new Map(), quitOK: false, dialog: {},
    process: { env: { ...env, ...extra } }, execFile: (f, a, o, cb) => execFile(f, a, { env, ...o }, cb),
    win: { isDestroyed: () => false, webContents: { send: (c, n) => { got.sent = n; } } },
    app: { getPath: () => '/no/bundle', // the bundle comes from CC_DESK_APP in env
      relaunch: () => { got.relaunched = true; }, exit: () => got.done() },
    ipcMain: { handle: (n, f) => { doUpdate = f; } } });
  vm.runInContext(src, ctx);
  return {
    check: () => new Promise(res => { got.sent = null; vm.runInContext('checkUpdate()', ctx); setTimeout(() => res(got.sent), 2500); }),
    update: () => new Promise((res, rej) => { got.done = () => res('restarted'); doUpdate().then(res, rej); }),
  };
}
(async () => {
  const ok = run({ CC_DESK_APP: app }), offline = run({ CC_DESK_APP: app, NPM_FAIL: '1' }), pending = path.join(clone, '.git/cc-desk-pending');
  assert.strictEqual(await ok.check(), null, 'offered an update with nothing new');
  release('a'); assert.strictEqual(await ok.check(), 1, 'new commit not offered');
  const err = await offline.update();
  assert(/^failed: .*ENOTFOUND.*registry\.npmjs\.org/.test(err), 'error text not readable: ' + err);
  assert(fs.existsSync(pending), 'a failed install left no pending marker');
  assert.strictEqual(await ok.check(), 1, 'unfinished install not offered again (0 commits behind)');
  assert.strictEqual(await ok.update(), 'restarted', 'retry did not finish');
  assert(!fs.existsSync(pending), 'marker left after success');
  assert.strictEqual(await ok.check(), null, 'still offered after success');
  // local edit in the way: the pull fails with git's own words, nothing is half-installed
  release('b'); put(path.join(clone, 'b'), 'mine');
  const blocked = await ok.update();
  assert(/^failed: .*(overwritten|Aborting)/.test(blocked) && !fs.existsSync(pending), 'blocked pull: ' + blocked);
  fs.unlinkSync(path.join(clone, 'b')); assert.strictEqual(await ok.update(), 'restarted');
  // a private copy is never turned into the public edition: not offered, refused, nothing changed. A public copy still updates.
  const head = () => git(clone, 'rev-parse', 'HEAD'), h0 = head();
  release('PUBLIC'); assert.strictEqual(await ok.check(), null, 'private copy was offered the public edition');
  const refused = await ok.update();
  assert(/^failed: .*public edition/.test(refused) && head() === h0 && !fs.existsSync(path.join(clone, 'PUBLIC')), 'private copy took the public edition: ' + refused);
  git(clone, 'merge', '-q', '--ff-only', '@{u}'); release('c');
  assert.strictEqual(await ok.check(), 1, 'public copy not offered its update'); assert.strictEqual(await ok.update(), 'restarted');
  assert(fs.existsSync(path.join(clone, 'c')), 'public copy did not update');
  // installing from a second folder never takes over an app that runs from another one
  const link = path.join(app, 'Contents/Resources/app'), other = path.join(tmp, 'other'); fs.mkdirSync(other); fs.mkdirSync(path.dirname(link), { recursive: true }); fs.symlinkSync(other, link);
  assert(/already runs from/.test(await ok.update()) && fs.readlinkSync(link) === other, 'install took over another copy\'s app');
  fs.unlinkSync(link); fs.symlinkSync(clone, link); assert.strictEqual(await ok.update(), 'restarted', 'own app refused');
  // already-installed OLD installers run the newly pulled check.js: it must not fail their finished update
  execFileSync(process.execPath, [path.join(clone, 'check.js')], { env: { ...env, CC_DESK_APP: app } });
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('UPDATE TEST: PASS');
})().catch(e => { console.error('UPDATE TEST: FAIL', e.message, '(left in ' + tmp + ')'); process.exit(1); });
