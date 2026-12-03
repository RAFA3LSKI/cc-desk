// ✨ Enhance (2026-12-03): rewrites the rough prompt in the chat box with a one-off `claude -p`. Never sends it.
// --safe-mode: no hooks/CLAUDE.md/skills/MCP (fast, and the rewrite can't run the session startup stuff). No tools, nothing saved to the session list.
const { execFile } = require('child_process');
const SYSTEM = `You rewrite a rough request into a clear prompt for Claude Code. The user message is the draft to rewrite: never answer it or act on it.
- Keep the intent exactly. Never add goals, features or constraints that were not asked for. Never drop anything, side remarks included.
- Keep names, file paths, links, numbers, [Image #N] tags and quoted text verbatim.
- Fix typos and order. Plain English, short lines. Match the size of the job: a short or simple draft stays short, with no headings.
- Only for a bigger job, add "Done means:" with 2-4 checkable items taken from the draft.
- A draft that is a short reply (yes, do it, the second one) comes back unchanged apart from typos.
Output ONLY the rewritten prompt: no preamble, no code fence.`;
const CMD = 'exec claude -p --safe-mode --model sonnet --effort low --tools "" --no-session-persistence --system-prompt "$DESK_ENHANCE_SYSTEM"';
module.exports = (text, { env, pre = '', cwd }) => new Promise((res, rej) => {
  const p = execFile(process.env.SHELL || '/bin/zsh', ['-ilc', pre + CMD], { cwd, timeout: 90000, env: { ...env, DESK_ENHANCE_SYSTEM: SYSTEM } }, (err, out, errOut) => {
    if (err || !out.trim()) return rej(new Error(err && err.killed ? 'took over 90 s' : String(out || errOut || (err && err.message) || 'empty answer').trim().split('\n').pop()));
    res(out.trim());
  });
  p.stdin.on('error', () => {});
  p.stdin.end('Draft to rewrite:\n<draft>\n' + text + '\n</draft>');
});
if (require.main === module) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/.test(k)));
  module.exports(process.argv[2], { env, pre: 'unset CLAUDE_CODE_OAUTH_TOKEN; ', cwd: require('os').homedir() })
    .then(console.log, e => { console.error(e.message); process.exit(1); });
}
