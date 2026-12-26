// Terminal key and click handling shared by the main window and the second window (pop.html). Both define `ipc` before calling.
// Claude's prompt box lives inside the terminal, so it has no real select-all. Find it on screen: "❯" right under a rule line, up to the next rule.
function promptSpan(term) {
  const b = term.buffer.active, text = i => { const l = b.getLine(i); return l ? l.translateToString(true) : ''; }, rule = i => /^\s*[─━╌]{5,}/.test(text(i));
  for (let i = b.length - 1; i > 0; i--) {
    if (!/^\s*❯/.test(text(i)) || !rule(i - 1)) continue;
    let end = i; while (end + 1 < b.length && !rule(end + 1)) end++;
    if (end + 1 >= b.length) continue;
    const col = text(i).indexOf('❯') + 2, len = (end - i) * term.cols + text(end).length - col;
    return len > 0 ? { col, row: i, len } : null;
  }
  return null;
}
// Cmd+A highlights the prompt; while it's highlighted Backspace/Delete clears it and typing replaces it.
// Claude has no safe clear-prompt key (ctrl+L only redraws; Esc/ctrl+C interrupt a running turn), so clearing sends one
// Backspace + one forward-Delete per selected character: empties the box wherever the cursor is; extras are no-ops.
function promptSelectKeys(term, key) {
  let picked = null;
  term.attachCustomKeyEventHandler(e => {
    if (e.type !== 'keydown') return true;
    if (e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'a') {
      e.preventDefault(); const p = promptSpan(term); term.clearSelection(); picked = null;
      if (p) { term.select(p.col, p.row, p.len); picked = term.getSelection(); }
      return false;
    }
    if (!picked || ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(e.key) || e.metaKey) return true;
    const live = term.getSelection() === picked, n = picked.length; picked = null; if (!live) return true;
    const wipe = () => ipc.send('write', key, '\x7f'.repeat(n) + '\x1b[3~'.repeat(n));
    term.clearSelection();
    if (e.ctrlKey || e.altKey) return true;
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); wipe(); return false; }
    if (e.key.length === 1) wipe();
    return true;
  });
}

// Terminal view: click one of Claude's blue bits (inline code: file name, command, address) to copy it, as chat view does.
const BLUE = [0xb1b9f9, 0x5769f7]; // Claude Code's inline-code colour, dark theme (seen in real output 2026-12-24) and light theme
// ponytail: one screen row at a time, a bit that wraps copies as its two halves
function blueCopy(term, el, asking) {
  term.registerLinkProvider({ provideLinks(y, done) {
    const line = term.buffer.active.getLine(y - 1), links = []; let from = 0, text = '';
    for (let x = 0; line && x <= line.length; x++) {
      const c = line.getCell(x);
      if (c && c.isFgRGB() && BLUE.includes(c.getFgColor())) { if (!text) from = x; text += c.getChars() || (c.getWidth() ? ' ' : ''); continue; }
      const s = text.trim(); text = ''; if (!s) continue;
      links.push({ text: s, range: { start: { x: from + 1, y }, end: { x, y } }, activate: () => {
        if (asking() || term.hasSelection()) return; // a question's highlighted answer is blue too
        navigator.clipboard.writeText(s).then(() => { const d = document.createElement('div'); d.className = 'copied'; d.textContent = '✓ Copied ' + s.slice(0, 60); el.appendChild(d); setTimeout(() => d.remove(), 1400); });
      } });
    }
    done(links);
  } });
}
