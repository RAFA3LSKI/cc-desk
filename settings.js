// Edits a whitelist of keys in ~/.claude/settings.json; every other key (hooks, permission rules...) is kept as is.
const fs = require('fs'), path = require('path'), os = require('os');
const FILE = path.join(os.homedir(), '.claude/settings.json');
const DESK = path.join(os.homedir(), '.claude-desk.json');
const read = f => {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? {} : { __error: e.message }; }
  try { const o = JSON.parse(t.trim() || '{}'); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not a JSON object'); return o; } catch (e) {
    const bk = f + '.corrupt-' + new Date().toISOString().slice(0, 10); // keep what the user had before anything can overwrite it
    if (f === DESK && !fs.existsSync(bk)) fs.writeFileSync(bk, t);
    return { __error: e.message };
  }
};

const oneOf = list => v => list.includes(v);
const bool = v => typeof v === 'boolean';
const ALLOWED = {
  model: oneOf(['fable', 'opus', 'sonnet', 'haiku']),
  effortLevel: oneOf(['low', 'medium', 'high', 'xhigh', 'max']),
  theme: oneOf(['dark', 'light']),
  autoCompactEnabled: bool,
  inputNeededNotifEnabled: bool,
  agentPushNotifEnabled: bool,
  'permissions.defaultMode': oneOf(['default', 'acceptEdits', 'plan', 'bypassPermissions']),
};

function get() {
  const s = read(FILE);
  return { claude: s, desk: { notify: true, tips: true, enhance: false, enhanceNotes: false, addon: false, enhanceEngine: 'claude', fontSize: 13, ...read(DESK), __error: undefined } };
}

// settings.json ready to change: readable, writable and backed up once a day.
function readClaude() {
  const s = read(FILE);
  if (s.__error) throw new Error('settings.json unreadable, not writing');
  if (!fs.existsSync(FILE)) return s; // nothing to protect or back up yet
  try { fs.accessSync(FILE, fs.constants.W_OK); } catch { throw new Error('settings.json is read-only, not changing it'); }
  const backup = FILE + '.desk-backup-' + new Date().toISOString().slice(0, 10);
  if (!fs.existsSync(backup)) fs.copyFileSync(FILE, backup);
  return s;
}
function save(s) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); const tmp = FILE + '.desk-tmp'; fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n'); fs.renameSync(tmp, FILE); }

// Speed up / Pause add-on: its hooks are in settings.json only while its switch is on. Every other hook stays.
const ADDON = path.join(__dirname, 'addon/nudge.py');
function addonHooks(on) {
  const s = readClaude(), hooks = { ...(s.hooks || {}) }, f = "'" + ADDON.replace(/'/g, "'\\''") + "'";
  for (const e in hooks) { hooks[e] = hooks[e].filter(b => !JSON.stringify(b).includes('/addon/nudge.py')); if (!hooks[e].length) delete hooks[e]; }
  if (on) {
    // the file test first: python exits 2 on a missing file, which Claude Code reads as "block this tool"
    const hook = { type: 'command', command: `ls "$HOME/.claude/state/nudge"/* >/dev/null 2>&1 && [ -f ${f} ] || exit 0; exec python3 -I ${f} hook`, timeout: 5 };
    const wait = { type: 'command', command: `[ -f ${f} ] || exit 0; exec python3 -I ${f} wait`, asyncRewake: true, timeout: 3600 };
    const add = (e, b) => { hooks[e] = [...(hooks[e] || []), b]; };
    for (const h of [hook, wait]) add('PreToolUse', { matcher: '*', hooks: [h] });
    add('PostToolUse', { matcher: '*', hooks: [hook] }); add('Stop', { hooks: [hook] }); add('UserPromptSubmit', { hooks: [wait] });
  }
  if (Object.keys(hooks).length) s.hooks = hooks; else delete s.hooks;
  save(s);
}

function set(key, value) {
  if (key.startsWith('desk.')) {
    const k = key.slice(5), d = read(DESK); delete d.__error;
    if (!((k === 'notify' || k === 'tips' || k === 'enhance' || k === 'enhanceNotes' || k === 'addon') && bool(value)) && !(k === 'fontSize' && Number.isInteger(value) && value >= 10 && value <= 22) && !(k === 'quitSessions' && (value === 'ask' || value === 'keep')) && !(k === 'phoneAlerts' && bool(value)) && !(k === 'enhanceEngine' && (value === 'claude' || value === 'gpt')))
      throw new Error('bad app setting');
    if (k === 'addon') addonHooks(value); // throws before the switch is saved
    d[k] = value; if (k === 'phoneAlerts' && value && !d.ntfyTopic) d.ntfyTopic = 'ccdesk-' + require('crypto').randomBytes(16).toString('hex'); fs.writeFileSync(DESK, JSON.stringify(d, null, 2)); return;
  }
  const isPlugin = key.startsWith('enabledPlugins.');
  if (!(isPlugin ? bool(value) : ALLOWED[key] && ALLOWED[key](value))) throw new Error('not allowed: ' + key);
  const s = readClaude();
  if (isPlugin) {
    const name = key.slice('enabledPlugins.'.length);
    if (!s.enabledPlugins || !(name in s.enabledPlugins)) throw new Error('unknown plugin');
    s.enabledPlugins[name] = value;
  } else if (key === 'permissions.defaultMode') {
    s.permissions = { ...(s.permissions || {}), defaultMode: value };
  } else {
    s[key] = value;
    // per-model effort overrides would silently win over the top-level one
    if (key === 'effortLevel' && s.modelSettings) for (const m of Object.values(s.modelSettings)) if (m && 'effortLevel' in m) m.effortLevel = value;
  }
  save(s);
}

module.exports = { get, set, FILE };
