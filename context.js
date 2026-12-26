// What the Enhance button knows about this user: the current chat, their CLAUDE.md files, Claude's memory index
// and the notes (memory + Obsidian vault) that match the draft. Everything is found on their own Mac; nothing is configured by hand.
const fs = require('fs'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const read = (f, n) => { try { return fs.readFileSync(f, 'utf8').slice(0, n); } catch { return ''; } };
// Private by default: whole folders/files that tend to hold personal or secret things, then secret-looking strings inside the rest.
const SKIP = /^(\..*|node_modules|_misc|_Archive|Personal|Chat Archive)$|pass ?word|secret|credential|login|bank|health/i;
// A key = a known prefix, or one unbroken run of 24+ letters-and-digits. Dashed names, dates and UUIDs are not keys.
const KEY = /^(sk-|ghp_|gho_|github_pat_|xox[abp]-|AIza)[\w-]{16,}|(^|[-_])(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z\d]{24,}($|[-_])/;
const redact = s => s
  .replace(/^.*\b(pass(word|wd)?|api[_ -]?key|secret|token|bearer)\b\s*[:=].*$/gim, '[line removed]')
  .replace(/[\w.+-]+@[\w-]+\.\w[\w.]*/g, '[email]')
  .replace(/[\w-]{20,}/g, w => KEY.test(w) ? '[key]' : w);
const STOP = new Set('about after again also because before being could deep does doing done from have into just like make more most need please really should some than that them then there these they thing this those very want what when where which will with would your research find look good best better'.split(' '));
const terms = s => [...new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [])].filter(w => !STOP.has(w)).slice(0, 40);

function vaults(home) {
  try {
    const v = Object.values(JSON.parse(fs.readFileSync(path.join(home, 'Library/Application Support/obsidian/obsidian.json'), 'utf8')).vaults);
    const open = v.filter(x => x.open);
    return (open.length ? open.slice(0, 3) : v.slice(0, 1)).map(x => x.path);
  } catch { return []; }
}
function* notes(dir, depth = 0) {
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    if (SKIP.test(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 8 && !/^_|archive|backup/i.test(e.name)) yield* notes(p, depth + 1); } else if (e.name.endsWith('.md')) yield p;
  }
}
// ponytail: plain word matching over every note (~1.5 s for 5,000 on an idle Mac). Newest first, so if time runs out
// it is the oldest notes that are missed. Swap for a local search index if vaults get much bigger.
function search(dirs, words, { top = 6, maxFiles = 20000, ms = 8000 } = {}) {
  if (!words.length) return [];
  const files = [];
  for (const dir of dirs) for (const f of notes(dir)) { try { const st = fs.statSync(f); if (st.size <= 200000) files.push({ dir, f, t: st.mtimeMs }); } catch {} }
  files.sort((a, b) => b.t - a.t);
  const docs = [], df = words.map(() => 0), end = Date.now() + ms;
  for (const { dir, f } of files.slice(0, maxFiles)) {
    if (Date.now() > end) break;
    let s; try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
    const low = s.toLowerCase(), name = path.basename(f, '.md').toLowerCase(), hit = words.map(w => low.includes(w) || name.includes(w));
    hit.forEach((h, i) => h && df[i]++);
    if (hit.filter(Boolean).length < Math.min(2, words.length)) continue; // one shared word is usually noise
    docs.push({ f: path.relative(dir, f), s, low, name, hit });
  }
  const idf = df.map(n => Math.log(1 + docs.length / (1 + n)));
  for (const d of docs) d.score = words.reduce((a, w, i) => a + (d.hit[i] ? idf[i] * (1 + (d.name.includes(w) ? 3 : 0) + Math.min(d.low.split(w).length - 1, 5) / 5) : 0), 0) / Math.log(20 + d.s.length / 500);
  return docs.sort((a, b) => b.score - a.score).slice(0, top).map(d => {
    const parts = d.s.split(/\n\s*\n/), n = p => words.reduce((a, w, i) => a + (p.toLowerCase().includes(w) ? idf[i] : 0), 0);
    let best = 0; parts.forEach((p, i) => { if (n(p) > n(parts[best])) best = i; });
    return `## ${d.f}\n${parts.slice(best, best + 4).join('\n\n').slice(0, 900)}`;
  });
}

module.exports = build;
module.exports.redact = redact;
function build(draft, { home, cwd, sessionId, chat, maxFiles, notes = true }) { // notes false: Claude's memory and the vaults stay unread
  const out = [], add = (tag, s) => { s = redact(s).trim(); if (s) out.push(`<${tag}>\n${s}\n</${tag}>`); };
  const talk = (sessionId ? chat(sessionId) : []).filter(x => x.k === 'user' || x.k === 'bot').slice(-8)
    .map(x => (x.k === 'user' ? 'USER: ' + x.text.slice(0, 1500) : 'CLAUDE: ' + x.text.slice(-1500)));
  add('current_chat', talk.join('\n\n'));
  add('global_instructions', read(path.join(home, '.claude/CLAUDE.md'), 20000));
  // Optional: a compressed copy of the writer's standing rules, so a rewrite can quote them instead of recalling them (mistake 5).
  if (notes) add('standing_rules', read(path.join(home, '.claude/hooks/session-digest.compressed.md'), 40000));
  if (cwd && cwd !== home) {
    const file = (f, n) => read(path.join(cwd, f), n);
    const claude = file('CLAUDE.md', 4000), other = file('AGENTS.md', 3000);
    // CLAUDE.local.md gets the most room: in build notes the detail that matters (a known bug, a command) is often far down.
    add('project_instructions', [claude, file('CLAUDE.local.md', 18000), other, claude ? '' : file('README.md', 3000)].filter(Boolean).join('\n\n'));
  }
  const memOf = d => path.join(home, '.claude/projects', d.replace(/[^a-zA-Z0-9]/g, '-'), 'memory');
  const up = []; for (let d = cwd; d && d !== home && d !== path.dirname(d); d = path.dirname(d)) up.push(d); // memory is filed under the project root
  const mems = !notes ? [] : [...new Set([...up, home].map(memOf))].filter(d => fs.existsSync(d));
  add('memory_index', mems.map(d => read(path.join(d, 'MEMORY.md'), 3000)).join('\n'));
  // A short draft ("fix that") says little on its own, so the last thing the user said helps pick notes.
  const lastUser = [...talk].reverse().find(t => t.startsWith('USER')) || '';
  add('matching_notes', search(notes ? [...mems, ...vaults(home)] : [], terms(draft + (terms(draft).length < 4 ? ' ' + lastUser.slice(6, 400) : '')), { maxFiles }).join('\n\n'));
  return out.join('\n\n');
}
// Reading thousands of notes takes seconds, so the app runs it on a side thread: done on the main one, every window froze.
module.exports.inThread = (draft, { chat, sessionId, ...o }) => new Promise((res, rej) => {
  const w = new Worker(__filename, { workerData: { enhanceContext: { draft, o, sessionId, items: sessionId ? chat(sessionId) : [] } } });
  w.once('message', res); w.once('error', rej); w.once('exit', () => rej(new Error('context thread stopped')));
});
if (!isMainThread && workerData && workerData.enhanceContext) {
  const { draft, o, sessionId, items } = workerData.enhanceContext;
  parentPort.postMessage(build(draft, { ...o, sessionId, chat: () => items }));
}
