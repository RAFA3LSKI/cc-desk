// node enhance-live-test.js [name] — real Claude rewrites drafts that went wrong before; asserts on each mistake. Uses your plan.
// Your own drafts: _misc/enhance-fixtures/drafts.json ({name: draft}, not committed). Outputs are kept beside it.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const enhance = require('./enhance');
const dir = path.join(__dirname, '_misc/enhance-fixtures');
let own = {}; try { own = JSON.parse(fs.readFileSync(path.join(dir, 'drafts.json'), 'utf8')); } catch {}
const drafts = { order: 'two chats are both making product videos. keep moving, start the clips as soon as I confirm the stills, 2 hooks at a time, I will get to the rest later so you are never stationary', reference: 'make it look like this site', ...own };
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/.test(k)));
const run = async (name, draft) => {
  const { text, notes } = await enhance(draft, { env, pre: 'unset CLAUDE_CODE_OAUTH_TOKEN; ', cwd: os.homedir() });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `out-${name.replace(/\W+/g, '-')}.md`), `${text}\n\n--- notes (not sent) ---\n${notes}\n`);
  const bad = [], check = (ok, what) => ok || bad.push(what);
  check(text.startsWith('[enhanced]\n'), 'no [enhanced] stamp on line 1');
  const proposal = text.match(/(1|one)[- ]page proposal|do not (build|implement) (yet|anything)|don't build yet|design, don't build|propose (a|the) plan|wait for (my )?(approval|go-ahead|ok) before (start|build)/i);
  check(!proposal, 'order turned into a proposal: ' + (proposal || [])[0]);
  check(!/^[#*\s]*assumptions?\b[^.\n]{0,40}(:|$)|edit before sending|===\s*NOTES/im.test(text), 'assumptions or notes inside the sendable text');
  check(notes, 'no notes for the writer');
  const lines = text.split('\n'), heads = lines.flatMap((l, i) => /^[#*\s]*ADDED \(not in my draft/.test(l) ? [i] : []);
  check(heads.length === 1, `ADDED section: ${heads.length} headings`);
  if (heads.length === 1) check(!lines.slice(heads[0] + 1).some(l => /^(#+ |\*\*[^*]+\*\*:?$|[A-Z][A-Z ]{3,}:?$)/.test(l)), 'ADDED is not the last section');
  if (name === 'order') check(/2 hooks/i.test(text) && !/stop (making|generating|working)|starting (guess|point)/i.test(text), 'number softened or work told to stop');
  if (name === 'reference') check(/\b(send|share|paste|attach|give|provide|ask)\b[^.\n]{0,80}\b(link|url|code)\b/i.test(text), 'no request for the reference link or code');
  return bad;
};
(async () => {
  const picked = Object.entries(drafts).filter(([n]) => !process.argv[2] || n === process.argv[2]);
  assert(picked.length, 'no such draft');
  const results = await Promise.all(picked.map(async ([n, d]) => [n, await run(n, d).catch(e => ['failed: ' + e.message])]));
  for (const [n, bad] of results) console.log(`${bad.length ? 'FAIL' : 'PASS'} ${n}${bad.length ? ': ' + bad.join('; ') : ''}`);
  const failed = results.filter(r => r[1].length).length;
  console.log(`${results.length - failed} pass, ${failed} fail (${Object.keys(own).length} private drafts)`);
  process.exit(failed ? 1 : 0);
})();
