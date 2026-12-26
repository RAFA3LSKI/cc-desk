// Everyday-use UI test. Run: node uitest.js   (hidden, sandbox HOME, never touches the real app or real settings files)
// Launcher (plain node): builds a sandbox HOME + fixtures, runs this file under Electron, compares hashes of the real files.
// Driver (inside Electron, DESK_UITEST=1): drives the real index.html in a hidden window and asserts VISIBLE state.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');

if (!process.versions.electron) {
  const REAL = os.homedir(), sha = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch { return 'ABSENT'; } };
  const realFiles = [path.join(REAL, '.claude/settings.json'), path.join(REAL, '.claude-desk.json')];
  const before = realFiles.map(sha);
  const H = fs.mkdtempSync(path.join(os.tmpdir(), 'deskui-')), C = path.join(H, '.claude');
  fs.mkdirSync(path.join(C, 'sessions'), { recursive: true }); fs.mkdirSync(path.join(C, 'agents'), { recursive: true }); fs.mkdirSync(path.join(C, 'skills'), { recursive: true }); fs.writeFileSync(path.join(C, 'agents', 'demo-agent.md'), '---\nname: demo-agent\ndescription: Does demo things\n---\n');
  { const s = JSON.parse(fs.readFileSync(realFiles[0], 'utf8')); s.hooks = { Stop: [{ hooks: [{ type: 'command', command: 'true # keep me' }] }] }; fs.writeFileSync(path.join(C, 'settings.json'), JSON.stringify(s, null, 2)); } // your own app settings stay out: this tests what a new user gets
  { const df = path.join(H, '.claude-desk.json'); let d = {}; try { d = JSON.parse(fs.readFileSync(df, 'utf8')); } catch {} d.view = 'term'; fs.writeFileSync(df, JSON.stringify(d)); } // sandbox copy only: the fake-shell flows type into the terminal; the chat flow switches to chat itself
  fs.writeFileSync(path.join(H, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'test@example.com', planDisplayName: 'Max' } }));
  // fixtures: 4 small real session files (top-level uuid.jsonl, real user prompt, cwd that exists)
  const PROJ = path.join(REAL, '.claude/projects'), picked = [];
  for (const d of fs.readdirSync(PROJ)) { if (picked.length >= 4) break;
    for (const n of fs.readdirSync(path.join(PROJ, d))) { const f = path.join(PROJ, d, n);
      if (picked.length >= 4 || !/^[0-9a-f-]{36}\.jsonl$/.test(n)) continue;
      const st = fs.statSync(f); if (st.size < 1000 || st.size > 150000) continue;
      const rows = fs.readFileSync(f, 'utf8').split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      const cwd = (rows.find(r => r.cwd) || {}).cwd;
      if (!cwd || !fs.existsSync(cwd) || !rows.some(r => r.type === 'user')) continue;
      fs.mkdirSync(path.join(C, 'projects', d), { recursive: true }); fs.writeFileSync(path.join(C, 'projects', d, n), fs.readFileSync(f, 'utf8').replaceAll('"entrypoint":"sdk-cli"', '"entrypoint":"cli"').replaceAll('"usage":', '"usage_off":')); /* scripted runs count as normal chats here; no usage rows of their own, flow 40 counts exact totals */ picked.push(f); } }
  // fake login shell: no real claude. "mcp" call answers a fixed list, anything else just idles like a terminal session.
  fs.writeFileSync(path.join(H, 'fakesh'), '#!/bin/sh\necho "$*" >> "$HOME/argv"\ncase "$*" in *--ephemeral*) cat >/dev/null; [ -f "$HOME/codex-ok" ] && echo "GPT BETTER" > "$DESK_GPT_OUT"; exit 0;; *no-session-persistence*) cat >/dev/null; sleep 0.5; printf "BETTER PROMPT\\n===NOTES===\\nassumed X\\nASK: What proves it?\\n";; *mcp*) echo "claude.ai Fake: https://x - Connected";; *) [ -f "$HOME/probe" ] && while read l; do echo "GOT:$l SIZE:$(stty size)"; done; exec sleep 600;; esac\n', { mode: 0o755 });
  console.log('sandbox HOME:', H, '| fixtures:', picked.length);
  const env = { ...process.env, HOME: H, SHELL: path.join(H, 'fakesh'), DESK_UITEST: '1', DESK_PTYD_EXIT_WITH_CLIENT: '1' }; delete env.ELECTRON_RUN_AS_NODE; delete env.DESK_SMOKE;
  const r = cp.spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', timeout: 600000 });
  const after = realFiles.map(sha), same = before.every((h, i) => h === after[i]);
  console.log(`REAL FILES UNCHANGED: ${same ? 'PASS' : 'FAIL'} (settings.json ${before[0].slice(0, 12)} -> ${after[0].slice(0, 12)}, .claude-desk.json ${before[1].slice(0, 12)} -> ${after[1].slice(0, 12)})`);
  if (r.status === null) console.log(`DID NOT FINISH: killed (${r.signal}), no result`); // a killed run used to exit 0, which read as a pass
  process.exit(r.status === null ? 1 : r.status || (same ? 0 : 1));
}

// ---------------- driver (Electron) ----------------
const { app, BrowserWindow, dialog, shell } = require('electron');
app.setActivationPolicy && app.setActivationPolicy('prohibited');
app.requestSingleInstanceLock = () => true;           // sandbox instance must not collide with the real app's lock
app.setPath('userData', path.join(os.homedir(), 'ud'));
app.on('browser-window-created', (e, w) => w.hide()); // never visible, never focused
const opened = []; shell.openExternal = async u => { opened.push(u); };
const SETF = path.join(os.homedir(), '.claude/settings.json'), DESKF = path.join(os.homedir(), '.claude-desk.json');
const rj = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], jserr = []; let fails;
const ok = (c, msg) => { if (!c) fails.push(msg); };

app.whenReady().then(() => { require('./main.js'); setTimeout(run, 500); });
async function run() {
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents;
  wc.on('console-message', (e, lvl, msg) => lvl >= 3 && jserr.push(msg));
  const R = js => wc.executeJavaScript(js);
  // wait for the result, not a fixed time: a busy Mac made flows fail on and off (2026-12-22)
  const until = async (js, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await R(js)) return true; return false; };
  const flow = async (name, fn) => { fails = []; try { await fn(); } catch (e) { fails.push('EXC ' + e.message + (jserr.length ? ' JSERR ' + jserr.slice(-2).join(' / ') : '')); } results.push([name, fails.length ? 'FAIL' : 'PASS', fails.join(' | ')]); if (process.env.UI_VERBOSE) console.log(name, fails.length ? 'FAIL ' + fails.join(' | ') : 'PASS'); };
  const note = (name, why) => results.push([name, 'NOT_TESTED', why]);
  await new Promise(r => wc.isLoading() ? wc.once('did-finish-load', r) : r()); await sleep(2000);
  const vis = id => R(`getComputedStyle($('${id}')).display !== 'none'`);
  const S = require('./sessions'); const fixtures = S.list().items;
  const settingsFile0 = fs.readFileSync(SETF, 'utf8');
  const get = k => { const s = rj(SETF);
    return k.startsWith('desk.') ? rj(DESKF)[k.slice(5)] : k.startsWith('enabledPlugins.') ? (s.enabledPlugins || {})[k.slice(15)] : k === 'permissions.defaultMode' ? (s.permissions || {}).defaultMode : s[k]; };
  const items = () => R(`[...document.querySelectorAll('#list .it[data-id]')].map(e => e.querySelector('.t').textContent)`);
  const nonEmpty = fixtures.filter(s => !s.empty);

  await flow('01 load: nothing open/visible by default', async () => {
    const r = JSON.parse(await R(`JSON.stringify({ leaks: [...document.querySelectorAll('[hidden]')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.id || e.tagName),
      overlays: ['set','menu','rewind'].filter(id => getComputedStyle($(id)).display !== 'none'), empty: getComputedStyle($('empty')).display, terms: document.querySelectorAll('.term').length,
      title: $('title').textContent, acct: $('acctMail').textContent, tip: $('tip').textContent.length })`));
    ok(!r.leaks.length, 'hidden elements displayed: ' + r.leaks); ok(!r.overlays.length, 'visible on launch: ' + r.overlays);
    ok(r.empty !== 'none', 'empty state not shown'); ok(r.terms === 0, 'terms on launch ' + r.terms); ok(r.title === 'CC Desk', 'title ' + r.title);
    ok(r.acct === 'test@example.com', 'account label ' + r.acct); ok(r.tip > 5, 'tip bar empty');
  });
  await flow('01b public defaults: Enhance, notes and the add-on are off, no Recovery', async () => {
    const d = (await R(`ipc.invoke('settings')`)).desk; ok(d.enhance === false && d.enhanceNotes === false && d.addon === false, 'defaults ' + JSON.stringify(d));
    await R(`$('new').click()`); await sleep(1000); await R(`setView(tabs[active], 'chat')`); await sleep(300);
    const seen = JSON.parse(await R(`JSON.stringify(['.cenh', '.cnudge', '.cpause'].filter(s => tabs[active].chatEl.querySelector(s).getBoundingClientRect().width > 0))`)); ok(!seen.length, 'shown by default: ' + seen);
    ok(await R(`!$('recoveryBtn')`), 'Recovery button is there');
    // the working line stays out of sight while Claude works, and Esc still stops it
    const l = JSON.parse(await R(`(() => { const t = tabs[active], sent = [], real = ipc.send; t.live.hidden = false; const shown = t.live.getBoundingClientRect().height > 0; ipc.send = (c, k, x) => sent.push(x);
      t.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); ipc.send = real; t.live.hidden = true; return JSON.stringify({ shown, esc: sent.includes('\\x1b') }); })()`));
    ok(!l.shown, 'working line shown'); ok(l.esc, 'Esc no longer stops Claude'); ok(!/nudge/.test(fs.readFileSync(SETF, 'utf8')), 'add-on hooks installed while it is off');
    await R(`closeTab(active)`); await sleep(300);
  });
  await flow('02 sidebar lists fixture sessions with titles', async () => {
    const t = await items(); ok(fixtures.length >= 3, 'only ' + fixtures.length + ' fixtures');
    ok(t.length === fixtures.length, `rows ${t.length} vs expected ${fixtures.length}`);
    ok(nonEmpty.every(s => t.includes(s.title)), 'titles missing: ' + JSON.stringify(nonEmpty.map(s => s.title).filter(x => !t.includes(x))));
    ok(t.every(x => x.trim()), 'blank title row');
  });
  await flow('03 Empty + scripted sessions always shown', async () => {
    const n = await R(`document.querySelectorAll('#list .it[data-id]').length`); ok(n === fixtures.length, `rows ${n} vs ${fixtures.length}`);
    ok(!(await R(`!!$('showEmpty')`)), 'Show all button still there');
  });
  const S1 = nonEmpty[0], S2 = nonEmpty[1];
  await flow('04 click session opens a tab, empty state hides', async () => {
    await R(`document.querySelector('#list .it[data-id="${S1.id}"]').click()`); await sleep(600);
    const r = JSON.parse(await R(`JSON.stringify({ empty: getComputedStyle($('empty')).display, terms: document.querySelectorAll('.term').length, vis: getComputedStyle(document.querySelector('.term')).visibility,
      title: $('title').textContent, open: [...document.querySelectorAll('#list .it[data-key]')].map(e => e.textContent), on: document.querySelectorAll('.it.on').length,
      rewind: getComputedStyle($('rewind')).display, use: $('use').textContent, xterm: !!document.querySelector('.term .xterm-screen') })`));
    ok(r.empty === 'none', 'empty state still visible'); ok(r.terms === 1 && r.vis === 'visible', JSON.stringify(r)); ok(r.title === S1.title, 'bar title ' + r.title);
    ok(r.open.length === 1, 'Open group ' + r.open.length); ok(r.on === 1, '.on count ' + r.on); ok(r.rewind !== 'none', 'rewind hidden with a tab open'); ok(r.xterm, 'no xterm');
    ok(/turns/.test(r.use), 'usage line: "' + r.use + '"');
    await R(`document.querySelector('#list .it[data-id="${S1.id}"]').click()`); ok(await R(`Object.keys(tabs).length`) === 1, 're-click opened a duplicate tab');
  });
  await flow('05 new session + switching tabs shows only the active terminal', async () => {
    await R(`$('new').click()`); await sleep(300);
    const k = JSON.parse(await R(`JSON.stringify(Object.keys(tabs))`)); ok(k.length === 2, 'tabs ' + k.length);
    let v = JSON.parse(await R(`JSON.stringify(Object.values(tabs).map(t => getComputedStyle(t.el).visibility))`)); ok(v.filter(x => x === 'visible').length === 1 && v[1] === 'visible', 'visibility after new ' + v);
    ok(await R(`$('title').textContent`) === 'New session', 'new session title');
    await R(`document.querySelector('#list .it[data-key="${k[0]}"]').click()`);
    v = JSON.parse(await R(`JSON.stringify(Object.values(tabs).map(t => getComputedStyle(t.el).visibility))`)); ok(v[0] === 'visible' && v[1] === 'hidden', 'after switch ' + v);
    ok(await R(`$('title').textContent`) === S1.title, 'title after switch'); ok(await R(`document.querySelector('.it.on').dataset.key`) === k[0], 'highlight did not follow');
  });
  await flow('06 PTY data shows in the terminal; exit message', async () => {
    const k = await R(`active`); wc.send('data', k, 'HELLO-UITEST\r\n'); await sleep(300);
    ok(await R(`(() => { const b = tabs['${k}'].term.buffer.active; let s=''; for (let i=0;i<b.length;i++) s+=b.getLine(i).translateToString(true); return s.includes('HELLO-UITEST'); })()`), 'data not rendered');
    wc.send('exit', k); await sleep(300); ok(await R(`(() => { const b = tabs['${k}'].term.buffer.active; let s=''; for (let i=0;i<b.length;i++) s+=b.getLine(i).translateToString(true); return s.includes('session ended'); })()`), 'no session-ended message');
  });
  await flow('07 close a tab (x), then last tab -> empty state back', async () => {
    const k = JSON.parse(await R(`JSON.stringify(Object.keys(tabs))`));
    await R(`document.querySelector('[data-close="${k[1]}"]').click()`); await sleep(300);
    ok(await R(`Object.keys(tabs).length`) === 1 && await R(`document.querySelectorAll('.term').length`) === 1, 'tab not removed from DOM/tabs');
    ok(await R(`getComputedStyle(Object.values(tabs)[0].el).visibility`) === 'visible', 'remaining tab not shown'); ok(await vis('empty') === false, 'empty state visible with a tab');
    await R(`document.querySelector('[data-close="${k[0]}"]').click()`); await sleep(300);
    ok(await vis('empty'), 'empty state not back'); ok(await R(`getComputedStyle($('rewind')).display`) === 'none', 'rewind still visible'); ok(await R(`$('title').textContent`) === 'CC Desk', 'title not reset');
    ok(await R(`document.querySelectorAll('#list .it[data-key]').length`) === 0, 'Open rows remain');
  });
  await flow('08 rename (dblclick, Enter) writes custom-title to sandbox file; Esc cancels', async () => {
    const sel = `#list .it[data-id="${S2.id}"]`, name = 'Renamed by uitest';
    await R(`document.querySelector('${sel}').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))`);
    ok(await R(`!!document.querySelector('${sel} input')`), 'no rename input');
    await R(`(() => { const i = document.querySelector('${sel} input'); i.value = 'SHOULD NOT SAVE'; i.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})); })()`); await sleep(500);
    ok(!(await items()).includes('SHOULD NOT SAVE'), 'Esc saved the rename');
    await R(`document.querySelector('${sel}').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))`);
    await R(`(() => { const i = document.querySelector('${sel} input'); i.value = '${name}'; i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'})); })()`); await sleep(800);
    ok((await items()).includes(name), 'title not updated in sidebar: ' + JSON.stringify(await items()));
    const last = fs.readFileSync(S2.file, 'utf8').trim().split('\n').pop(); ok(/"custom-title"/.test(last) && last.includes(name), 'file tail: ' + last.slice(0, 120));
    ok(S2.file.startsWith(os.homedir()), 'rename target outside sandbox!');
  });
  await flow('09 pin / unpin', async () => {
    const sel = `#list .it[data-id="${S1.id}"] .pin`; await R(`document.querySelector('${sel}').click()`); await sleep(600);
    const g = await R(`[...document.querySelectorAll('#list .grp')].map(e => e.textContent)`); ok(g[0] === 'Pinned', 'groups ' + g);
    ok(await R(`document.querySelector('${sel}').textContent`) === '★', 'star not filled'); ok((rj(DESKF).pins || []).includes(S1.id), 'pins not saved: ' + JSON.stringify(rj(DESKF)));
    ok(await R(`document.querySelector('#list .it[data-id]').dataset.id`) === S1.id, 'pinned not first');
    await R(`document.querySelector('${sel}').click()`); await sleep(600);
    ok(!(await R(`[...document.querySelectorAll('#list .grp')].map(e => e.textContent)`)).includes('Pinned'), 'Pinned group remains'); ok(!(rj(DESKF).pins || []).includes(S1.id), 'pin not removed');
  });
  await flow('10 search filters and "No sessions match"', async () => {
    const q = async v => { await R(`$('q').value = ${JSON.stringify(v)}; $('q').dispatchEvent(new Event('input'))`); return items(); };
    const word = S1.title.split(/\s+/).find(w => w.length > 3) || S1.title; const a = await q(word.toLowerCase());
    ok(a.length >= 1 && a.length <= nonEmpty.length && a.every((_, i) => true), 'filter result ' + a.length); ok(a.some(t => t === S1.title), 'matching session missing for "' + word + '"');
    await q('zzzz-no-such-thing'); ok(await R(`$('list').textContent`) === 'No sessions match', 'no-match text: ' + await R(`$('list').textContent`));
    ok((await q('')).length === fixtures.length, 'clearing search did not restore list');
  });
  await flow('11 account menu opens, stays on inside click, closes on outside click / toggle', async () => {
    await R(`$('acct').click()`); ok(await vis('menu'), 'menu did not open'); ok(await R(`$('menuMail').textContent`) === 'test@example.com', 'menu mail');
    await R(`$('menuMail').click()`); ok(await vis('menu'), 'closed on inside click');
    await R(`document.body.click()`); ok(!(await vis('menu')), 'outside click did not close');
    await R(`$('acct').click()`); await R(`$('acct').click()`); ok(!(await vis('menu')), 'second click on account did not close');
    const off = await R(`(() => { const b = $('optBtn').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents($('optBtn')); const t = r.getBoundingClientRect(); return [t.left + t.width / 2 - b.left - b.width / 2, t.top + t.height / 2 - b.top - b.height / 2]; })()`); ok(Math.abs(off[0]) <= 1 && Math.abs(off[1]) <= 1, 'options icon off-centre by ' + off);
    await R(`$('optBtn').click()`); ok(await vis('menu'), 'options button did not open menu'); await R(`$('optBtn').click()`); ok(!(await vis('menu')), 'second click on options did not close');
    await R(`$('acct').click(); document.querySelector('#menu [data-confirm]').click()`); ok(await R(`document.querySelector('#menu [data-confirm] span').textContent`) === 'Click again to log out', 'logout needs 2nd click');
    await R(`$('acct').click()`); await R(`document.body.click()`);
    await R(`$('acct').click(); document.querySelector('#menu [data-url]').click()`); ok(!(await vis('menu')), 'menu open after link'); ok(opened.length === 1 && /^https:/.test(opened[0]), 'openExternal ' + opened);
    ok(await R(`window.open('http://example.invalid') === null`), 'window.open not blocked');
  });
  await flow('12 Agents & skills: no sidebar button or list, shown in Settings', async () => {
    ok(!(await R(`!!$('extrasBtn')`)), 'button still there'); ok(!(await R(`$('list').textContent.includes('demo-agent')`)), 'listed in sidebar');
    await R(`openSettings('extras')`); await sleep(600); const t = await R(`$('setPage').textContent`); ok(t.includes('demo-agent') && t.includes('Does demo things'), 'not in Settings: ' + t.slice(0, 120));
    await R(`openSettings('general')`); await R(`$('set').hidden = true`);
  });
  await flow('13 Cmd+, opens Settings on General with content', async () => {
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', {key:',', metaKey:true, bubbles:true}))`); await sleep(500);
    ok(await vis('set'), 'settings not visible'); ok(await R(`document.querySelector('#setNav .nv.on').textContent`) === 'General', 'not on General');
    const r = await R(`[$('setPage').textContent.length, $('setPage').querySelectorAll('.row').length, $('setBody').getBoundingClientRect().height]`); ok(r[0] > 80 && r[1] >= 3 && r[2] > 100, 'blank? ' + r);
  });
  await flow('14 every Settings page renders non-empty', async () => {
    for (const [p, h] of [['general', 'General'], ['model', 'Model'], ['notif', 'Notifications'], ['conn', 'Connections'], ['plugins', 'Plugins'], ['app', 'This app']]) {
      await R(`document.querySelector('#setNav [data-p="${p}"]').click()`); await sleep(500);
      const r = await R(`[$('setPage').querySelector('h2').textContent, $('setPage').textContent.length, document.querySelector('#setNav .nv.on').dataset.p, $('setPage').querySelectorAll('.row').length]`);
      ok(r[0] === h && r[2] === p && r[1] > 40, `${p}: ${r}`);
      if (p === 'plugins') ok(r[3] === Object.keys(rj(SETF).enabledPlugins || {}).length && r[3] > 0, 'plugin rows ' + r[3] + ' vs settings ' + Object.keys(rj(SETF).enabledPlugins || {}).length);
      if (p === 'conn') { await sleep(1500); ok(/Fake/.test(await R(`$('connList').textContent`)), 'connections list: ' + await R(`$('connList').textContent`)); }
    }
    const n0 = opened.length; await R(`$('kofi').click()`); await sleep(300);
    ok(opened.length === n0 + 1 && opened[n0] === 'https://ko-fi.com/ralski', 'Ko-fi link: ' + opened.slice(n0)); ok(await R(`document.querySelector('#setNav .nv.on').dataset.p`) === 'app', 'Ko-fi click changed the Settings page');
    await R(`$('contact').click()`); await sleep(300); ok(opened[n0 + 1] === 'https://discord.gg/bQMyu8usrC' && /general Discord server/.test(await R(`$('contact').textContent`)), 'contact link: ' + opened.slice(n0 + 1));
  });
  // open a tab so font-size can be observed, then exercise every control
  await R(`document.querySelector('#list .it[data-id="${S1.id}"]').click()`);
  for (const p of ['general', 'model', 'notif', 'app', 'plugins']) await flow(`15 ${p}: every control saves, "Saved ✓" shows, file changes`, async () => {
    await R(`openSettings('${p}')`); await sleep(300);
    const ctl = JSON.parse(await R(`JSON.stringify([...document.querySelectorAll('#setPage [data-k]')].map(e => ({ k: e.dataset.k, sel: e.tagName === 'SELECT' })))`));
    ok(ctl.length > 0, 'no controls'); const keysBefore = Object.keys(rj(SETF)).sort().join();
    for (let i = 0; i < ctl.length; i++) { const c = ctl[i], was = get(c.k);
      await R(`$('setMsg').textContent = ''`);
      const want = await R(`(() => { const e = document.querySelectorAll('#setPage [data-k]')[${i}];
        if (e.tagName === 'SELECT') { const o = [...e.options].find(o => o.value !== e.value); e.value = o.value; e.dispatchEvent(new Event('change', {bubbles:true})); return e.value; }
        e.click(); return e.classList.contains('on'); })()`); await sleep(400);
      const msg = await R(`[$('setMsg').textContent, getComputedStyle($('setMsg')).display]`), now = get(c.k);
      ok(msg[0] === 'Saved ✓' && msg[1] !== 'none', `${c.k}: message "${msg[0]}"`);
      ok(String(now) === String(want) && String(now) !== String(was), `${c.k}: file has ${now}, wanted ${want} (was ${was})`);
    }
    if (p !== 'app' && p !== 'notif' || true) { const b = fs.readdirSync(path.dirname(SETF)).filter(f => f.startsWith('settings.json.desk-backup-'));
      if (p !== 'app') ok(b.length === 1 && fs.readFileSync(path.join(path.dirname(SETF), b[0]), 'utf8') === settingsFile0, 'backup missing or not equal to original: ' + b); }
    ok(Object.keys(rj(SETF)).sort().join() === keysBefore, 'top-level keys changed');
  });
  await flow('16 text size applies to open and new terminals', async () => {
    await R(`openSettings('app')`); await sleep(300);
    await R(`(() => { const e = document.querySelector('[data-k="desk.fontSize"]'); e.value = '18'; e.dispatchEvent(new Event('change', {bubbles:true})); })()`); await sleep(500);
    ok(await R(`Object.values(tabs)[0].term.options.fontSize`) === 18, 'open tab fontSize ' + await R(`Object.values(tabs)[0].term.options.fontSize`)); ok(rj(DESKF).fontSize === 18, 'not saved');
    await R(`$('new').click()`); await sleep(200); ok(await R(`tabs[active].term.options.fontSize`) === 18, 'new tab ignores size');
  });
  await flow('17 Tips line off hides the tip bar, on brings it back', async () => {
    await R(`openSettings('app')`); await sleep(300); const click = () => R(`document.querySelector('[data-k="desk.tips"]').click()`);
    const on = await R(`document.querySelector('[data-k="desk.tips"]').classList.contains('on')`);
    if (on) await click(); await sleep(400); ok(!(await vis('tip')), 'tip still displayed after turning off'); ok(rj(DESKF).tips === false, 'tips not saved');
    await click(); await sleep(400); ok(await vis('tip') && (await R(`$('tip').textContent.length`)) > 5, 'tip not back'); ok(rj(DESKF).tips === true, 'tips not saved on');
  });
  await flow('18 notifications toggles persist across reopen', async () => {
    await R(`openSettings('notif')`); await sleep(300);
    const a = await R(`[...document.querySelectorAll('#setPage .sw')].map(e => e.dataset.k + ':' + e.classList.contains('on'))`);
    const want = { 'desk.notify': get('desk.notify'), 'desk.phoneAlerts': !!get('desk.phoneAlerts'), inputNeededNotifEnabled: !!get('inputNeededNotifEnabled'), agentPushNotifEnabled: !!get('agentPushNotifEnabled') };
    ok(a.length === 4 && a.every(x => { const [k, v] = x.split(':'); return String(want[k]) === v; }), `switch state ${a} vs file ${JSON.stringify(want)}`);
    ok(await R(`deskPrefs.notify`) === want['desk.notify'], 'deskPrefs.notify not applied');
  });
  await flow('19 update banner shows in tip bar', async () => {
    wc.send('update', 2); await sleep(300); ok(/Update available/.test(await R(`$('tip').textContent`)) && await vis('tip'), 'banner: ' + await R(`$('tip').textContent`));
  });
  await flow('20 Settings closes via X, Esc, backdrop (and not on inside click)', async () => {
    const open = async () => { await R(`openSettings('general')`); await sleep(250); ok(await vis('set'), 'did not open'); };
    await open(); await R(`$('setBox').click()`); ok(await vis('set'), 'closed on click inside box');
    await R(`$('setClose').click()`); ok(!(await vis('set')), 'X did not close');
    await open(); await R(`window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))`); ok(!(await vis('set')), 'Esc did not close');
    await open(); await R(`$('set').click()`); ok(!(await vis('set')), 'backdrop did not close');
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))`); ok(!(await vis('set')), 'Esc with settings closed opened something');
    await open(); await R(`document.querySelector('#setNav [data-p="model"]').click()`); await sleep(300); await R(`$('setClose').click()`);
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', {key:',', metaKey:true, bubbles:true}))`); await sleep(300); ok(await vis('set'), 'reopen failed'); await R(`$('setClose').click()`);
    await R(`$('acct').click(); document.querySelector('#menu [data-set]').click()`); await sleep(300); ok(await vis('set') && !(await vis('menu')), 'menu > Settings'); await R(`$('setClose').click()`);
  });
  await flow('21 window resize keeps terminal fitted', async () => {
    win.setPosition(-4000, -4000); win.setOpacity(0.01); win.showInactive(); await sleep(400); // macOS sends no resize to a hidden window; off-screen and takes no focus
    wc.setBackgroundThrottling(false); // an off-screen window can count as covered: no frames, so no resize event reaches the page (failed 3 of 7 runs on 2026-11-14)
    for (const [w, h] of [[900, 600], [1300, 850], [1000, 700]]) { win.setSize(w, h); await sleep(600);
      const r = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[active], d = t.fit.proposeDimensions(), a = t.el.getBoundingClientRect(), b = $('terms').getBoundingClientRect();
        return { cols: t.term.cols, rows: t.term.rows, pc: d.cols, pr: d.rows, inside: a.right <= b.right + 1 && a.bottom <= b.bottom + 1, w: innerWidth }; })())`));
      ok(r.cols === r.pc && r.rows === r.pr && r.inside, `${w}x${h}: ${JSON.stringify(r)} visible=${win.isVisible()} size=${win.getSize()}`); }
    wc.setBackgroundThrottling(true); win.hide(); // back on BEFORE hiding: hiding while it is off leaves the page running at full speed, and the next flows expect a throttled hidden page
  });
  await flow('40 Usage report: totals split, one day bar, one hour bar, session table values', async () => {
    const dir = path.join(os.homedir(), '.claude/projects/-usagereport'), A = '40000000-0000-4000-8000-00000000000a', B = '40000000-0000-4000-8000-00000000000b';
    const at = (back, h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); d.setDate(d.getDate() - back); return d.toISOString(); }, dayStr = back => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const L = (sid, ts, id, u) => JSON.stringify({ type: 'assistant', timestamp: ts, sessionId: sid, cwd: os.homedir(), message: { id, model: 'claude-sonnet-5-5', usage: u } });
    fs.mkdirSync(path.join(dir, B, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(dir, A + '.jsonl'), [JSON.stringify({ type: 'custom-title', customTitle: 'Alpha report', sessionId: A }), L(A, at(2, 9, 30), 'r1', { input_tokens: 1e6, output_tokens: 1e5 }), // $3.00
      L(A, at(1, 14, 15), 'r2', { input_tokens: 0, output_tokens: 2e5, cache_creation_input_tokens: 4e5, cache_read_input_tokens: 1e6 })].join('\n') + '\n'); // $2.00 + $1.00 + $0.10
    fs.writeFileSync(path.join(dir, B + '.jsonl'), [JSON.stringify({ type: 'user', cwd: os.homedir(), sessionId: B, message: { content: 'Beta first prompt' } }), L(B, at(1, 14, 40), 'r3', { input_tokens: 5e5, output_tokens: 0 })].join('\n') + '\n'); // $1.00
    fs.writeFileSync(path.join(dir, B, 'subagents', 'agent-b.jsonl'), L(B, at(1, 9, 5), 'r4', { input_tokens: 1e5, output_tokens: 1e5 }) + '\n'); // agent $0.20 + $1.00, counts toward Beta
    await R(`US.data = null; US.at = 0; openSettings('usage')`);
    for (let i = 0; i < 80 && !(await R(`!!(US.data && US.data.summary)`)); i++) await sleep(250);
    ok(await R(`!!(US.data && US.data.summary)`), 'summary never loaded'); await sleep(200);
    const tiles = await R(`[...document.querySelectorAll('#uTot .uTile')].map(e => e.textContent)`);
    ok(await R(`US.range`) === '7d', 'default range is not 7 days');
    ok(JSON.stringify(tiles) === JSON.stringify(['$8.30Estimated cost', '1.6MInput', '400.0kOutput', '400.0kCache write', '1.0MCache read']), 'totals: ' + JSON.stringify(tiles));
    const cols = sel => R(`[...document.querySelectorAll('${sel}')].map(e => e.dataset.read)`);
    const days = await cols('.uCh:nth-of-type(1) .uCol'), all = await R(`[...document.querySelectorAll('.uCh')].map(c => [...c.querySelectorAll('.uCol')].map(e => e.dataset.read))`);
    ok(all.length === 2 && all[0].length === 7 && all[1].length === 24, 'chart bar counts: ' + all.map(a => a.length));
    ok(all[0].some(r => r.startsWith(dayStr(1) + ': $5.30')), 'day bar yesterday: ' + all[0].join(' | '));
    ok(all[0].some(r => r.startsWith(dayStr(2) + ': $3.00')), 'day bar 2 days ago: ' + all[0].join(' | '));
    ok(all[1][14].startsWith('14:00: $4.10') && all[1][9].startsWith('09:00: $4.20') && all[1][3].startsWith('03:00: $0.00'), 'hour bars: ' + [all[1][3], all[1][9], all[1][14]].join(' | '));
    ok(await shownEl('.uChart') && await shownEl('#uSes'), 'charts or table not visible');
    const rows = await R(`[...document.querySelectorAll('#uSes .uTr:not(.hd)')].map(r => [r.querySelector('.t').textContent, r.querySelector('.c').textContent, ...[...r.querySelectorAll('.m > span')].map(s => s.textContent.replace(/^(in|out|cache) /, ''))])`);
    const want = [['Alpha report', '$6.10', '1.0M', '300.0k', '1.4M', dayStr(1).slice(5) + ' 14:00'], ['Beta first prompt', '$2.20', '600.0k', '100.0k', '0', dayStr(1).slice(5) + ' 14:00']];
    ok(JSON.stringify(rows) === JSON.stringify(want), 'session rows: ' + JSON.stringify(rows));
    await R(`$('setClose').click()`); await sleep(100);
    async function shownEl(sel) { return R(`(() => { const e = document.querySelector('${sel}'); return !!e && e.getBoundingClientRect().height > 0; })()`); }
  });
  await flow('27 Usage: real numbers, tabs, pills, session detail, limits', async () => {
    const SID = '11111111-1111-4111-8111-111111111111', dir = path.join(os.homedir(), '.claude/projects/-usagefix'), now = new Date().toISOString();
    const L = (id, model, u) => JSON.stringify({ type: 'assistant', timestamp: now, sessionId: SID, cwd: os.homedir(), message: { id, model, usage: u } });
    fs.mkdirSync(path.join(dir, SID, 'subagents'), { recursive: true }); fs.mkdirSync(path.join(os.homedir(), '.claude/state'), { recursive: true });
    fs.writeFileSync(path.join(dir, SID + '.jsonl'), [JSON.stringify({ type: 'custom-title', customTitle: 'Usage fixture', sessionId: SID }), JSON.stringify({ type: 'user', cwd: os.homedir(), sessionId: SID, message: { content: 'hi' } }),
      L('msg_u1', 'claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 10 }), L('msg_u1', 'claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6 })].join('\n') + '\n'); // same reply twice: $12 once
    fs.writeFileSync(path.join(dir, SID, 'subagents', 'agent-x.jsonl'), L('msg_u2', 'claude-opus-5-5', { input_tokens: 1e6, output_tokens: 0 }) + '\n'); // agent: $4 counts toward the parent
    const reset = Math.round(Date.now() / 1000) + 3600;
    fs.writeFileSync(path.join(os.homedir(), '.claude/state/rate-limits.json'), JSON.stringify({ seven_day: { used_percentage: 62, resets_at: reset }, at: Date.now() }));
    const text = () => R(`$('setPage').textContent`), click = async (u, v) => { await R(`document.querySelector('[data-u="${u}"]${v === undefined ? '' : `[data-v="${v}"]`}').click()`); await sleep(150); };
    const shown = async sel => R(`(() => { const e = document.querySelector('${sel}'); return !!e && e.getBoundingClientRect().height > 0; })()`);
    await R(`$('acct').click(); document.querySelector('#menu [data-usage]').click()`); await sleep(300);
    ok(await vis('set') && await R(`document.querySelector('#setNav .nv.on').dataset.p`) === 'usage', 'menu Usage did not open the Usage page');
    for (let i = 0; i < 80 && !(await R(`!!US.data`)); i++) await sleep(250);
    ok(await R(`!!US.data`), 'data never loaded: ' + await text());
    let t = await text(); ok(/This week/.test(t) && /62% used/.test(t), 'weekly bar missing: ' + t.slice(0, 200)); ok(!/5-hour window/.test(t), 'a limit the plan does not report must stay hidden');
    ok(await shown('.uChart') && await shown('.uTiles5'), 'overview chart or tiles not visible');
    await click('tab', 'sessions'); t = await text(); ok(/Usage fixture/.test(t) && /\$16\.00/.test(t), 'session row wrong (dedupe or agent rollup): ' + t.slice(0, 300));
    await click('session', SID); t = await text(); ok(/\$16\.00/.test(t) && /Sonnet 5\.5/.test(t) && /Opus 5\.5/.test(t), 'session detail: ' + t.slice(0, 300)); ok(await shown('.uChart'), 'session chart not visible');
    await click('back'); ok(!/All sessions/.test(await text()), 'back did not leave the detail');
    await click('tab', 'time'); ok(await R(`document.querySelectorAll('.uCol').length`) === 7, '7-day chart should have 7 bars');
    await click('gran', 'hour'); ok(await R(`document.querySelectorAll('.uCol').length`) === 24, 'time-of-day chart should have 24 bars');
    const hour = new Date().getHours(); await click('pick', hour); ok(/Usage fixture/.test(await text()), 'clicking a bar did not list its session');
    await click('metric', 'output'); ok(await R(`document.querySelector('.uPills [data-u="metric"].on').textContent`) === 'Output', 'metric pill');
    await click('tab', 'models'); t = await text(); ok(/Sonnet 5\.5/.test(t) && /Opus 5\.5/.test(t), 'models tab: ' + t.slice(0, 200));
    await click('range', 'today'); ok(/Sonnet 5\.5/.test(await text()), 'today range lost today\'s usage');
    ok(await R(`$('setBody').scrollHeight <= $('setBody').clientHeight + 1`), 'models tab needs scrolling');
    const before = await R(`US.at`); await R(`US.at = 0`); await sleep(5500); ok(await R(`US.at`) >= before, 'page did not refresh itself');
    await R(`$('setClose').click()`); await sleep(100); ok(!(await vis('set')), 'Usage page did not close');
  });
  await flow('28 split view: layouts, focus, divider, closing', async () => {
    await R(`$('setClose').click()`); while (await R(`Object.keys(tabs).length`) < 4) { await R(`$('new').click()`); await sleep(300); }
    const L = async l => { await R(`document.querySelector('#layouts [data-l="${l}"]').click()`); await sleep(200); };
    const rects = () => R(`[...document.querySelectorAll('.term')].filter(e => getComputedStyle(e).visibility === 'visible').map(e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; })`);
    const apart = (a, b) => a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1;
    await L('cols2'); let r = await rects(); ok(r.length === 2 && apart(r[0], r[1]) && Math.abs(r[0].t - r[1].t) < 2 && r[0].w > 100, 'side by side ' + JSON.stringify(r));
    await L('rows2'); r = await rects(); ok(r.length === 2 && apart(r[0], r[1]) && Math.abs(r[0].l - r[1].l) < 2 && r[0].h > 50, 'top and bottom ' + JSON.stringify(r));
    await L('cols3'); r = await rects(); ok(r.length === 3 && apart(r[0], r[1]) && apart(r[1], r[2]) && Math.abs(r[0].t - r[2].t) < 2, 'three across ' + JSON.stringify(r));
    await L('top1'); r = await rects(); ok(r.length === 3, 'top1 count ' + r.length); { const s = [...r].sort((a, b) => a.t - b.t); ok(s[0].w > s[1].w * 1.5 && Math.abs(s[1].t - s[2].t) < 2 && apart(s[1], s[2]) && apart(s[0], s[1]), 'one above two ' + JSON.stringify(s)); }
    await L('bottom1'); r = await rects(); ok(r.length === 3, 'bottom1 count ' + r.length); { const s = [...r].sort((a, b) => b.t - a.t); ok(s[0].w > s[1].w * 1.5 && Math.abs(s[1].t - s[2].t) < 2 && apart(s[1], s[2]), 'one below two ' + JSON.stringify(s)); }
    await L('grid4'); r = await rects(); ok(r.length === 4 && r.every((x, i) => r.every((y, j) => i === j || apart(x, y))) && r.every(x => x.w > 100 && x.h > 50), 'two by two ' + JSON.stringify(r));
    await L('bottom1');
    ok(await R(`document.querySelectorAll('.paneHead').length`) === 3, 'each pane has a name strip');
    const fitted = await R(`panes.every(k => { const t = tabs[k], d = t.fit.proposeDimensions(); return d.cols === t.term.cols && d.rows === t.term.rows; })`); ok(fitted, 'a pane terminal is not fitted to its pane');
    await L('cols2'); const keys = await R(`Object.keys(tabs)`), out = await R(`Object.keys(tabs).find(k => !panes.includes(k))`), kept = await R(`panes.find(k => k !== active)`);
    await R(`show(${JSON.stringify(out)})`); await sleep(150); ok(await R(`panes.includes(${JSON.stringify(out)}) && panes.includes(${JSON.stringify(kept)}) && active === ${JSON.stringify(out)}`), 'opening a session did not replace only the focused pane');
    await R(`tabs[${JSON.stringify(kept)}].el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`); await sleep(100); ok(await R(`active`) === kept, 'clicking a pane did not focus it');
    const w0 = (await rects())[0].w; await R(`(() => { const d = document.querySelector('.divider'), b = $('terms').getBoundingClientRect(); d.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: b.left + b.width / 2 })); window.dispatchEvent(new MouseEvent('mousemove', { clientX: b.left + b.width * 0.3 })); window.dispatchEvent(new MouseEvent('mouseup', {})); })()`); await sleep(200);
    const w1 = (await rects())[0].w; ok(Math.abs(w1 - w0) > 40, `divider drag ${w0} -> ${w1}`);
    const n0 = await R(`Object.keys(tabs).length`), victim = await R(`panes[0]`); await R(`closeTab(${JSON.stringify(victim)})`); await sleep(300); ok(await R(`Object.keys(tabs).length`) === n0 - 1 && !(await R(`panes.includes(${JSON.stringify(victim)})`)) && (await rects()).length === 2, 'closing a pane should keep the split filled');
    await L('one'); r = await rects(); ok(r.length === 1 && !(await R(`document.querySelector('.paneHead')`)), 'back to one');
    await L('grid4'); const g0 = (await rects())[0].w; await R(`$('sideBtn').click()`); await sleep(250);
    const g1 = (await rects())[0].w; ok(await R(`getComputedStyle($('side')).display`) === 'none' && g1 > g0 + 100, `sidebar hide should widen panes ${g0} -> ${g1}`);
    ok(await R(`panes.every(k => { const t = tabs[k], d = t.fit.proposeDimensions(); return d.cols === t.term.cols && d.rows === t.term.rows; })`), 'panes not refitted after hiding sidebar');
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true }))`); await sleep(250);
    ok(await R(`getComputedStyle($('side')).display`) !== 'none' && Math.abs((await rects())[0].w - g0) < 2, 'Cmd+B should bring the sidebar back');
    const dots = await R(`(() => { const it = document.createElement('div'); it.className = 'it'; it.innerHTML = '<span class="dot busy"></span><span class="dot waiting"></span><span class="t">x</span>'; $('list').appendChild(it);
      const [b, w] = it.querySelectorAll('.dot'), r = { busy: getComputedStyle(b).backgroundColor, wait: getComputedStyle(w).backgroundColor, waitAnim: getComputedStyle(w).animationName, rowAnim: getComputedStyle(it.querySelector('.t')).animationName }; it.remove(); return r; })()`);
    ok(dots.busy === 'rgb(224, 108, 117)' && dots.wait === 'rgb(255, 255, 255)' && dots.waitAnim === 'flash' && dots.rowAnim === 'flash', 'status colours ' + JSON.stringify(dots));
    await L('one');
  });
  await flow('29 phone alerts setting: makes a private channel, shows setup, off hides it', async () => {
    await R(`ipc.invoke('setSetting', 'desk.phoneAlerts', false)`); await sleep(100); // flow 15 toggles every switch
    await R(`openSettings('notif')`); await sleep(300); ok(!(await R(`!!$('phoneTest')`)), 'setup visible while off');
    await R(`document.querySelector('.sw[data-k="desk.phoneAlerts"]').click()`); await sleep(500);
    const t = rj(DESKF).ntfyTopic; ok(rj(DESKF).phoneAlerts === true && /^ccdesk-[0-9a-f]{32}$/.test(t || ''), 'topic ' + t); ok((await R(`$('setPage').textContent`)).includes(t), 'channel name not shown');
    await R(`document.querySelector('.sw[data-k="desk.phoneAlerts"]').click()`); await sleep(500); ok(!(await R(`!!$('phoneTest')`)) && rj(DESKF).ntfyTopic === t, 'off should hide setup and keep the channel');
    await R(`$('setClose').click()`);
  });
  await flow('30 session names: tab takes the real title, scripted runs hidden, stock prompts and /clear never name a chat', async () => {
    const dir = path.join(os.homedir(), '.claude/projects/-namefix'); fs.mkdirSync(dir, { recursive: true }); const id = n => `22222222-2222-4222-8222-00000000000${n}`;
    const U = (t, extra = {}) => JSON.stringify({ type: 'user', cwd: os.homedir(), message: { content: t }, ...extra });
    fs.writeFileSync(path.join(dir, id(1) + '.jsonl'), [U('/clear'), U('Fix the login page')].join('\n') + '\n');
    fs.writeFileSync(path.join(dir, id(2) + '.jsonl'), [U('You are an autonomous worker', { entrypoint: 'sdk-cli' })].join('\n') + '\n');
    fs.writeFileSync(path.join(dir, id(3) + '.jsonl'), [U('Write a handoff note so a fresh session can continue'), U('Build the sushi game')].join('\n') + '\n');
    fs.writeFileSync(path.join(dir, id(4) + '.jsonl'), [U('Write a handoff note so a fresh session can continue')].join('\n') + '\n');
    await R(`refresh()`); await sleep(500); let it = await items();
    ok(it.includes('Fix the login page'), '/clear named a chat: ' + it.slice(0, 6)); ok(it.includes('Build the sushi game'), 'stock handoff prompt named a chat'); ok(it.includes('Handoff note'), 'handoff-only chat name'); ok(it.includes('You are an autonomous worker'), 'scripted run should be shown');
    await R(`$('new').click()`); await sleep(400); const k = await R(`active`); ok(await R(`$('title').textContent`) === 'New session', 'starts as New session');
    await R(`tabs[${JSON.stringify(k)}].sessionId = ${JSON.stringify(id(1))}; syncTabTitles()`); await sleep(150); ok(await R(`tabs[${JSON.stringify(k)}].title`) === 'Fix the login page' && await R(`$('title').textContent`) === 'Fix the login page', 'open tab did not take the real title');
    await R(`closeTab(${JSON.stringify(k)})`);
  });
  await flow('32q questions on real Claude screens: folder trust, wrapped permission labels, scrolled list, multi-select Submit, stale click, repeat prompt, composer held back', async () => {
    await R(`$('new').click()`); await sleep(400);
    const screen = t => R(`new Promise(r => { const t = tabs[active]; t.term.reset(); t.term.write(${JSON.stringify(t.replace(/\n/g, '\r\n'))}, () => { scanTerm(t); r(); }); })`);
    const menu = async () => JSON.parse(await R(`JSON.stringify(tabs[active].menu)`) || 'null');
    const click = label => R(`(() => { __w.length = 0; const b = [...tabs[active].ask.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)}); if (b) b.click(); return b ? __w.join('') : 'NO BUTTON'; })()`);
    const shown = () => R(`!tabs[active].ask.hidden`), D = '\x1b[B', U = '\x1b[A', rule = '─'.repeat(40);
    await R(`window.__w = []; window.__o = ipc.send; ipc.send = (c, k, d) => { if (c === 'write') __w.push(d); else __o.call(ipc, c, k, d); }; 0`);
    // Screens below are copied from claude 2.1.358.
    await screen(rule + '\n Trust this folder?\n\n /tmp/x\n\n ❯ No, exit\n   Yes, I trust this folder\n\n enter to confirm · esc to cancel');
    ok((await menu())?.opts.map(o => o.label).join('|') === 'No, exit|Yes, I trust this folder' && await shown(), 'trust dialog has no buttons: ' + JSON.stringify(await menu()));
    await R(`tabs[active].ta.value = 'hello'; __w.length = 0; chatSend(tabs[active], active); 0`); await sleep(300);
    ok(await R(`__w.length`) === 0 && await R(`tabs[active].ta.value`) === 'hello', 'composer typed into a question: ' + JSON.stringify(await R(`__w`)));
    ok(await click('Yes, I trust this folder') === D + '\r', 'trust click keys');
    const PERM = ' Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and always allow access to\n      /tmp/cap from this project\n   3. No\n\n tab to amend · esc to cancel';
    await screen(PERM);
    ok((await menu())?.opts[1].label === 'Yes, and always allow access to /tmp/cap from this project', 'wrapped label cut: ' + JSON.stringify(await menu()));
    // the same prompt twice in a row: the buttons must come back
    ok(await click('Yes') === '\r' && !(await shown()), 'Yes click');
    ok(await click('Yes') === '', 'second click sent keys again');
    await sleep(1700); await R(`scanTerm(tabs[active]), 0`); ok(await shown(), 'identical next prompt got no buttons');
    // the screen changed between the last scan and the click: nothing is sent
    await R(`new Promise(r => { const t = tabs[active]; window.__sc = scanTerm; scanTerm = () => {}; t.term.reset(); t.term.write('Delete everything?\\r\\n❯ 1. Yes, delete\\r\\n  2. No', () => { scanTerm = __sc; r(); }); })`);
    ok(await click('Yes') === '', 'a stale button answered a different question');
    await screen(' Which plan?\n ❯ 1. Big-bang cutover: migrate everything\n      in one window\n      Freeze writes to the old system\n   ↓ 4 more\n\n enter to select · esc to cancel');
    ok((await menu())?.opts.length === 1 && await shown(), 'scrolled list: no buttons');
    ok(await R(`!!tabs[active].ask.querySelector('[data-term]')`), 'scrolled list: no way to the other options');
    const MULTI = on => rule + '\n  Which pairs?\n' + ['1. [ ] Pair A', '2. [✔] Pair B', '3. [ ] Type something else', '   Submit'].map((x, i) => (i === on ? '  ❯ ' : '    ') + x).join('\n') + '\n\n  ↑/↓ to navigate · space to toggle · esc to cancel';
    await screen(MULTI(0)); ok(await click('Submit') === D + D + D + '\r', 'multi-select has no working Submit');
    await screen(MULTI(3)); ok((await menu())?.sel === 3, 'buttons vanish with the cursor on Submit: ' + JSON.stringify(await menu()));
    await sleep(1600); await screen(MULTI(3)); ok(await click('[ ] Pair A') === U + U + U + '\r', 'option click from Submit row');
    await R(`ipc.send = __o; 0`);
  });
  await flow('Cmd+A selects the prompt, Backspace clears it', async () => {
    await R(`$('new').click()`); await sleep(400);
    const T = `tabs[active].term`, key = (k, c, meta) => R(`${T}.textarea.dispatchEvent(new KeyboardEvent('keydown', {key:${JSON.stringify(k)}, keyCode:${c}, metaKey:${!!meta}, bubbles:true, cancelable:true}))`);
    const screen = t => R(`new Promise(r => { ${T}.reset(); ${T}.write(${JSON.stringify(t)}, r); })`);
    await R(`window.__w = []; { const o = ipc.send.bind(ipc); ipc.send = (c, k, d) => { if (c === 'write') __w.push(d); else o(c, k, d); }; window.__o = o; } 0`);
    const box = 'earlier output\r\n> old line\r\n' + '─'.repeat(40) + '\r\n❯ hello big prompt\r\n  second line\r\n' + '─'.repeat(40) + '\r\n  ? for shortcuts';
    await screen(box); await key('a', 65, true);
    const sel = await R(`${T}.getSelection()`); ok(sel.includes('hello big prompt') && sel.includes('second line') && !sel.includes('old line') && !sel.includes('shortcuts'), 'selection: ' + sel);
    await key('Shift', 16); ok(await R(`${T}.hasSelection()`), 'holding Shift dropped the selection');
    const wipe = '\x7f'.repeat(sel.length) + '\x1b[3~'.repeat(sel.length);
    await key('Backspace', 8); ok((await R(`__w.join('')`)) === wipe, 'Backspace sent ' + JSON.stringify(await R(`__w`))); ok(!(await R(`${T}.hasSelection()`)), 'selection stayed after clearing');
    await R(`__w.length = 0`); await key('Backspace', 8); ok((await R(`__w.join('')`)) === '\x7f', 'second Backspace should be normal: ' + JSON.stringify(await R(`__w`)));
    await screen(box); await key('a', 65, true); await R(`__w.length = 0`); await key('x', 88); ok((await R(`__w[0]`)) === wipe, 'typing over should clear first: ' + JSON.stringify(await R(`__w`)));
    await screen(box); await key('a', 65, true); await R(`${T}.select(0, 0, 5); __w.length = 0`); await key('Backspace', 8); ok((await R(`__w.join('')`)) === '\x7f', 'a mouse selection must not arm clearing: ' + JSON.stringify(await R(`__w`)));
    await screen('Do you want to proceed?\r\n❯ 1. Yes\r\n  2. No'); await key('a', 65, true); ok(!(await R(`${T}.hasSelection()`)), 'menu picked up as a prompt');
    await R(`scanTerm(tabs[active]), 0`); ok(await R(`tabs[active].menu && tabs[active].menu.opts.length`) === 2, 'numbered menu not detected');
    await screen('Earlier reply.\r\n❯ queued message that is long\r\n  and wraps onto a second line\r\n  and a third'); await R(`scanTerm(tabs[active]), 0`);
    ok(await R(`tabs[active].menu`) === null, 'queued message read as a menu (fake bubbles)');
    await screen('← ☐ Pairs ☐ Pain point ✔ Submit →\r\n\r\nQ2: which pain point does the video sell?\r\n\r\n❯ 1. Wrinkles/fine lines (Recommended)\r\n     Five Below already took age/sun spots\r\n  2. Dark spots\r\n     Same as the reference hero\r\n  3. Type something.\r\n' + '─'.repeat(40) + '\r\n  4. Chat about this\r\n\r\nEnter to select · Tab/Arrow keys to navigate · Esc to cancel');
    await R(`scanTerm(tabs[active]), 0`); const qm = JSON.parse(await R(`JSON.stringify(tabs[active].menu)`) || 'null');
    ok(qm && qm.opts.map(o => o.label).join('|') === 'Wrinkles/fine lines (Recommended)|Dark spots|Type something.|Chat about this' && qm.sel === 0 && /Q2: which pain point/.test(qm.q), 'question menu with descriptions not read: ' + JSON.stringify(qm));
    const ty = JSON.parse(await R(`(async () => { const t = tabs[active], btn = [...t.ask.querySelectorAll('[data-opt]')].find(b => /^Type something/.test(b.textContent)); if (!btn) return JSON.stringify({ err: 'no Type button' });
      window.__sc = scanTerm; btn.click(); scanTerm = () => {}; const inp = t.ask.querySelector('.ctype'); if (!inp) return JSON.stringify({ err: 'no text box' }); inp.value = 'purple dragon'; __w.length = 0;
      t.ask.querySelector('[data-typesend]').click(); await new Promise(r => setTimeout(r, 600)); return JSON.stringify({ w: __w.join(''), hidden: t.ask.hidden }); })()`));
    await R(`scanTerm = window.__sc; 0`);
    ok(ty.w === '\x1b[B\x1b[Bpurple dragon\r' && ty.hidden, 'Type something box: ' + JSON.stringify(ty));
    for (const box of ['[ ] ', '☐ ', '[×] ']) { // multi-select question: every row has a checkbox, Type something has no full stop
      await screen('Q1: which pairs?\r\n\r\n❯ 1. [ ] Pair A\r\n  2. [ ] Pair B\r\n  3. ' + box + 'Type something\r\n' + '─'.repeat(40) + '\r\n  4. Chat about this\r\n\r\nEnter to select · Esc to cancel');
      await R(`scanTerm(tabs[active]), 0`);
      const mm = JSON.parse(await R(`(() => { const t = tabs[active], btn = [...t.ask.querySelectorAll('[data-opt]')].find(b => /Type something/.test(b.textContent)); if (!btn) return JSON.stringify({ err: 'no Type button' }); btn.click(); return JSON.stringify({ box: !!t.ask.querySelector('.ctype') }); })()`));
      ok(mm.box, 'multi-select Type something (' + box + ') must open the text box: ' + JSON.stringify(mm));
    }
    await R(`ipc.send = __o; 0`);
  });
  await flow('31 images: thumbnails sit on their own chat line inside the terminal, click enlarges, survive a redraw, never on the prompt box', async () => {
    const dir = path.join(os.homedir(), '.claude/projects/-imgs'); fs.mkdirSync(dir, { recursive: true }); const id = '33333333-3333-4333-8333-000000000001', f = path.join(dir, id + '.jsonl');
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', img = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } };
    const J = o => JSON.stringify(o) + '\n';
    fs.writeFileSync(f, J({ type: 'user', cwd: os.homedir(), message: { content: 'hi' } }) + J({ type: 'user', message: { content: [{ type: 'text', text: 'look [Image #1]' }, img] } })
      + J({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Read', input: { file_path: '/Users/x/Downloads/shot one.png' } }] } })
      + J({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: [img] }] } })
      + J({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu2', name: 'Read', input: { file_path: '/Users/x/Downloads/two.png' } }] } })
      + J({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu2', content: [img] }] } }));
    wc.setBackgroundThrottling(false); // hidden test window: no animation frames otherwise, so xterm never draws decorations
    await R(`$('new').click()`); await sleep(400); const k = JSON.stringify(await R(`active`)), T = `tabs[${k}]`;
    const w0 = await R(`${T}.el.getBoundingClientRect().width`);
    const SCREEN = '\x1b[2J\x1b[3J\x1b[H❯ look [Image #1]\r\n\r\n⏺ Reading 1 file\r\n  ⎿  Downloads/shot one.png\r\n\r\n⏺ Here is what it shows.\r\n\r\n⏺ Read 1 file, listed 1 directory (ctrl+o to expand)\r\n\r\n⏺ I opened two.png for you.\r\n' + 'reply line\r\n'.repeat(6) + '──────────\r\n❯ [Image #1] typing\r\n──────────\r\n';
    await R(`${T}.term.write(${JSON.stringify(SCREEN)}); ${T}.sessionId = '${id}'; pollImages()`); await sleep(900);
    const state = async () => JSON.parse(await R(`JSON.stringify((() => { const t = ${T}, b = t.term.buffer.active, txt = i => b.getLine(i).translateToString(true);
      const ims = [...t.el.querySelectorAll('.ximg')].map(i => { const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, ok: i.complete && i.naturalWidth === 1, tip: i.title }; });
      const vis = [...t.el.querySelectorAll('.ximg')].filter(i => i.style.display !== 'none').sort((a, c) => a.dataset.row - c.dataset.row);
      return { lines: vis.map(i => txt(+i.dataset.row).trim()), ims: ims.filter((x, n) => [...t.el.querySelectorAll('.ximg')][n].style.display !== 'none'), el: t.el.getBoundingClientRect().toJSON() }; })())`));
    let r = await state();
    ok(JSON.stringify(r.lines) === JSON.stringify(['❯ look [Image #1]', '⎿  Downloads/shot one.png', '⏺ Read 1 file, listed 1 directory (ctrl+o to expand)']), 'thumbnails on wrong lines: ' + JSON.stringify(r.lines));
    ok(r.ims.length === 3 && r.ims.every(i => i.ok && i.w <= 161 && i.h <= 73 && i.x > r.el.left && i.x < r.el.right && i.y > r.el.top && i.y < r.el.bottom), 'thumbnails not small/inside the terminal ' + JSON.stringify(r.ims));
    ok(r.ims[0] && r.ims[0].tip.startsWith('Sent by you') && r.ims[1].tip.startsWith('Opened by Claude'), 'tips');
    ok(Math.abs(await R(`${T}.el.getBoundingClientRect().width`) - w0) < 1, 'terminal lost width');
    // real mouse click on the thumbnail (hit-testing through xterm), then close
    wc.sendInputEvent({ type: 'mouseDown', x: Math.round(r.ims[1].x), y: Math.round(r.ims[1].y), button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', x: Math.round(r.ims[1].x), y: Math.round(r.ims[1].y), button: 'left', clickCount: 1 }); await sleep(200);
    ok(await R(`getComputedStyle($('lb')).display`) === 'flex', 'clicking the thumbnail did not enlarge it'); await R(`$('lb').click()`); ok(await R(`getComputedStyle($('lb')).display`) === 'none', 'enlarged image did not close');
    // Claude redraws the whole screen (resize, /clear of the screen): thumbnails come back on the new lines
    await R(`${T}.term.write(${JSON.stringify(SCREEN)})`); await sleep(700); r = await state();
    ok(r.lines.length === 3 && r.ims.length === 3, 'thumbnails lost after a redraw: ' + JSON.stringify(r.lines));
    // Claude's fullscreen mode (alternate screen, only the visible rows exist): the image hook's line anchors it; a folded "Read 1 file" alone must NOT guess
    const ALT = '\x1b[?1049h' + '\r\n'.repeat(60) + '\x1b[H\x1b[2J\r\n\r\n\r\n❯ look [Image #1]\r\n\r\n⏺ Read 1 file\r\n    PostToolUse:Read says: image: shot\r\n    one.png\r\n\r\n⏺ Read 1 file\r\n\r\n⏺ Some reply.\r\n──────────\r\n❯ \r\n──────────\r\n';
    await R(`${T}.term.resize(${T}.term.cols, ${T}.term.rows - 6)`); // like your real tab: shrunk, then fullscreen mode, so its buffer holds more lines than the screen
    await R(`${T}.term.write(${JSON.stringify(ALT)})`); await sleep(700); r = await state();
    ok(await R(`${T}.term.buffer.active.viewportY`) > 0, 'test setup: fullscreen buffer should start below line 0 here');
    ok(await R(`${T}.term.buffer.active.type`) === 'alternate', 'not on the alternate screen');
    const off = await R(`(() => { const t = ${T}, scr = t.el.querySelector('.xterm-screen'), ch = scr.getBoundingClientRect().height / t.term.rows, top = scr.getBoundingClientRect().top, vy = t.term.buffer.active.viewportY;
      return [...t.el.querySelectorAll('.ximg')].filter(i => i.style.display !== 'none').map(i => Math.round((i.getBoundingClientRect().top - top - 2) / ch - (+i.dataset.row - vy))); })()`);
    ok(off.length && off.every(d => d === 0), 'thumbnail drawn on the wrong row (rows off: ' + off + ')');
    ok(JSON.stringify(r.lines) === JSON.stringify(['❯ look [Image #1]', 'PostToolUse:Read says: image: shot']), 'fullscreen mode thumbnails: ' + JSON.stringify(r.lines));
    await R(`${T}.term.write('\x1b[?1049l'); ${T}.fit.fit()`); await sleep(500);
    await R(`${T}.sessionId = '33333333-3333-4333-8333-000000000002'; pollImages()`); await sleep(400); ok((await state()).ims.length === 0, '/clear kept the old images');
    await R(`closeTab(${k})`);
  });
  await flow('32 new tab opened in split view: the pty gets the pane size, typing reaches it', async () => {
    // 2026-11-08: new tabs sometimes opened garbled until a layout switch. The tab's resize to its pane was dropped while the pty was still starting.
    await R(`document.querySelector('#layouts [data-l="cols2"]').click()`); await sleep(200);
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const k = await R(`active`); await R(`ipc.send('write', active, 'ping\\r')`); await sleep(700);
    const r = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[active], b = t.term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true) + '\\n';
      return { cols: t.term.cols, rows: t.term.rows, got: (s.match(/GOT:ping SIZE:(\\d+) (\\d+)/) || []).slice(1).map(Number), inPane: panes.includes(active) }; })())`));
    ok(r.inPane && r.got.length === 2, 'typing did not reach the new tab ' + JSON.stringify(r));
    ok(r.got[0] === r.rows && r.got[1] === r.cols, `pty size ${r.got[1]}x${r.got[0]} vs xterm ${r.cols}x${r.rows}`);
    await R(`closeTab(${JSON.stringify(k)})`); await R(`document.querySelector('#layouts [data-l="one"]').click()`); await sleep(200);
  });
  await flow('32b chat view: composer sends text + Enter to the pty, ⌘T flips terminal/chat, transcript lines render', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const k = await R(`active`), key = JSON.stringify(k);
    ok(await R(`tabs[${key}].mode === 'term' && tabs[${key}].chatEl.hidden`), 'sandbox view:term should start in terminal view');
    await R(`setView(tabs[${key}], 'chat')`);
    ok(await R(`tabs[${key}].mode === 'chat' && !tabs[${key}].chatEl.hidden`), 'setView chat did not show the chat overlay');
    const grow = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}], ta = t.ta, h0 = ta.offsetHeight; const sb = () => ta.offsetWidth - ta.clientWidth;
      const s0 = sb(); ta.value = 'x\\n'.repeat(3); ta.dispatchEvent(new Event('input')); const h1 = ta.offsetHeight, s1 = sb();
      ta.value = 'x\\n'.repeat(200); ta.dispatchEvent(new Event('input')); const h2 = ta.offsetHeight, s2 = sb(); ta.value = ''; ta.dispatchEvent(new Event('input'));
      return { max: Math.max(180, t.chatEl.clientHeight * 0.45), h0, h1, h2, s0, s1, s2, h3: ta.offsetHeight, s3: sb() }; })())`)); console.log('composer ' + JSON.stringify(grow));
    ok(grow.h1 > grow.h0 + 20 && grow.s1 === 0, 'long text: box did not grow, or scrollbar showed');
    ok(grow.h2 < grow.max + 2 && grow.h2 > grow.h1 && grow.s2 > 0, 'past max height: should cap and show a scrollbar'); ok(grow.h3 === grow.h0 && grow.s0 === 0 && grow.s3 === 0, 'empty box: back to one line, no scrollbar');
    await R(`(() => { const t = tabs[${key}]; t.ta.value = 'hello chat'; t.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(700);
    const r = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}], b = t.term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true) + '\\n'; return { got: /GOT:hello chat SIZE:/.test(s), ta: t.ta.value }; })())`));
    ok(r.got, 'composer text + Enter did not reach the pty as "hello chat\\r"'); ok(r.ta === '', 'composer not cleared after send');
    const cmdT = `window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', metaKey: true, bubbles: true, cancelable: true })); [tabs[${key}].mode, tabs[${key}].chatEl.hidden]`;
    ok(JSON.stringify(await R(cmdT)) === '["term",true]', '⌘T from chat should show the terminal');
    ok(JSON.stringify(await R(cmdT)) === '["chat",false]', '⌘T from terminal should show the chat');
    // transcript: a sandbox jsonl, tab pointed at it, one poll
    const sid = '44444444-4444-4444-8444-000000000001', dir = path.join(os.homedir(), '.claude/projects/-chatfix'); fs.mkdirSync(dir, { recursive: true });
    const line = (type, content) => JSON.stringify({ type, message: { role: type, content }, uuid: Math.random().toString(36), timestamp: new Date().toISOString() });
    fs.writeFileSync(path.join(dir, sid + '.jsonl'), line('user', 'question from user') + '\n' + line('assistant', [{ type: 'text', text: 'answer from claude' }]) + '\n');
    await R(`(async () => { const t = tabs[${key}]; t.sessionId = '${sid}'; await pollChat(t); })()`);
    const m = JSON.parse(await R(`JSON.stringify([...tabs[${key}].chatEl.querySelectorAll('.cme')].map(e => e.textContent).concat([...tabs[${key}].chatEl.querySelectorAll('.cbody')].map(e => e.textContent.trim())))`));
    ok(m.includes('question from user') && m.includes('answer from claude'), 'transcript did not render as .cme/.cbody ' + JSON.stringify(m));
    // copy button on text blocks (2026-12-13): the exact block text, nothing else; your real clipboard is stubbed out
    const fence = '```\nHi there, line one\n\n  indented & <two>\n```';
    const cp = await R(`(async () => { const real = navigator.clipboard.writeText; let got = null; navigator.clipboard.writeText = async s => { got = s; };
      const d = document.createElement('div'); d.className = 'cbody'; d.innerHTML = md(${JSON.stringify(fence)}); tabs[${key}].col.appendChild(d);
      const b = d.querySelector('[data-copy]'); if (b) b.click(); await new Promise(r => setTimeout(r, 50));
      const out = [got, !!b && b.classList.contains('ok')]; navigator.clipboard.writeText = real; d.remove(); return JSON.stringify(out); })()`);
    ok(cp === JSON.stringify(['Hi there, line one\n\n  indented & <two>', true]), 'copy button: ' + cp);
    const chip = await R(`(async () => { const real = navigator.clipboard.writeText; let got = null; navigator.clipboard.writeText = async s => { got = s; };
      const d = document.createElement('div'); d.className = 'cbody'; d.innerHTML = md('mail \`a@b.co\` now'); tabs[${key}].col.appendChild(d);
      d.querySelector('code').click(); await new Promise(r => setTimeout(r, 50)); navigator.clipboard.writeText = real; d.remove(); return got; })()`);
    ok(chip === 'a@b.co', 'click-to-copy chip: ' + chip);
    // sent-bubble dedupe (2026-11-10, "double texts"): a mid-turn message lands as a queued_command attachment, not a user line;
    // each transcript copy must clear only ITS own pending bubble, so a stale one can't make the next message show twice.
    const send = s => R(`(() => { const t = tabs[${key}]; t.ta.value = ${JSON.stringify(s)}; chatSend(t, ${key}); })()`);
    const bubbles = () => R(`JSON.stringify([...tabs[${key}].col.querySelectorAll('.cme')].map(e => (e.classList.contains('pend') ? 'P:' : '') + (e.dataset.text || e.firstChild.textContent)))`).then(JSON.parse);
    await send('mid turn msg'); fs.appendFileSync(path.join(dir, sid + '.jsonl'), JSON.stringify({ type: 'attachment', attachment: { type: 'queued_command', prompt: 'mid turn msg', commandMode: 'prompt', origin: { kind: 'human' } }, uuid: 'q1', timestamp: new Date().toISOString() }) + '\n');
    await R(`(async () => { await pollChat(tabs[${key}]); })()`); let bb = await bubbles();
    ok(bb.filter(x => x === 'mid turn msg').length === 1 && !bb.includes('P:mid turn msg'), 'mid-turn message: ' + JSON.stringify(bb));
    await send('stale one'); await send('next msg'); fs.appendFileSync(path.join(dir, sid + '.jsonl'), line('user', 'next msg') + '\n');
    await R(`(async () => { await pollChat(tabs[${key}]); })()`); bb = await bubbles();
    ok(bb.filter(x => /next msg$/.test(x)).length === 1, 'next message shows twice: ' + JSON.stringify(bb));
    // background job: "1 still running" line shows while it runs (visible, not just set), hides on its <task-notification>
    const bgState = `JSON.stringify((() => { const e = tabs[${key}].bgEl, r = e.getBoundingClientRect(); return { on: !e.hidden && r.height > 0 && getComputedStyle(e).display !== 'none', txt: e.textContent }; })())`;
    fs.appendFileSync(path.join(dir, sid + '.jsonl'), line('assistant', [{ type: 'tool_use', id: 'toolu_bg1', name: 'Bash', input: { command: 'sleep 60', description: 'Wait for clip takes', run_in_background: true } }]) + '\n'
      + line('user', [{ type: 'tool_result', tool_use_id: 'toolu_bg1', content: 'Command running in background with ID: b1.' }]) + '\n');
    await R(`(async () => { await pollChat(tabs[${key}]); })()`);
    const b1 = JSON.parse(await R(bgState)); console.log('bg running ' + JSON.stringify(b1));
    ok(b1.on && /^1 still running: Shell · Wait for clip takes/.test(b1.txt), 'background job not shown as still running ' + JSON.stringify(b1));
    fs.appendFileSync(path.join(dir, sid + '.jsonl'), JSON.stringify({ type: 'queue-operation', operation: 'enqueue', content: '<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>toolu_bg1</tool-use-id>\n<status>completed</status>\n</task-notification>' }) + '\n');
    await R(`(async () => { await pollChat(tabs[${key}]); })()`);
    const b2 = JSON.parse(await R(bgState)); ok(!b2.on, 'still-running line did not hide after the job finished ' + JSON.stringify(b2));
    // reply check (2026-12-23): 3+ questions as the first reply to a prompt Enhance wrote warns once; an ordinary prompt never does
    const turn = async (u, a) => { fs.appendFileSync(path.join(dir, sid + '.jsonl'), line('user', u) + '\n' + line('assistant', [{ type: 'text', text: a }]) + '\n'); await R(`(async () => { await pollChat(tabs[${key}]); })()`); return R(`tabs[${key}].col.querySelectorAll('.askwarn').length`); };
    const asks = 'Which site?\nWhat colour?\nWhen do you need it?';
    ok(await turn('plain prompt', asks) === 0, 'warned on a plain prompt'); await R(`tabs[${key}].enhanced = 'IMPROVED'; 0`); ok(await turn('another plain one', asks) === 0, 'warned on a plain prompt after an Enhance');
    ok(await turn('IMPROVED\nbuild it', 'On it. Did you know? Started.\n```\nx ?\ny ?\nz ?\n```') === 0, 'warned on a reply that started');
    ok(await turn('IMPROVED\nRead the file', asks) === 1, 'no warning for three questions after an improved prompt');
    ok(await turn('\n\n<pasted_content id="ab12">\nIMPROVED\nbuild it all\n</pasted_content id="ab12">', asks) === 2, 'no warning when the improved prompt arrived as a paste');
    fs.appendFileSync(path.join(dir, sid + '.jsonl'), line('user', 'IMPROVED\nbuild it') + '\n' + [1, 2, 3].map(n => line('assistant', [{ type: 'tool_use', id: 'toolu_w' + n, name: 'Read', input: {} }])).join('\n') + '\n' + line('assistant', [{ type: 'text', text: asks }]) + '\n');
    await R(`(async () => { await pollChat(tabs[${key}]); })()`);
    ok(await R(`tabs[${key}].col.querySelectorAll('.askwarn').length`) === 2, 'warned after the work had started');
    ok(await turn('IMPROVED\nbuild that', '1. **Which site?** My pick: the shop.\n2. Which colour? (default: blue)\n3. When? Friday?') === 3, 'no warning for questions that carry a pick');
    await R(`closeTab(${key})`);
  });
  // Pane tree (2026-11-08): drag tabs between panes, resize each pane on its own, no pane cap, split any pane.
  const PT = `const box = k => { const r = tabs[k].el.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
    const fitted = () => panes.every(k => { const t = tabs[k], d = t.fit.proposeDimensions(); return d.cols === t.term.cols && d.rows === t.term.rows; });
    const drag = (el, x0, y0, x1, y1) => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: x0, clientY: y0 })); window.dispatchEvent(new MouseEvent('mousemove', { clientX: (x0 + x1) / 2, clientY: (y0 + y1) / 2 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: x1, clientY: y1 })); window.dispatchEvent(new MouseEvent('mouseup', { clientX: x1, clientY: y1 })); };`;
  const P = js => R(`(() => { ${PT} ${js} })()`);
  await flow('32c chat view: Images button + gallery per session, Enter alone sends a pasted image', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)); await R(`setView(tabs[${key}], 'chat')`);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    ok(await R(`tabs[${key}].igBtn.hidden`), 'Images button should hide when the session has no images');
    await R(`(() => { const t = tabs[${key}]; t.imgs = [{ src: '${png}', hint: 'a.png', opened: true }, { src: '${png}', hint: '[Image #1]', opened: false }]; drawGallery(t); t.igBtn.click(); })()`);
    const g = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}]; return { btn: t.igBtn.textContent, hid: t.igBtn.hidden, open: !t.gal.hidden, caps: [...t.gal.querySelectorAll('figcaption')].map(x => x.textContent) }; })())`));
    ok(!g.hid && g.btn === 'Images (2)' && g.open && g.caps[0].startsWith('Sent by you') && g.caps[1].startsWith('Opened by Claude'), 'gallery: ' + JSON.stringify(g));
    await R(`tabs[${key}].gal.querySelector('img').click()`); ok(await R(`!$('lb').hidden`), 'click on a gallery image did not enlarge it'); await R(`$('lb').hidden = true`);
    await R(`(() => { const t = tabs[${key}]; t.attach = true; t.ta.value = ''; t.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(700);
    ok(await R(`tabs[${key}].attach === false`), 'Enter on an empty box with a pasted image did not send');
    await R(`(() => { const t = tabs[${key}]; t.ta.value = ''; t.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`);
    ok(await R(`tabs[${key}].ta.value === ''`), 'empty Enter with nothing attached should do nothing');
  });
  await flow('33 drag tabs: a pane head onto another pane swaps them, a sidebar tab onto a pane edge splits only that pane', async () => {
    while (await R(`Object.keys(tabs).length`) < 3) { await R(`$('new').click()`); await sleep(300); }
    await R(`document.querySelector('#layouts [data-l="cols2"]').click()`); await sleep(200);
    const before = await R(`[...panes]`);
    await P(`const h = document.querySelector('.paneHead[data-key="' + panes[1] + '"]').getBoundingClientRect(), b = box(panes[0]); drag(document.querySelector('.paneHead[data-key="' + panes[1] + '"]'), h.left + 20, h.top + 10, b.l + b.w / 2, b.t + b.h / 2);`); await sleep(200);
    ok(JSON.stringify(await R(`panes`)) === JSON.stringify([before[1], before[0]]), 'head drop on the middle did not swap ' + JSON.stringify([before, await R(`panes`)]));
    const r = JSON.parse(await P(`const out = Object.keys(tabs).find(k => !panes.includes(k)), w0 = box(panes[0]).w, w1 = box(panes[1]).w, b = box(panes[1]), row = document.querySelector('#list .it[data-key="' + out + '"]').getBoundingClientRect();
      drag(document.querySelector('#list .it[data-key="' + out + '"]'), row.left + 30, row.top + 8, b.l + b.w - 5, b.t + b.h / 2);
      return JSON.stringify({ out, w0, w1, panes, a: box(panes[0]).w, b: box(panes[1]).w, c: panes[2] && box(panes[2]).w, fitted: fitted(), zone: $('dropZone').hidden, layout });`));
    ok(r.panes.length === 3 && r.panes[2] === r.out, 'sidebar tab dropped on the right edge is not the new right pane ' + JSON.stringify(r));
    ok(Math.abs(r.a - r.w0) < 2 && Math.abs(r.b - r.w1 / 2) < 12 && Math.abs(r.c - r.w1 / 2) < 12, 'edge drop should halve only the pane it landed on ' + JSON.stringify(r));
    ok(r.fitted && r.zone && r.layout === null, 'after drop: fitted/zone hidden/layout custom ' + JSON.stringify(r));
  });
  await flow('34 each pane resizes on its own: the top divider of 2x2 leaves the bottom row alone', async () => {
    while (await R(`Object.keys(tabs).length`) < 4) { await R(`$('new').click()`); await sleep(300); }
    await R(`document.querySelector('#layouts [data-l="grid4"]').click()`); await sleep(200);
    const r = JSON.parse(await P(`const w = panes.map(k => box(k).w), d = [...document.querySelectorAll('.divider.x')].map(e => e.getBoundingClientRect()).sort((a, b) => a.top - b.top)[0];
      drag(document.querySelector('.divider.x'), d.left + 2, d.top + d.height / 2, d.left - 150, d.top + d.height / 2);
      return JSON.stringify({ n: document.querySelectorAll('.divider.x').length, w, w2: panes.map(k => box(k).w), fitted: fitted() });`));
    ok(r.n === 2, 'grid4 should have one vertical divider per row, got ' + r.n);
    const hit = JSON.parse(await P(`Object.values(tabs).forEach(t => setView(t, 'chat'));
      const bad = [...document.querySelectorAll('.divider')].filter(d => { const b = d.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width * (b.width > b.height ? .25 : .5), b.top + b.height * (b.height > b.width ? .25 : .5)); return e !== d; }).length; // off-centre: in 2x2 the middle is where two dividers cross
      return JSON.stringify({ bad, all: document.querySelectorAll('.divider').length });`));
    ok(hit.bad === 0, 'dividers covered by the chat view, the mouse cannot grab them ' + JSON.stringify(hit));
    ok(r.w2[0] < r.w[0] - 100 && r.w2[1] > r.w[1] + 100, 'top row did not resize ' + JSON.stringify(r));
    ok(Math.abs(r.w2[2] - r.w[2]) < 2 && Math.abs(r.w2[3] - r.w[3]) < 2, 'bottom row moved with the top divider ' + JSON.stringify(r)); ok(r.fitted, 'not refitted');
  });
  await flow('34c one pane changes height on its own: the left half of the 2x2 row divider leaves the right column alone, even after a row was resized', async () => {
    await R(`document.querySelector('#layouts [data-l="grid4"]').click()`); await sleep(200);
    await P(`const d = [...document.querySelectorAll('.divider.x')].map(e => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].top - b[1].top)[0]; drag(d[0], d[1].left + 2, d[1].top + 20, d[1].left - 60, d[1].top + 20); return '1';`); // rows no longer line up
    const r = JSON.parse(await P(`const ks = [...panes], h = ks.map(k => box(k).h), segs = [...document.querySelectorAll('.divider.y')].map(e => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].left - b[1].left);
      const [el, b] = segs[0]; const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === el;
      drag(el, b.left + b.width / 2, b.top + 2, b.left + b.width / 2, b.top - 120);
      return JSON.stringify({ segs: segs.length, at, h, h2: ks.map(k => box(k).h), fitted: fitted() });`));
    ok(r.segs === 2, 'grid4 row divider should come in 2 pieces, got ' + r.segs); ok(r.at, 'left piece is covered');
    ok(r.h2[0] < r.h[0] - 80 && r.h2[2] > r.h[2] + 80, 'left column did not change height ' + JSON.stringify(r));
    ok(Math.abs(r.h2[1] - r.h[1]) < 2 && Math.abs(r.h2[3] - r.h[3]) < 2, 'right column moved too ' + JSON.stringify(r)); ok(r.fitted, 'not refitted');
  });
  await flow('34d 2 panes on top, 3 below: the left piece of the row divider changes only the left column', async () => {
    while (await R(`Object.keys(tabs).length`) < 5) { await R(`$('new').click()`); await sleep(300); }
    await R(`(() => { const L = () => ({ k: null }); tree = { d: 'y', r: [0.48, 0.52], c: [{ d: 'x', r: [0.527, 0.473], c: [L(), L()] }, { d: 'x', r: [0.251, 0.251, 0.498], c: [L(), L(), L()] }] }; layout = null; applyLayout(); })()`); await sleep(200);
    const r = JSON.parse(await P(`const ks = [...panes], h = ks.map(k => box(k).h), segs = [...document.querySelectorAll('.divider.y')].map(e => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].left - b[1].left);
      const [el, b] = segs[0]; drag(el, b.left + b.width / 2, b.top + 2, b.left + b.width / 2, b.top - 100);
      return JSON.stringify({ segs: segs.length, n: ks.length, h, h2: ks.map(k => box(k).h), fitted: fitted() });`));
    ok(r.n === 5 && r.segs === 2, 'expected 5 panes and 2 pieces ' + JSON.stringify(r));
    ok(r.h2[0] < r.h[0] - 60 && r.h2[2] > r.h[2] + 60 && r.h2[3] > r.h[3] + 60, 'left column did not change height ' + JSON.stringify(r));
    ok(Math.abs(r.h2[1] - r.h[1]) < 2 && Math.abs(r.h2[4] - r.h[4]) < 2, 'right column moved too ' + JSON.stringify(r)); ok(r.fitted, 'not refitted');
    await R(`document.querySelector('#layouts [data-l="grid4"]').click()`); await sleep(200); // flow 35 starts from 2x2
  });
  await flow('35 more than 4 panes: Cmd+D / Shift+Cmd+D split the focused pane, 6 sessions on screen, all fitted, none overlapping', async () => {
    while (await R(`Object.keys(tabs).length`) < 6) { await R(`$('new').click()`); await sleep(300); }
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', metaKey: true, bubbles: true }))`); await sleep(100);
    await R(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', metaKey: true, shiftKey: true, bubbles: true }))`); await sleep(200);
    const r = JSON.parse(await P(`const b = panes.map(box); return JSON.stringify({ n: leaves().length, panes: panes.length, b, fitted: fitted(), heads: document.querySelectorAll('.paneHead').length, on: document.querySelectorAll('#layouts .on').length });`));
    const apart = (a, b) => a.l + a.w <= b.l + 1 || b.l + b.w <= a.l + 1 || a.t + a.h <= b.t + 1 || b.t + b.h <= a.t + 1;
    ok(r.n === 6 && r.panes === 6 && r.heads === 6, 'panes ' + JSON.stringify(r)); ok(r.b.every((x, i) => r.b.every((y, j) => i === j || apart(x, y))) && r.b.every(x => x.w > 60 && x.h > 30), 'overlap/size ' + JSON.stringify(r.b));
    ok(r.fitted, 'not every pane fitted'); ok(r.on === 0, 'a preset button still shows as current after a manual split');
  });
  await flow('36 split a pane from its head, close the pane (session keeps running), layout survives a reload', async () => {
    await R(`document.querySelector('#layouts [data-l="cols2"]').click()`); await sleep(200);
    const r = JSON.parse(await P(`const k0 = panes[0], k1 = panes[1], h0 = box(k0).h, w1 = box(k1).w; document.querySelector('.paneHead[data-key="' + k0 + '"] [data-split="y"]').click();
      const after = { n: leaves().length, h0s: box(k0).h, w1b: box(k1).w, newK: panes.find(k => k !== k0 && k !== k1) };
      document.querySelector('.paneHead[data-key="' + after.newK + '"] [data-closepane]').click();
      return JSON.stringify({ h0, w1, ...after, n2: leaves().length, h0c: box(k0).h, stillOpen: !!tabs[after.newK], gone: !panes.includes(after.newK) });`));
    ok(r.n === 3 && r.newK && Math.abs(r.h0s - r.h0 / 2) < 30, 'split down should add a pane under it and halve it ' + JSON.stringify(r));
    ok(Math.abs(r.w1b - r.w1) < 2, 'splitting the left pane moved the right one ' + JSON.stringify(r));
    ok(r.n2 === 2 && r.stillOpen && r.gone && Math.abs(r.h0c - r.h0) < 2, 'close pane ' + JSON.stringify(r));
    await R(`splitActive('y')`); await sleep(100);
    const saved = await R(`JSON.stringify(tree)`); await R(`tree = { k: null }; layout = 'one'; loadSplit(); applyLayout()`); await sleep(100);
    ok(await R(`JSON.stringify(tree)`) === saved && await R(`leaves().length`) === 3, 'tree not restored from storage');
    await R(`localStorage.setItem('split', JSON.stringify({ layout: 'grid4', panes: [], ratios: { a: .5, b: .5 } })); loadSplit(); applyLayout()`); await sleep(100);
    ok(await R(`leaves().length === 4 && layout === 'grid4'`), 'old saved layout format not mapped onto the tree');
    // ★ my layout: right-click saves the shape + ratios, click brings the exact sizes back
    await R(`document.querySelector('#layouts [data-l="grid4"]').click()`); await sleep(200);
    await R(`tree.r = [0.3, 0.7]; tree.c[0].r = [0.2, 0.8]; tree.c[1].r = [0.65, 0.35]; applyLayout()`); await sleep(100);
    await R(`$('mine').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`); await sleep(100);
    await R(`document.querySelector('#layouts [data-l="one"]').click()`); await sleep(200);
    await R(`document.querySelector('#layouts [data-l="mine"]').click()`); await sleep(200);
    ok(await R(`leaves().length === 4 && layout === 'mine' && JSON.stringify([tree.r, tree.c[0].r, tree.c[1].r]) === '[[0.3,0.7],[0.2,0.8],[0.65,0.35]]' && $('mine').classList.contains('on')`), 'star layout did not restore the saved sizes');
    ok(await R(`/Click: .*saved layout/.test($('mine').title) && /Right-click: save/.test($('mine').title)`), 'star tooltip does not say what click and right-click do');
    await R(`$('nPanes').value = 5; $('nPanes').dispatchEvent(new Event('change'))`); await sleep(200);
    ok(await R(`leaves().length === 5 && $('nPanes').value === '5' && gridTree(5).c.length === 2 && gridTree(5).c[1].c.length === 2`), 'number box should lay out 5 evenly (3+2) and show 5');
    await R(`$('addPane').click()`); await sleep(100);
    ok(await R(`leaves().length === 6 && $('nPanes').value === '6'`), '+ button should add one pane');
    await R(`document.querySelector('#layouts [data-l="one"]').click()`); await sleep(200);
  });
  await flow('37 desks: Desk 2, 3 and 4 have their own panes, desk-1 sessions never show there, sidebar click jumps to the right desk, survives a reload', async () => {
    await R(`document.querySelector('#layouts [data-l="cols2"]').click()`); await sleep(200);
    const r = JSON.parse(await P(`const d1 = [...panes]; document.querySelector('#desks [data-desk="1"]').click();
      const a = { d1, desk: desk, p2: [...panes], vis: d1.map(k => tabs[k].el.style.visibility), on: document.querySelector('#desks .on').dataset.desk };
      show(d1[0]); const b = { desk: desk, p: [...panes] }; show(a.p2[0]); const c = { desk: desk, p: [...panes] };
      document.querySelector('#desks [data-desk="2"]').click(); const e = { desk: desk, p: [...panes], on: document.querySelector('#desks .on').dataset.desk }; show(d1[0]); const f = { desk: desk }; show(a.p2[0]);
      return JSON.stringify({ ...a, b, c, e, f });`));
    ok(r.d1.length === 2 && r.desk === 1 && r.on === '1', 'Desk 2 button ' + JSON.stringify(r));
    const lit = JSON.parse(await P(`const k = saved[0] && leaves(saved[0].tree).map(l => l.k).find(Boolean), t = tabs[k], keep = liveState;
      liveState = { byId: {}, byPid: { [t.pid]: { status: 'waiting', pid: t.pid } } }; lightDesks(); const cls = [...document.querySelectorAll('#desks [data-desk]')].map(b => b.classList.contains('needs'));
      liveState = { byId: {}, byPid: {} }; lightDesks(); const off = [...document.querySelectorAll('#desks [data-desk]')].some(b => b.classList.contains('needs')); liveState = keep; lightDesks(); return JSON.stringify({ cls, off });`));
    ok(lit.cls[0] && !lit.cls[1] && !lit.cls[2] && !lit.cls[3] && !lit.off, 'Desk 1 button should flash while a Desk 1 chat waits (only then) ' + JSON.stringify(lit));
    ok(r.p2.length === 1 && !r.d1.includes(r.p2[0]) && r.vis.every(v => v === 'hidden'), 'desk-1 sessions leaked onto Desk 2 ' + JSON.stringify(r));
    ok(r.b.desk === 0 && JSON.stringify(r.b.p) === JSON.stringify(r.d1), 'clicking a desk-1 session should jump back to Desk 1 unchanged ' + JSON.stringify(r));
    ok(r.c.desk === 1 && r.c.p[0] === r.p2[0], 'clicking a Desk 2 session should jump to Desk 2 ' + JSON.stringify(r));
    ok(r.e.desk === 2 && r.e.on === '2' && !r.e.p.some(k => r.d1.includes(k) || k === r.p2[0]) && r.f.desk === 0, 'Desk 3 ' + JSON.stringify(r));
    const g = JSON.parse(await P(`document.querySelector('#desks [data-desk="3"]').click(); const x = { desk: desk, on: document.querySelector('#desks .on').dataset.desk, n: document.querySelectorAll('#desks [data-desk]').length, p: [...panes] }; document.querySelector('#desks [data-desk="0"]').click(); return JSON.stringify(x);`));
    ok(g.n === 4 && g.desk === 3 && g.on === '3' && g.p.every(k => !r.d1.includes(k) && k !== r.p2[0]), 'Desk 4 ' + JSON.stringify(g));
    const sv = await R(`JSON.stringify([desk, tree, saved])`); await R(`tree = { k: null }; saved = [null, { tree: { k: null }, layout: 'one' }, { tree: { k: null }, layout: 'one' }, { tree: { k: null }, layout: 'one' }]; desk = 0; loadSplit(); applyLayout()`); await sleep(100);
    ok(await R(`JSON.stringify([desk, tree, saved])`) === sv, 'desks not restored from storage');
    await R(`document.querySelector('#desks [data-desk="0"]').click()`); await sleep(100);
    ok(await R(`desk === 0 && panes.length === 2`), 'Desk 1 button');
    await R(`document.querySelector('#layouts [data-l="one"]').click()`); await sleep(200);
  });
  await flow('38 sidebar resizes: drag its edge narrower, panes widen, double-click resets, width saved', async () => {
    const r = JSON.parse(await P(`const sw = () => $('side').getBoundingClientRect().width, g = $('sideGrip').getBoundingClientRect(), hit = document.elementFromPoint(g.left + 3, innerHeight / 2) === $('sideGrip');
      const w0 = sw(), t0 = $('terms').getBoundingClientRect().width;
      $('sideGrip').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: w0 })); dispatchEvent(new MouseEvent('mousemove', { clientX: 200 })); dispatchEvent(new MouseEvent('mouseup', {}));
      const w1 = sw(), t1 = $('terms').getBoundingClientRect().width, saved = localStorage.getItem('sideW');
      dispatchEvent(new MouseEvent('mousemove', { clientX: 400 })); const w2 = sw();
      $('sideGrip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return JSON.stringify({ hit, w0, w1, w2, t0, t1, saved, w3: sw(), fitted: fitted() });`));
    ok(r.hit, 'the grip is covered by something else ' + JSON.stringify(r));
    ok(r.w0 === 300 && r.w1 === 200 && r.t1 > r.t0 + 90 && r.saved === '200', 'drag narrower ' + JSON.stringify(r));
    ok(r.w2 === 200, 'kept resizing after mouseup ' + JSON.stringify(r)); ok(r.w3 === 300 && r.fitted, 'double-click reset / fit ' + JSON.stringify(r));
  });
  await flow('39 model/effort picker: sends the command, holds the Settings default, never types into a question', async () => {
    await R(`saveSetting('model', 'opus').then(() => saveSetting('effortLevel', 'medium'))`);
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const scr = () => R(`(() => { const b = tabs[active].term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true) + '\\n'; return s; })()`);
    const pickSel = (id, v) => R(`$('${id}').value = '${v}'; $('${id}').dispatchEvent(new Event('change')); 0`);
    const edit = f => { const j = JSON.parse(fs.readFileSync(SETF, 'utf8')); f(j); fs.writeFileSync(SETF, JSON.stringify(j, null, 2)); }, cur = () => JSON.parse(fs.readFileSync(SETF, 'utf8'));
    ok(await R(`!$('mdl').hidden && $('mdlSel').value === 'opus' && $('effSel').value === 'medium' && $('mdl').getBoundingClientRect().width > 60`), 'picker not showing the defaults');
    await pickSel('mdlSel', 'fable'); await sleep(900); ok(/GOT:\/model fable/.test(await scr()), '/model fable not sent');
    edit(j => { j.model = 'fable'; }); await sleep(2600); ok(cur().model === 'opus', 'default model not put back: ' + cur().model); // what Claude Code's /model does to the file
    await pickSel('effSel', 'high'); await sleep(900); ok(/GOT:\/effort high/.test(await scr()), '/effort high not sent');
    edit(j => { j.modelSettings = { ...(j.modelSettings || {}), 'claude-fable-5-2': { effortLevel: 'high' } }; }); await sleep(2600);
    ok(cur().effortLevel === 'medium' && Object.values(cur().modelSettings).every(m => m.effortLevel === 'medium'), 'default effort not put back: ' + JSON.stringify(cur().modelSettings));
    ok(await R(`$('mdlSel').value === 'fable' && $('effSel').value === 'high'`), 'picker forgot this session\'s pick');
    await R(`tabs[active].menu = { sel: 1, opts: ['Yes', 'No'] }; $('mdlSel').value = 'haiku'; $('mdlSel').dispatchEvent(new Event('change')); tabs[active].menu = null; 0`); await sleep(900);
    ok(!/GOT:\/model haiku/.test(await scr()), 'typed into a session that was showing a question'); ok(await R(`$('mdlSel').value === 'fable'`), 'picker did not go back after the blocked pick');
    // A question that shows up after the pick, before the command is typed (0 ms) or before its Enter (60 ms).
    const ask = "tabs[active].term.write('\\r\\n❯ 1. Yes\\r\\n  2. No\\r\\n')", unask = async () => { await R(`ipc.send('write', active, '\\x15'); tabs[active].term.write('\\x1b[2J\\x1b[H', () => scanTerm(tabs[active])); 0`); await sleep(400); };
    await R(`${ask}; $('mdlSel').value = 'haiku'; $('mdlSel').dispatchEvent(new Event('change')); 0`); await sleep(900);
    ok(!/\/model haiku/.test(await scr()), 'typed the command into a question that came up after the pick'); ok(await R(`$('mdlSel').value === 'fable' && /waiting on a question/.test($('tip').textContent)`), 'no tip / picker not put back');
    await unask();
    await R(`$('effSel').value = 'low'; $('effSel').dispatchEvent(new Event('change')); setTimeout(() => ${ask}, 60); 0`); await sleep(900);
    ok(/\/effort low/.test(await scr()) && !/GOT:\/effort low/.test(await scr()), 'Enter pressed into a question that came up before it'); ok(await R(`$('effSel').value === 'high'`), 'effort picker not put back'); ok(await R(`tabs[active].left === '/effort low'`), 'the half-typed command was not remembered');
    await unask();
    // The command typed before the block must not stay in the prompt box: once the question is gone and the box holds exactly it, it is erased.
    const erased = box => R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H──────────\\r\\n❯ ${box}\\r\\n──────────', () => { const sent = [], send = ipc.send; ipc.send = (c, k, d) => sent.push(d); tabs[active].left = '/effort low'; unleft(active); ipc.send = send; done(sent.join('')); }))`);
    ok((await erased('/effort low and more')) === '', 'erased text the user added to');
    ok((await erased('/effort low\\r\\n  my second line')) === '', 'erased into a second line the user typed');
    ok((await erased('/effort low')) === '\x7f'.repeat(11), 'the blocked command was left in the prompt box');
    // Through pick(): right after erasing, the box still shows the old command, which must not be taken for a draft (ctrl+s on it).
    const viaPick = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H──────────\\r\\n❯ /effort low\\r\\n──────────', () => { const sent = [], send = ipc.send, k = active, t = tabs[k]; ipc.send = (c, i, d) => sent.push(d); t.left = '/effort low'; pick('model', '/model', 'haiku'); tabs[k] = { ...t }; setTimeout(() => { tabs[k] = t; ipc.send = send; done(sent.join('')); }, 600); }))`);
    ok(viaPick === '\x7f'.repeat(11), 'a pick after a blocked one sent more than the erase: ' + JSON.stringify(viaPick));
    // The 1.5 s poll erased it just before the pick: the box still shows it, so no ctrl+s.
    const polled = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H──────────\\r\\n❯ /effort low\\r\\n──────────', () => { const sent = [], send = ipc.send, k = active, t = tabs[k]; ipc.send = (c, i, d) => sent.push(d); t.left = '/effort low'; unleft(k); pick('model', '/model', 'haiku'); tabs[k] = { ...t }; setTimeout(() => { tabs[k] = t; ipc.send = send; done(sent.join('')); }, 600); }))`);
    ok(polled === '\x7f'.repeat(11), 'a pick right after the poll erased sent more than the erase: ' + JSON.stringify(polled));
    // No prompt box once (a redraw) keeps the memory; twice in a row drops it. A new pick drops an older one.
    const miss = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H', () => { const k = active, t = tabs[k]; t.left = '/effort low'; t.miss = 0; unleft(k); const a = t.left; unleft(k); const b = t.left; t.left = '/effort low'; t.miss = 0; const send = ipc.send; ipc.send = () => {}; pick('model', '/model', 'haiku'); const c = t.left; tabs[k] = { ...t }; setTimeout(() => { tabs[k] = t; ipc.send = send; done(JSON.stringify([a, b, c])); }, 600); }))`);
    ok(miss === '["/effort low","",""]', 'left kept/dropped wrongly: ' + miss);
    // A long draft scrolls inside the box: the top rule reads "─── ↑ 4 more ───". It is still a draft, so a pick must stash it.
    const scrolled = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H─── ↑ 4 more ───\\r\\n  the end of a long draft\\r\\n──────────', () => done(draftLen(tabs[active].term))))`);
    ok(scrolled > 0, 'a scrolled draft read as empty');
    // A reply quoting that line is indented; the real rule starts at column 0.
    const quoted = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H  ─── ↑ 4 more ───\\r\\n──────────\\r\\n❯ \\r\\n──────────', () => done(draftLen(tabs[active].term))))`);
    ok(quoted === 0, 'a quoted scroll marker in a reply read as a draft');
    // A prompt recalled with Up: the top rule reads "─── History 65/65 ───".
    const recalled = await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H─── History 65/65 ───\\r\\n  the end of a recalled prompt\\r\\n──────────', () => done(draftLen(tabs[active].term))))`);
    ok(recalled > 0, 'a recalled prompt read as empty');
    await R(`new Promise(done => tabs[active].term.write('\\x1b[2J\\x1b[H', done))`);
    await R(`saveSetting('model', 'sonnet')`); edit(j => { j.model = 'fable'; }); await sleep(2600); ok(cur().model === 'sonnet', 'a default changed in Settings was not the one held: ' + cur().model);
    await R(`saveSetting('model', 'opus')`);
    // The session's real model, from its transcript (a /model typed by hand).
    const sid = '39000000-0000-4000-8000-000000000039', dir = path.join(os.homedir(), '.claude/projects/-mdlfix'), tf = path.join(dir, sid + '.jsonl');
    const reply = (model, ago = 0, extra = {}) => fs.appendFileSync(tf, JSON.stringify({ type: 'assistant', timestamp: new Date(Date.now() - ago).toISOString(), sessionId: sid, ...extra, message: { model, content: [{ type: 'text', text: 'ok' }] } }) + '\n');
    const shown = async () => { await sleep(2600); return R(`$('mdlSel').value`); };
    fs.mkdirSync(dir, { recursive: true }); reply('claude-sonnet-5-6'); reply('<synthetic>'); reply('claude-haiku-5-5', 0, { isSidechain: true });
    await R(`tabs[active].sessionId = '${sid}'; 0`);
    let v = await shown(); ok(v === 'sonnet', 'picker not showing the transcript model: ' + v);
    await pickSel('mdlSel', 'fable'); reply('claude-sonnet-5-6', 60000); v = await shown(); ok(v === 'fable', 'a reply older than the pick undid it: ' + v);
    reply('claude-haiku-5-5'); v = await shown(); ok(v === 'haiku', 'a newer reply not shown: ' + v);
    // A pick while Claude is working: the running reply's later blocks are still the old model.
    await R(`window.__st = statusOf; statusOf = () => 'busy'; 0`); await pickSel('mdlSel', 'fable'); await sleep(900); await R(`statusOf = () => 'waiting'; 0`); await sleep(2600); await R(`statusOf = () => 'busy'; 0`); reply('claude-haiku-5-5'); v = await shown(); await R(`statusOf = window.__st; 0`); ok(v === 'fable', 'the reply still running undid the pick: ' + v);
    await sleep(2600); reply('claude-sonnet-5-6'); v = await shown(); ok(v === 'sonnet', 'after the turn the transcript model is not shown: ' + v);
    ok(cur().model === 'opus' && !/GOT:\/model (haiku|sonnet)/.test(await scr()), 'showing the model changed the default or typed into the session');
    fs.rmSync(dir, { recursive: true });
  });
  await flow('47 add-on: buttons and hooks only while its switch is on, hint is queued for this chat, view fills, idle chat refused', async () => {
    const sid = '00000000-0000-4000-8000-000000000047', before = fs.readFileSync(SETF, 'utf8');
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    await R(`saveSetting('desk.addon', false)`); await sleep(400); const hooks = () => JSON.stringify(rj(SETF).hooks); ok(!/nudge/.test(hooks()) && /keep me/.test(hooks()), 'switched off, hooks: ' + hooks());
    await R(`setView(tabs[active], 'chat')`); await sleep(200);
    const pill = `tabs[active].chatEl.querySelector('.cnudge')`, box = `tabs[active].nbox`;
    ok(await R(`!$('nudge') && ${pill}.hidden && tabs[active].nbtn.hidden`), 'button shown while the add-on is off');
    await R(`saveSetting('desk.addon', true)`); await sleep(400); await R(`saveSetting('desk.addon', true)`); await sleep(400); // twice: never doubled
    ok(hooks().split('/addon/nudge.py').length - 1 === 10 && /keep me/.test(hooks()), 'switched on, hooks: ' + hooks());
    { const cmd = rj(SETF).hooks.PreToolUse.slice(-2)[0].hooks[0].command, box = path.join(os.homedir(), '.claude/state/nudge'), run = c => cp.spawnSync('/bin/sh', ['-c', c], { env: { HOME: os.homedir(), PATH: process.env.PATH }, input: JSON.stringify({ session_id: 'hooktest', hook_event_name: 'PreToolUse' }), encoding: 'utf8' });
      fs.mkdirSync(box, { recursive: true }); fs.writeFileSync(path.join(box, 'hooktest'), 'GO FASTER'); const gone = run(cmd.replaceAll('nudge.py', 'gone.py')), r = run(cmd);
      ok(r.status === 0 && /GO FASTER/.test(r.stdout), 'installed hook does not deliver: ' + r.stdout + r.stderr); ok(gone.status === 0, 'a missing add-on file would block tools: ' + gone.status); }
    ok(await R(`tabs[active].nbtn.hidden && ${pill}.getBoundingClientRect().width > 40`), 'button not in the chat bar (or still up top)');
    await R(`setView(tabs[active], 'term')`); await sleep(200); ok(await R(`tabs[active].nbtn.getBoundingClientRect().width > 40`), 'terminal view has no button'); await R(`setView(tabs[active], 'chat')`); await sleep(200);
    const note = path.join(os.homedir(), '.claude', 'state', 'nudge', sid);
    const rec = path.join(os.homedir(), '.claude', 'sessions', process.pid + '.json'); fs.mkdirSync(path.dirname(rec), { recursive: true });
    fs.writeFileSync(rec, JSON.stringify({ pid: process.pid, sessionId: sid, status: 'busy', name: 'nudge flow' }));
    const scr = () => R(`(() => { const b = tabs[active].term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true); return s; })()`);
    await R(`tabs[active].sessionId = '${sid}'; window.__st = statusOf; statusOf = () => 'busy'; window.__keys = []; window.__send = ipc.send.bind(ipc); ipc.send = (c, k, d) => { if (c === 'write') window.__keys.push(d); window.__send(c, k, d); }; tabs[active].chatEl.querySelector('.cnudge').click(); 0`); await until(`/Done: /.test((tabs[active].nbox && tabs[active].nbox.querySelector('.nsum') || {}).textContent || '')`);
    ok(await R(`(() => { const b = tabs[active].nbox.getBoundingClientRect(), p = tabs[active].chatEl.querySelector('.cnudge').getBoundingClientRect(); return b.height > 0 && b.bottom <= p.top && tabs[active].el.contains(tabs[active].nbox) && Object.values(tabs).every(t => t === tabs[active] || !t.nbox); })()`), 'box is not in this session own pane, above its bar');
    ok(await R(`(() => { const q = s => tabs[active].chatEl.querySelector(s).getBoundingClientRect(), n = q('.cnudge'), s = q('.csend'), x = q('.ccomp textarea'); return n.bottom <= s.top && Math.abs(n.right - s.right) < 2 && x.right <= n.left; })()`), 'nudge is not above the send button');
    ok(!fs.existsSync(note), 'opening the box sent a note');
    ok(await R(`/Done: .*\\nRunning: .*\\nStuck: /.test(tabs[active].nbox.querySelector('.nsum').textContent)`), 'no plain summary');
    await R(`tabs[active].nbox.querySelector('.nsend').click(); 0`); await until(`/Waiting/.test(tabs[active].chatEl.querySelector('.cnudge').textContent) && /No transcript|Running now/.test(tabs[active].nbox.querySelector('pre').textContent)`);
    ok(fs.existsSync(note), 'Speed up did not send');
    ok(await R(`/Waiting/.test(tabs[active].chatEl.querySelector('.cnudge').textContent)`), 'button does not say waiting');
    ok(/No transcript|Running now/.test(await R(`tabs[active].nbox.querySelector('pre').textContent`)), 'progress view empty');
    await R(`tabs[active].nbox.querySelector('input').value = 'tiny hint'; tabs[active].nbox.querySelector('.nsend').click(); 0`); for (let i = 0; i < 200 && !(fs.existsSync(note) && fs.readFileSync(note, 'utf8').includes('tiny hint')); i++) await sleep(100);
    ok(fs.readFileSync(note, 'utf8').includes('tiny hint'), 'hint not queued');
    await until(`window.__keys.length > 0`); await sleep(1500); // then long enough to catch a second key
    const keys = await R(`window.__keys`);
    ok(keys.length === 1 && keys[0] === '\x02', 'expected only Ctrl+B, got ' + JSON.stringify(keys));
    ok(!/GOT:|tiny hint/.test(await scr()), 'something was typed into the chat');
    await R(`window.__keys.length = 0; window.__scan = scanTerm; scanTerm = t => { t.menu = { sel: 1, opts: ['Yes', 'No'] }; }; tabs[active].nbox.querySelector('.nsend').click(); 0`); await sleep(5500);
    ok((await R(`window.__keys`)).length === 0, 'pressed a key while a question was showing');
    const pause = `tabs[active].chatEl.querySelector('.cpause')`;
    await R(`scanTerm = window.__scan; tabs[active].menu = null; window.__keys.length = 0; 0`);
    ok(await R(`!!${pause} && ${pause}.getBoundingClientRect().width > 30 && ${pause}.getBoundingClientRect().bottom <= tabs[active].chatEl.querySelector('.csend').getBoundingClientRect().top`), 'no pause button in the chat bar');
    fs.rmSync(note, { force: true }); await R(`${pause} && ${pause}.click(); 0`); await sleep(500);
    const said = fs.existsSync(note) ? fs.readFileSync(note, 'utf8') : '';
    ok(/Pause button/.test(said) && !/Hint from the user/.test(said), 'pause note not queued: ' + said.slice(0, 80));
    ok(await R(`/Pausing/.test(${pause}.textContent) && !/Waiting/.test(tabs[active].chatEl.querySelector('[data-nudge]').textContent)`), 'pause and nudge labels mixed up');
    ok((await R(`window.__keys`)).length === 0, 'pause pressed a key: ' + JSON.stringify(await R(`window.__keys`)));
    // review finding: a pause pressed while Speed up is still sending must not be overwritten by it
    fs.rmSync(note, { force: true }); await R(`tabs[active].nbox.querySelector('.nsend').click(); ${pause}.click(); 0`); await sleep(2500);
    ok(/Pause button/.test(fs.readFileSync(note, 'utf8')), 'Speed up overwrote the pause');
    // nudge.py drops notes older than 15 min: a waiting pause is kept fresh
    fs.utimesSync(note, new Date(Date.now() - 20 * 60000), new Date(Date.now() - 20 * 60000)); await sleep(2600);
    ok(Date.now() - fs.statSync(note).mtimeMs < 60000, 'waiting pause note went stale');
    fs.rmSync(note, { force: true }); await R(`statusOf = () => 'idle'; ${pause}.click(); 0`); await sleep(500); ok(!fs.existsSync(note), 'paused an idle chat');
    fs.writeFileSync(note, ''); // the cleanup below removes it
    await R(`scanTerm = window.__scan; statusOf = window.__st; ipc.send = window.__send; tabs[active].menu = null; tabs[active].nbox.querySelector('.nclose').click(); 0`); ok(await R(`tabs[active].nbox.hidden`), 'box did not close');
    await R(`saveSetting('desk.addon', false)`); await sleep(400); ok(!/nudge/.test(hooks()) && /keep me/.test(hooks()), 'hooks left behind: ' + hooks()); ok(await R(`${pill}.hidden`), 'button left behind');
    fs.writeFileSync(SETF, before); fs.unlinkSync(note); fs.unlinkSync(rec);
  });
  await flow('45 enhance button: rewrites the box without sending, keeps text typed meanwhile, Settings switch hides it', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)), T = `tabs[${key}]`; await R(`setView(${T}, 'chat')`); await sleep(100);
    await R(`saveSetting('desk.enhance', true)`); await R(`saveSetting('desk.enhanceEngine', 'claude')`); await sleep(400); // an earlier flow may have picked GPT in Settings
    // a plain send never shows a question box: questions come only after the Enhance button (H06)
    await R(`window.__send = ipc.send; ipc.send = () => {}; ${T}.ta.value = 'plain rough draft'; chatSend(${T}, ${key}); ipc.send = window.__send; 0`); await sleep(400);
    ok(await R(`!${T}.chatEl.querySelector('.cenote')`), 'a plain send showed a question box');
    await R(`${T}.col.querySelectorAll('.cme').forEach(e => e.remove())`);
    await R(`${T}.ta.value = 'rough draft'; ${T}.chatEl.querySelector('.cenh').click()`); await until(`!${T}.enhancing && ${T}.ta.value !== 'rough draft'`);
    ok(await R(`${T}.ta.value`) === 'BETTER PROMPT', 'box rewritten: ' + await R(`${T}.ta.value`));
    ok(await R(`${T}.col.querySelectorAll('.cme').length`) === 0, 'nothing sent');
    // its question stays after sending, and the answer is logged
    const Q = `${T}.noteEl.querySelector('input')`;
    await R(`window.__send = ipc.send; ipc.send = () => {}; chatSend(${T}, ${key}); ipc.send = window.__send; ${T}.col.querySelectorAll('.cme').forEach(e => e.remove())`);
    ok(await R(`!!(${T}.noteEl && ${T}.noteEl.isConnected && ${Q})`), 'the question left with the send');
    await R(`${Q}.value = 'the test run'`);
    await R(`${T}.noteEl.querySelector('label').click(); ${Q}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    const saved = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude/state/enhance-answers.jsonl'), 'utf8').trim());
    ok(saved.q === 'What proves it?' && saved.a === 'the test run' && saved.draft === 'rough draft', 'answer not logged: ' + JSON.stringify(saved));
    ok(await R(`!${Q} && ${T}.noteEl.textContent.includes('Saved: the test run')`), 'answered question still open');
    await R(`${T}.ta.value = 'second draft'; ${T}.chatEl.querySelector('.cenh').click(); ${T}.ta.value = 'changed my mind'`); await until(`!${T}.enhancing`);
    ok(await R(`${T}.ta.value`) === 'changed my mind', 'newer text kept');
    const shown = () => R(`getComputedStyle(${T}.chatEl.querySelector('.cenh')).display !== 'none'`);
    await R(`saveSetting('desk.enhance', false)`); await sleep(400); ok(!await shown(), 'switch off hides it');
    await R(`saveSetting('desk.enhance', true)`); await sleep(400); ok(await shown(), 'switch on shows it');
    await R(`saveSetting('desk.enhanceEngine', 'gpt')`); await sleep(400); ok(await R(`ST.desk.enhanceEngine === 'gpt'`), 'engine not saved');
    // a failing GPT call: the draft stays and the button says so (no codex login in the sandbox HOME)
    await R(`${T}.ta.value = 'gpt draft'; ${T}.chatEl.querySelector('.cenh').click()`); await until(`!${T}.enhancing`);
    ok(await R(`${T}.ta.value === 'gpt draft' && ${T}.chatEl.querySelector('.cenh').textContent === 'Enhance failed'`), 'failed GPT call changed the box or showed no error');
    await sleep(4200); fs.mkdirSync(path.join(os.homedir(), '.codex'), { recursive: true }); fs.writeFileSync(path.join(os.homedir(), '.codex/auth.json'), '{}'); fs.writeFileSync(path.join(os.homedir(), 'codex-ok'), '');
    await R(`${T}.chatEl.querySelector('.cenh').click()`); await until(`!${T}.enhancing`);
    ok(await R(`${T}.ta.value`) === 'GPT BETTER', 'GPT rewrite not in the box: ' + await R(`${T}.chatEl.querySelector('.cenh').title`));
    fs.rmSync(path.join(os.homedir(), '.codex'), { recursive: true }); fs.unlinkSync(path.join(os.homedir(), 'codex-ok'));
    await R(`saveSetting('desk.enhanceEngine', 'claude')`); await sleep(400); ok(await R(`ST.desk.enhanceEngine === 'claude'`), 'engine not switched back');
    await R(`saveSetting('desk.enhanceNotes', false)`); await sleep(400); ok(await R(`ST.desk.enhanceNotes === false`), 'notes switch saved'); await R(`saveSetting('desk.enhanceNotes', true)`); await sleep(200);
    ok(await R(`(() => { const q = s => ${T}.chatEl.querySelector(s).getBoundingClientRect(); return q('.ccomp textarea').bottom <= q('.cenh').top && Math.abs((q('.cenh').top + q('.cenh').bottom) - (q('.csend').top + q('.csend').bottom)) < 8; })()`), 'buttons sit in their own row under the text, level with send');
    await R(`$('set').hidden = true`);
  });
  await flow('22 JS console errors', async () => { ok(!jserr.length, jserr.join(' | ')); });
  note('23 Load more (>300 sessions)', 'NOT_TESTED_needs 300+ fixtures'); note('24 drag-drop file onto session', 'NOT_TESTED_needs real OS file drop');
  note('25 Update & restart click', 'NOT_TESTED_runs install.sh and relaunches');
  await flow('26 quit-with-sessions dialog (own sandbox process only)', async () => {
    await R(`ipc.invoke('setSetting', 'desk.quitSessions', 'ask')`); // flow 15 left it on the last option
    const n = await R(`Object.keys(tabs).length`); let calls = [], answer = 3;
    dialog.showMessageBoxSync = (w, o) => { calls.push(o); return answer; };
    app.quit(); await sleep(500); ok(calls.length === 1, 'dialog calls ' + calls.length); ok(calls[0] && calls[0].message.startsWith(`${n} session${n > 1 ? 's are' : ' is'} open`), 'message: ' + (calls[0] && calls[0].message));
    ok(calls[0] && calls[0].buttons.join() === 'Keep running,Always keep running,Stop them,Cancel' && calls[0].cancelId === 3, 'quit choices'); ok(!win.isDestroyed(), 'Cancel did not keep the window');
    ok(await R(`Object.keys(tabs).length`) === n, 'Cancel lost tabs');
  });
  console.log('\n=== UITEST RESULTS ===');
  await flow('41 drop an image on the chat: thumbnail chip, non-image stays a path, remove works, send goes out as paths', async () => {
    const png = path.join(os.homedir(), 'drop pic.png'), txt = path.join(os.homedir(), 'notes.txt');
    fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')); fs.writeFileSync(txt, 'x');
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)); await R(`setView(tabs[${key}], 'chat')`);
    await R(`dropPaths([${JSON.stringify(png)}, ${JSON.stringify(txt)}])`); await sleep(300);
    const a = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}]; return { drops: t.drops.length, chips: t.dropsEl.querySelectorAll('img').length, shown: !t.dropsEl.hidden, src: (t.dropsEl.querySelector('img') || {}).src, ta: t.ta.value }; })())`));
    ok(a.drops === 1 && a.chips === 1 && a.shown && /^file:\/\/.*drop%20pic\.png$/.test(a.src), 'image chip ' + JSON.stringify(a));
    ok(a.ta.includes('notes.txt') && !a.ta.includes('drop pic'), 'non-image should be a path in the box, image should not ' + JSON.stringify(a));
    await R(`tabs[${key}].dropsEl.querySelector('[data-rmdrop]').click()`); await sleep(100);
    ok(await R(`tabs[${key}].drops.length === 0 && tabs[${key}].dropsEl.hidden`), 'remove (x) did not clear the chip');
    await R(`(() => { const t = tabs[${key}]; t.ta.value = ''; dropPaths([${JSON.stringify(png)}]); t.ta.value = 'look'; chatSend(t, ${key}); })()`); await sleep(800);
    const s = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}], b = t.term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true) + '\\n'; return { s, drops: t.drops.length, hid: t.dropsEl.hidden, thumb: !!t.col.querySelector('.cpend-imgs img') }; })())`));
    ok(s.s.includes("drop pic.png' look") && s.drops === 0 && s.hid && s.thumb, 'send: paths + text reach the pty, chip cleared, thumbnail in the bubble ' + JSON.stringify({ ...s, s: s.s.slice(-200) }));
  });
  await flow('42 paste an image into the chat: thumbnail chip (no remove button), cleared and shown in the bubble on send', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)); await R(`setView(tabs[${key}], 'chat')`);
    const a = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}], dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'x.png', { type: 'image/png' }));
      t.ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return { pasted: t.pasted.length, chips: t.dropsEl.querySelectorAll('img').length, x: t.dropsEl.querySelectorAll('button').length, shown: !t.dropsEl.hidden, attach: t.attach }; })())`));
    ok(a.pasted === 1 && a.chips === 1 && a.x === 0 && a.shown && a.attach, 'paste chip ' + JSON.stringify(a));
    await R(`(() => { const t = tabs[${key}]; t.ta.value = 'see this'; chatSend(t, ${key}); })()`); await sleep(500);
    const s = JSON.parse(await R(`JSON.stringify((() => { const t = tabs[${key}]; return { pasted: t.pasted.length, hid: t.dropsEl.hidden, thumb: !!t.col.querySelector('.cpend-imgs img') }; })())`));
    ok(s.pasted === 0 && s.hid && s.thumb, 'send: chip cleared, thumbnail in bubble ' + JSON.stringify(s));
  });
  await flow('42b sent pictures stay in the chat with their text: dropped (no double bubble) and sent while Claude was busy', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)); await R(`setView(tabs[${key}], 'chat')`);
    const sid = '42424242-4242-4242-8242-000000000001', dir = path.join(os.homedir(), '.claude/projects/-pics'), f = path.join(dir, sid + '.jsonl'); fs.mkdirSync(dir, { recursive: true });
    const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', img = { type: 'image', source: { type: 'base64', media_type: 'image/png', data } };
    const user = text => fs.appendFileSync(f, JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text }, img] } }) + '\n');
    const queued = prompt => fs.appendFileSync(f, JSON.stringify({ type: 'attachment', attachment: { type: 'queued_command', commandMode: 'prompt', prompt } }) + '\n');
    const drop = typed => R(`(() => { const t = tabs[${key}]; t.ta.value = ''; dropPaths(['/tmp/a b.png']); t.ta.value = '${typed}'; chatSend(t, ${key}); })()`);
    const bubbles = () => R(`(async () => { await pollChat(tabs[${key}]); return JSON.stringify([...tabs[${key}].col.querySelectorAll('.cme')].map(e => [e.classList.contains('pend'), e.childNodes[0] && e.childNodes[0].nodeType === 3 ? e.childNodes[0].textContent : '', e.querySelectorAll('img').length])); })()`).then(JSON.parse);
    fs.writeFileSync(f, ''); await R(`tabs[${key}].sessionId = '${sid}'`);
    await drop('dropped one'); user('[Image #1] dropped one');
    let b = await bubbles(); ok(JSON.stringify(b) === JSON.stringify([[false, '[Image #1] dropped one', 1]]), 'dropped picture + text: ' + JSON.stringify(b));
    await drop(''); user('[Image #2]');
    b = await bubbles(); ok(b.length === 2 && !b[1][0] && b[1][2] === 1, 'dropped picture alone: ' + JSON.stringify(b));
    queued([{ type: 'text', text: '[Image #3] while busy' }, img]); queued([img, { type: 'text', text: 'picture first' }]);
    b = await bubbles(); ok(JSON.stringify(b.slice(2)) === JSON.stringify([[false, '[Image #3] while busy', 1], [false, 'picture first', 1]]), 'pictures sent mid-turn: ' + JSON.stringify(b));
    await R(`tabs[${key}].chatSid = null`); const again = await bubbles(); ok(JSON.stringify(again) === JSON.stringify(b), 'gone after a re-read: ' + JSON.stringify(again));
    await R(`(async () => { await pollImages(); })()`); await sleep(300); ok(await R(`tabs[${key}].imgs.length`) === 4, 'gallery should hold 4, has ' + await R(`tabs[${key}].imgs.length`));
  });
  await flow('43b your own looks file is applied and survives apart from the app', async () => {
    const f = require('path').join(require('os').homedir(), '.claude-desk.css'); require('fs').writeFileSync(f, '#tip { letter-spacing: 3px; }');
    await R(`myLooks()`); ok(await R(`getComputedStyle($('tip')).letterSpacing`) === '3px', 'own css not applied');
    require('fs').unlinkSync(f); await R(`myLooks()`); ok(await R(`getComputedStyle($('tip')).letterSpacing`) !== '3px', 'removed css stayed');
  });
  await flow('43 dictation language chip: Auto → EN → EL → Auto and the choice is saved', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`)); await R(`setView(tabs[${key}], 'chat')`); await sleep(100);
    const seq = JSON.parse(await R(`JSON.stringify((() => { const c = tabs[${key}].chatEl.querySelector('.clang'), out = [c.textContent]; for (let i = 0; i < 3; i++) { c.click(); out.push(c.textContent); } return { out, saved: localStorage.dictLang }; })())`));
    ok(seq.out.join() === 'Auto,EN,EL,Auto' && seq.saved === 'auto', 'language chip cycle ' + JSON.stringify(seq));
  });
  await flow('44 find (Cmd+F): chat highlights + counts, Enter cycles, terminal searches scrollback, Esc closes', async () => {
    fs.writeFileSync(path.join(os.homedir(), 'probe'), ''); await R(`$('new').click()`); await sleep(1500); fs.unlinkSync(path.join(os.homedir(), 'probe'));
    const key = JSON.stringify(await R(`active`));
    await R(`(() => { const t = tabs[${key}]; setView(t, 'chat'); t.col.innerHTML = '<p>Hello world</p><p>say hello again</p><p>HELLO third</p><p>nothing</p>'; })()`); await sleep(100);
    const fire = k => R(`window.dispatchEvent(new KeyboardEvent('keydown', {key:${JSON.stringify(k)}, metaKey:true, bubbles:true, cancelable:true}))`);
    const st = () => R(`(() => { const t = tabs[${key}], b = t.fbar; return JSON.stringify({ open: !!b && !b.hidden, cnt: b ? b.querySelector('.fcnt').textContent : '', hl: CSS.highlights.has('find'), focus: !!b && document.activeElement === b.querySelector('input') }); })()`).then(JSON.parse);
    const type = v => R(`(() => { const i = tabs[${key}].fbar.querySelector('input'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); })()`);
    const press = (k, sh) => R(`tabs[${key}].fbar.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', {key:${JSON.stringify(k)}, shiftKey:${!!sh}, bubbles:true}))`);
    await fire('f'); let r = await st(); ok(r.open && r.focus, 'Cmd+F did not open + focus the bar ' + JSON.stringify(r));
    await type('hello'); r = await st(); ok(r.cnt === '3/3' && r.hl, 'chat find count ' + JSON.stringify(r));
    await press('Enter'); r = await st(); ok(r.cnt === '1/3', 'Enter should wrap to 1/3, got ' + r.cnt);
    await press('Enter', true); r = await st(); ok(r.cnt === '3/3', 'Shift+Enter should go back to 3/3, got ' + r.cnt);
    await type('zzz'); r = await st(); ok(r.cnt === 'No results' && !r.hl, 'no-match state ' + JSON.stringify(r));
    await type('hello'); await press('Escape'); r = await st(); ok(!r.open && !r.hl, 'Esc should close + clear highlights ' + JSON.stringify(r));
    // terminal view: text that scrolled out of the viewport must still be found
    await R(`(() => { const t = tabs[${key}]; setView(t, 'term'); t.term.write('needle one\\r\\n' + 'filler\\r\\n'.repeat(200) + 'needle two\\r\\n'); })()`); await sleep(400);
    await fire('f'); await type('needle'); await sleep(300); r = await st(); ok(/^\d+\/2$/.test(r.cnt), 'terminal find should see both needles incl. scrollback, got ' + r.cnt);
    await R(`closeFind(tabs[${key}])`);
  });
  await flow('50 terminal view: a click on a blue bit copies it, with Claude mouse tracking on; a question on screen copies nothing', async () => {
    await R(`$('new').click()`); await sleep(600); const k = await R(`active`), T = `tabs[${JSON.stringify(k)}]`;
    wc.send('data', k, '\x1b[?1000h\x1b[?1006h\x1b[H\x1b[2Jsee \x1b[38;2;177;185;249mnpm run build\x1b[39m now\r\n'); await sleep(400);
    const at = col => R(`(() => { const r = ${T}.term.element.querySelector('.xterm-screen').getBoundingClientRect(); return { x: Math.round(r.left + r.width / ${T}.term.cols * ${col + 0.5}), y: Math.round(r.top + r.height / ${T}.term.rows / 2) }; })()`);
    const click = async col => { const p = await at(col); wc.sendInputEvent({ type: 'mouseMove', ...p }); await sleep(150);
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 }); await sleep(250); };
    await R(`window.__got = []; window.__real = navigator.clipboard.writeText; navigator.clipboard.writeText = async s => { __got.push(s); }; 1`);
    await click(1); ok(await R(`__got.length`) === 0, 'plain text was copied');
    await click(8); ok(await R(`JSON.stringify(__got)`) === '["npm run build"]', 'blue bit not copied: ' + await R(`JSON.stringify(__got)`));
    ok(await R(`!!${T}.el.querySelector('.copied')`), 'no "Copied" note');
    await click(1); await R(`Object.defineProperty(${T}, 'menu', { configurable: true, get: () => ({ q: 'x', opts: [] }), set: () => {} }); __got = []; 1`); await click(8); ok(await R(`__got.length`) === 0, 'copied while a question was on screen');
    await R(`navigator.clipboard.writeText = __real; 1; closeTab(${JSON.stringify(k)})`);
  });
  await flow('51 second window: one chat moves to it, keeps one size, typing works; bring back and close tidy up; saved layout untouched', async () => {
    const H = os.homedir(), others = () => BrowserWindow.getAllWindows().filter(w => w !== win), split = () => R(`localStorage.getItem('split')`);
    fs.writeFileSync(path.join(H, 'probe'), '1'); await R(`$('new').click()`); await sleep(900); fs.unlinkSync(path.join(H, 'probe'));
    const k = await R(`active`), T = `tabs[${JSON.stringify(k)}]`, was = await split(), cols = await R(`${T}.term.cols`);
    const text = (run, t) => run(`(() => { const b = ${t}.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true); return s; })()`);
    await R(`popOut(${JSON.stringify(k)})`); await sleep(1500);
    ok(others().length === 1, 'windows: ' + others().length); const p = others()[0]; if (!p) return; const P = js => p.webContents.executeJavaScript(js);
    ok(!p.isVisible(), 'test window showed itself');
    ok(await R(`!!${T}.el.querySelector('.popped') && ${T}.chatEl.inert`), 'main pane not covered');
    const size0 = await P('[term.cols, term.rows].join()'); p.setContentSize(500, 320); await sleep(800);
    // compared with its own earlier size: the main pane can be narrower than this window after the split-view flows
    const size = await P('[term.cols, term.rows].join()'); ok(size !== '80,24' && size !== size0, 'pop-out did not fit its window: ' + size0 + ' -> ' + size);
    await R(`applyLayout()`); await sleep(200); ok(await R(`[${T}.term.cols, ${T}.term.rows].join()`) === size, 'main terminal size differs from the pop-out');
    await P(`term.input('ping\\r')`); await sleep(900);
    const [c, r] = size.split(','), want = 'GOT:ping SIZE:' + r + ' ' + c;
    ok((await text(P, 'term')).includes(want), 'pop-out got no reply at its size: ' + (await text(P, 'term')).slice(-200));
    ok((await text(R, T + '.term')).includes(want), 'main copy of the screen missed the reply');
    ok(await split() === was, 'saved layout changed');
    // Cmd+A then Backspace in the second window clears its prompt box, as in the main terminal
    wc.send('data', k, 'x'); await sleep(100);
    await P(`new Promise(r => term.write('\\x1b[2J\\x1b[H──────────\\r\\n❯ abc\\r\\n──────────', r))`);
    const key = async (keyCode, modifiers = []) => { p.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); p.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(250); };
    await P(`term.focus(); window.__sent = []; const __send = ipc.send.bind(ipc); ipc.send = (...a) => { if (a[0] === 'write') __sent.push(a[2]); return __send(...a); }; 1`);
    await key('A', ['meta']); ok(await P('term.getSelection()') === 'abc', 'Cmd+A did not select the prompt: ' + await P('term.getSelection()'));
    await key('Backspace'); ok(await P(`JSON.stringify(__sent)`) === JSON.stringify(['\x7f'.repeat(3) + '\x1b[3~'.repeat(3)]), 'Backspace did not clear it: ' + await P('JSON.stringify(__sent)'));
    // a multi-line paste arrives as one bracketed paste, not one message per line
    await P(`__sent = []; term.paste('one\\ntwo')`); await sleep(200);
    ok(await P(`JSON.stringify(__sent)`) === JSON.stringify(['\x1b[200~one\rtwo\x1b[201~']), 'paste not bracketed: ' + await P('JSON.stringify(__sent)'));
    // blue-click copy in the second window, and none while a numbered question is on screen
    p.webContents.send('data', k, '\x1b[H\x1b[2Jsee \x1b[38;2;177;185;249mnpm run build\x1b[39m now\r\n'); await sleep(400);
    await P(`window.__got = []; navigator.clipboard.writeText = async s => { __got.push(s); }; 1`);
    const click = async () => { const at = await P(`(() => { const r = term.element.querySelector('.xterm-screen').getBoundingClientRect(); return { x: Math.round(r.left + r.width / term.cols * 8.5), y: Math.round(r.top + r.height / term.rows / 2) }; })()`);
      p.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 1 }); await sleep(100); p.webContents.sendInputEvent({ type: 'mouseMove', ...at }); await sleep(150);
      for (const type of ['mouseDown', 'mouseUp']) p.webContents.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 }); await sleep(250); };
    await click(); ok(await P('JSON.stringify(__got)') === '["npm run build"]', 'second window did not copy the blue bit: ' + await P('JSON.stringify(__got)'));
    p.webContents.send('data', k, '\x1b[3;1H❯ 1. Yes'); await sleep(400); await P('term.clearSelection(); __got = []; 1');
    await click(); ok(await P('__got.length') === 0, 'second window copied while a question was on screen');
    await R(`${T}.popped.lastChild.click()`); await sleep(600);
    ok(others().length === 0, 'Bring back left the window open'); ok(await R(`!${T}.el.querySelector('.popped') && !${T}.chatEl.inert && ${T}.term.cols === ${cols}`), 'main pane not restored');
    // popping chat B while A is popped uncovers A; a main-window reload closes the second window
    await R(`popOut(${JSON.stringify(k)})`); await sleep(900); await R(`$('new').click()`); await sleep(900); const k2 = await R(`active`), T2 = `tabs[${JSON.stringify(k2)}]`;
    await R(`popOut(${JSON.stringify(k2)})`); await sleep(900);
    ok(others().length === 1, 'two second windows: ' + others().length);
    ok(await R(`!${T}.el.querySelector('.popped') && !${T}.chatEl.inert`), 'first chat stayed covered after popping another');
    ok(await R(`!!${T2}.el.querySelector('.popped')`), 'second chat not covered');
    await R(`closeTab(${JSON.stringify(k2)}); show(${JSON.stringify(k)})`); await sleep(400);
    await R(`popOut(${JSON.stringify(k)})`); await sleep(900); await R(`closeTab(${JSON.stringify(k)})`); await sleep(400);
    ok(others().length === 0, 'closing the chat left its window open');
    await R(`$('new').click()`); await sleep(900); await R(`popOut(active)`); await sleep(900); ok(others().length === 1, 'no second window before the reload');
    wc.reload(); await sleep(3000);
    ok(others().length === 0, 'reloading the main window left the second window open');
    ok(await R(`!document.querySelector('.popped') && !Object.values(tabs).some(t => t.chatEl.inert)`), 'a chat stayed covered after the reload');
  });
  await flow('52 the background helper dies: the second window closes, its tab is uncovered and says the session ended (keep last: it ends every sandbox session)', async () => {
    const SOCK = require('./ptyd').SOCK; if (!SOCK.startsWith(os.homedir())) return ok(false, 'not the sandbox helper: ' + SOCK);
    await R(`$('new').click()`); await sleep(900); const k = await R(`active`), T = `tabs[${JSON.stringify(k)}]`;
    await R(`popOut(${JSON.stringify(k)})`); await sleep(900); ok(BrowserWindow.getAllWindows().length === 2, 'no second window');
    require('net').connect(SOCK).end(JSON.stringify({ t: 'shutdown' }) + '\n'); await sleep(1500);
    ok(BrowserWindow.getAllWindows().length === 1, 'second window left open on a dead session');
    ok(await R(`!${T}.el.querySelector('.popped') && !${T}.chatEl.inert && !${T}.term.element.inert`), 'tab stayed covered');
    ok(await R(`(() => { const b = ${T}.term.buffer.active; let s = ''; for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true); return s.includes('session ended'); })()`), 'tab does not say the session ended');
  });
  for (const [n, s, e] of results) console.log(`${s.padEnd(10)} ${n}${e ? '\n           ' + e : ''}`);
  const bad = results.filter(r => r[1] === 'FAIL').length; console.log(`\n${results.length - bad - results.filter(r => r[1] === 'NOT_TESTED').length} pass, ${bad} fail`);
  answerQuit(bad);
}
function answerQuit(bad) { dialog.showMessageBoxSync = () => 0; setTimeout(() => app.exit(bad ? 1 : 0), 100); }
