// node lexicon-test.js [lexicon.md] : every row has 2 cells, no plain phrase twice.
const fs = require('fs'), path = require('path'), assert = require('assert');
const lines = fs.readFileSync(process.argv[2] || path.join(__dirname, 'lexicon.md'), 'utf8').split('\n');
const bad = [], seen = new Set();
lines.forEach((l, i) => {
  if (!l.startsWith('|')) return;
  if (!/^\|\s*[^|\s][^|]*\|\s*[^|\s][^|]*\|$/.test(l)) return bad.push(`${i + 1}: not "| plain | term |": ${l}`);
  const plain = l.split('|')[1].trim();
  if (plain === 'plain words' || /^-+$/.test(plain)) return;
  for (const p of plain.split(' / ')) {
    if (seen.has(p.toLowerCase())) bad.push(`${i + 1}: phrase repeats: ${p}`);
    seen.add(p.toLowerCase());
  }
});
assert(!bad.length, `${bad.length} problems\n` + bad.slice(0, 10).join('\n'));
console.log(`LEXICON OK (${seen.size} phrases)`);
