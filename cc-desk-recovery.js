'use strict';
// Native CC Desk entry point. No shell, no Claude commands, no helper restart.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const HOME = os.homedir();
const STATE = path.join(HOME, '.local/state/claude-recovery-monitor');
const STORE = path.join(HOME, '.local/state/claude-recovery-v2.1');
const CHECKPOINT = path.join(HOME, '.local/share/claude-recovery-v2.1/checkpoint.py');
let running = false;
function status() {
  try {
    const p = path.join(STATE, 'status.json');
    if (fs.lstatSync(p).isSymbolicLink() || fs.statSync(p).size > 65536) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch { return null; }
}
function alive(s) { return s && !s.stopped && Number.isFinite(Date.parse(s.heartbeat)) && Date.now() - Date.parse(s.heartbeat) < 15000; }
function queue() {
  const st = status();
  if (!alive(st)) return false;
  const d = fs.lstatSync(STATE);
  if (!d.isDirectory() || d.isSymbolicLink() || (d.mode & 0o077) !== 0 || (process.getuid && d.uid !== process.getuid())) throw Error('Recovery monitor directory is not private');
  try { fs.writeFileSync(path.join(STATE, 'REQUEST'), 'checkpoint\n', { mode: 0o600, flag:'wx' }); } catch(e) { if(e.code !== 'EEXIST') throw e; }
  return true;
}
async function showRecovery(electron, win) {
  const { dialog, shell } = electron;
  const s = status();
  const details = alive(s) ? `Monitor running; helper ${s.connected?'connected':'not connected'}.\nJournal: ${Math.round((s.journal_bytes||0)/1048576)} MiB.\n${s.journal_paused||''}\n${s.checkpoint_running?'Checkpoint running.':s.checkpoint_pending?'Checkpoint queued.':''}` : 'Monitor not running or its status is stale. Manual checkpoint remains available.';
  const choice = await dialog.showMessageBox(win,{type:'info',title:'CC Desk Recovery',message:'Local session recovery',detail:details,buttons:['Create checkpoint','Open recovery folder','Close'],defaultId:0,cancelId:2});
  if(choice.response===1) { const result=await shell.openPath(fs.existsSync(STORE)?STORE:path.join(HOME,'.local/state')); if(result) await dialog.showMessageBox(win,{type:'error',message:result}); return; }
  if(choice.response!==0) return;
  try {
    if(queue()) { await dialog.showMessageBox(win,{message:'Checkpoint requested',detail:'The independent monitor will run a bounded capture. No Claude calls. Inspect the recovery status after it finishes.'}); return; }
    if(running) { await dialog.showMessageBox(win,{message:'Checkpoint already running'}); return; }
    if(!fs.existsSync(CHECKPOINT)) throw Error('Recovery engine is not installed');
    running=true;
    const result=await new Promise(resolve=>cp.execFile('/usr/bin/python3',[CHECKPOINT],{timeout:10*60*1000,maxBuffer:256*1024},(err,stdout,stderr)=>resolve({err,stdout,stderr})));
    running=false;
    const summary=result.stdout.split('\n').filter(l=>/^PRIVATE CHECKPOINT:|^CONTINUATION:/.test(l)).join('\n');
    await dialog.showMessageBox(win,{type:result.err?'warning':'info',message:result.err?'Checkpoint partial or not completed':'Checkpoint created',detail:(summary||result.stderr.slice(-1000)||'Inspect local recovery folder.')+'\nNo Claude calls.'});
  } catch(e) { running=false; await dialog.showMessageBox(win,{type:'error',message:'Recovery could not start',detail:String(e.message||e)}); }
}
module.exports={showRecovery,status,alive};
