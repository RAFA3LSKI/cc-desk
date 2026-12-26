#!/usr/bin/env python3
"""nudge: tell a running Claude Code chat to speed up and report, without interrupting it.

  nudge [hint words]        send to the only busy chat
  nudge -t NAME [hint]      NAME = chat name or session-id prefix
  nudge progress [-t NAME] [--watch]   live view, read from transcripts (no tokens)
  nudge status [-t NAME]    the same as JSON, plus whether the last note was read and when (used by CC Desk)
  nudge hook                (Claude Code hook: hands a waiting nudge to the chat)
"""
import fcntl, glob, json, os, re, sys, time
from datetime import datetime

HOME = os.path.expanduser("~")
BOX = os.environ.get("NUDGE_DIR") or f"{HOME}/.claude/state/nudge"
TTL = 15 * 60
GRACE = 1.0
LONG_CHAT = 300_000  # tokens: above this replies took 10 s against 4 s at 50-150k (measured 2026-12-19)
SILENT = 120
WAITS = re.compile(r"sleep|\bwait|listen\(|\"advance\"", re.I)  # deliberate waiting or stepping: never a loop or a stall
WAIT = 3500  # a waiter retires just before its hook timeout; the next tool call starts a new one
ADVICE = ("[Speed nudge: the user pressed their 'speed up' button. This is not a new task and not an interrupt: "
          "do not reply to it, do not pause to discuss or re-plan around it, stop nothing and restart nothing.]\n"
          "Just apply it from your next action on, using every speed-up that fits:\n"
          "- Split what is left into independent parts and hand them to more agents, launched together in one message, even if you had planned "
          "to do the parts one by one. Only split off a part that is real work (roughly 10 or more tool calls, or minutes of waiting): an agent "
          "takes time to start, so small jobs are faster done yourself in one batched response. Also keep parts that depend on each other or edit the same file. "
          "Never more than 4 agents running together (a budget): queue the rest. Give simple parts to a cheaper model "
          "at low effort.\n"
          "- Brief each agent with: the goal, the files and facts it needs (so it does not look them up again), what not to touch, and the check "
          "that proves its part works. Tell it to keep going until that check passes, or to stop after one failed retry, and to report the check's output either way.\n"
          "- While agents run, keep working on parts that need none of their results; read each result when it arrives.\n"
          "- List what you need next, then request everything that does not depend on another result in one response. Run long commands in "
          "the background and carry on.\n"
          "- Go for the first working version, drop optional work and polish (keep the checks that prove it works), "
          "do not re-read or re-check what you already have, and do not stop to ask about things already covered.\n"
          "- Run only the tests for what you changed; run the full set once at the end.\n"
          "- Steps the user's rules or the plan require (reviews, fresh verification runs, approvals) are not optional work: speeding up never skips them.\n"
          "- As soon as the check that proves the task passes and any required review is done, report and stop.\n"
          "- For a choice that can be undone, pick the sensible default and say which instead of stopping to ask. Still ask before deleting, "
          "spending, publishing or anything else that cannot be undone.\n"
          "- To wait for something, check every few seconds and continue the moment it is done, not one long fixed sleep.\n"
          "- If running agents of yours should change course, SendMessage them.\n"
          "With your next tool call add one short line: done / left / stuck.")


def hook():
    e = json.load(sys.stdin)
    if e.get("agent_id"):  # subagents never consume the main chat's nudge
        return
    for old in glob.glob(os.path.join(BOX, "*")):  # sweep notes nobody picked up
        try:
            if time.time() - os.path.getmtime(old) > TTL:
                os.remove(old)
        except OSError:
            pass
    path = os.path.join(BOX, os.path.basename(str(e["session_id"])))
    if not os.path.exists(path):
        return
    taken = f"{path}.{os.getpid()}"
    os.rename(path, taken)  # atomic: of two parallel tool calls only one delivers it
    with open(taken) as f:
        text = f.read()
    os.remove(taken)
    if e["hook_event_name"] == "Stop":
        if "Hint from the user" not in text:  # the turn is ending anyway: a bare "speed up" is moot, don't force a reply
            return
        print(json.dumps({"decision": "block", "reason": text}))
        return receipt(e["session_id"])
    print(json.dumps({"hookSpecificOutput": {"hookEventName": e["hook_event_name"], "additionalContext": text}}))
    receipt(e["session_id"])


def receipt(sid):
    """Remember that a note reached the chat; the file's time is when."""
    os.makedirs(BOX + "-read", mode=0o700, exist_ok=True)
    open(os.path.join(BOX + "-read", os.path.basename(str(sid))), "w").close()


def wait():
    """Background (asyncRewake) hook, one per chat. It only WAKES Claude (ends a wait on a long job) when a note
    is not picked up: nothing typed. The advice itself still arrives through the normal hook, because Claude
    treats text from a background wake-up as "not from the user" and may refuse it."""
    e = json.load(sys.stdin)
    if e.get("agent_id"):
        return
    # claude -p waits for its background hooks before exiting: a waiter there would hang every scripted run
    if os.environ.get("CLAUDE_CODE_ENTRYPOINT", "cli") != "cli" or os.environ.get("CLAUDE_CODE_SESSION_ATTENDED") == "0":
        return
    sid = os.path.basename(str(e["session_id"]))
    os.makedirs(BOX + "-wait", mode=0o700, exist_ok=True)
    lock = open(f"{BOX}-wait/{sid}", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        return  # this chat already has a waiter
    parent, path, end = os.getppid(), os.path.join(BOX, sid), time.time() + WAIT
    while time.time() < end and os.getppid() == parent:
        if os.path.exists(path):
            time.sleep(GRACE)  # a tool step that is about to finish picks it up without any wake
            if os.path.exists(path) and time.time() - os.path.getmtime(path) < TTL:
                sys.stderr.write("A speed-up note from the user's button is waiting; it arrives with your next tool result. "
                                 "Nothing to do about this line.")
                sys.exit(2)
        time.sleep(0.3)


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def title(sid):
    """The chat's name as the user sees it (last custom-title, else the generated one), or None."""
    for path in glob.glob(f"{HOME}/.claude/projects/*/{sid}.jsonl"):
        with open(path, "rb") as f:
            b = f.read()
        for kind, key in ((b"custom-title", "customTitle"), (b"ai-title", "aiTitle")):
            i = len(b)
            while (i := b.rfind(kind + b'"', 0, i)) >= 0:
                if b[max(i - 9, 0):i].endswith((b'"type":"', b'"type": "')):
                    end = b.find(b"\n", i)
                    try:
                        return json.loads(b[b.rfind(b"\n", 0, i) + 1: end if end >= 0 else len(b)])[key]
                    except (ValueError, KeyError):
                        break
    return None


def chats():
    out = []
    for f in glob.glob(f"{HOME}/.claude/sessions/*.json"):
        try:
            d = json.load(open(f))
        except (OSError, ValueError):
            continue
        if alive(d.get("pid", -1)) and d.get("sessionId"):
            d["name"] = title(d["sessionId"]) or d.get("name")
            out.append(d)
    return sorted(out, key=lambda d: -d.get("updatedAt", 0))


def pick(target):
    all_ = chats()
    if target:
        t = target.casefold()
        hit = [c for c in all_ if str(c.get("name", "")).casefold() == t]
        hit = hit or [c for c in all_ if len(target) >= 8 and c["sessionId"].startswith(target)]
        hit = hit or [c for c in all_ if t in str(c.get("name", "")).casefold()]
    else:
        me = os.environ.get("CLAUDE_CODE_SESSION_ID")
        hit = [c for c in all_ if c.get("status") == "busy" and c["sessionId"] != me]
    if len(hit) == 1:
        return hit[0]["sessionId"], hit[0].get("name") or hit[0]["sessionId"][:8]
    names = "\n".join(f"  {c.get('name') or '?'}  [{c.get('status')}]  {c['sessionId'][:8]}" for c in (hit or all_))
    sys.exit(("No matching chat." if not hit else "More than one chat, pick with -t NAME:") + "\n" + names)


def tailor(d):
    """The hints the user would pick if they knew the state: chosen here, from the transcript."""
    out = []
    total, done = d.get("tasks_total", 0), d.get("tasks_done", 0)
    if d.get("ctx", 0) > LONG_CHAT:
        out.append(f"This chat is very long ({d['ctx'] // 1000}k tokens), so each reply is slower: give heavy remaining work to a fresh agent "
                   "and keep big outputs out of the chat (save to a file, read only what you need).")
    if d.get("loop"):
        out.append(f"You ran {d['loop']}. Do not run it again unchanged: find why, then change the approach.")
    elif d.get("stuck"):
        out.append(f"{d['stuck']}. Check that it is still alive; if the long wait is expected, leave it running. Do other parts meanwhile.")
    if total and done < total and (total - done == 1 or done / total >= 0.8):
        out.append("Nearly done: start nothing new, finish what is left, run the check and any required review, then report.")
    elif d.get("agents", 0) >= 4:
        out.append("4 or more agents are already running: launch no more until one finishes (a required reviewer still runs then), do the parts that need none of their results.")
    elif total - done >= 3 and not d.get("agents"):
        out.append(f"{total - done} tasks are open and no agent is running: hand the independent ones to agents now. "
                   "Open: " + "; ".join(d.get("left", [])[:6]))
    return "".join(f"\nFrom the chat's current state: {line}" for line in out)


def send(target, hint):
    sid, name = pick(target)
    agents = glob.glob(f"{HOME}/.claude/projects/*/{sid}/subagents/*.jsonl")
    waiting_on_agents = any(time.time() - os.path.getmtime(f) < 120 for f in agents)  # the wake-up reaches it
    if not waiting_on_agents and any(c["sessionId"] == sid and c.get("status") == "idle" for c in chats()):
        sys.exit(f"'{name}' is not working right now, so there is nothing to speed up.")
    os.makedirs(BOX, mode=0o700, exist_ok=True)
    text = ADVICE
    try:  # the tailoring is a bonus: a send must never fail because of it
        data = {}
        progress(sid, data)
        text += tailor(data)
    except Exception:
        pass
    text += (f"\nHint from the user, weigh it now: {hint}" if hint else "")
    tmp = f"{BOX}/.{sid}.tmp"
    with open(tmp, "w") as f:
        f.write(text)
    try:
        os.remove(os.path.join(BOX + "-read", sid))  # "read" must mean this press, not an earlier one
    except OSError:
        pass
    os.replace(tmp, f"{BOX}/{sid}")
    try:
        with open(BOX + "-sends.log", "a") as f:
            f.write(f"{datetime.now():%F %T} {sid} done={data.get('tasks_done')} total={data.get('tasks_total')}\n")
    except OSError:
        pass
    print(f"Nudge sent to '{name}'. Nothing is typed into the chat. If it sits in one long command, press Ctrl+B there.")


def rows(path, tail=4_000_000):
    with open(path, "rb") as f:
        size = f.seek(0, 2)
        f.seek(max(0, size - tail))
        for line in f.read().split(b"\n"):
            try:
                yield json.loads(line)
            except ValueError:
                pass


def blocks(d):
    c = (d.get("message") or {}).get("content")
    return [x for x in c if isinstance(x, dict)] if isinstance(c, list) else []


def short(s, n=100):
    s = " ".join(str(s or "").split())
    return s if len(s) <= n else s[: n - 1] + "…"


def desc(x):
    if x.get("name") == "Poll":
        return "waiting on a running script"
    i = x.get("input") or {}
    what = short(i.get("description") or i.get("command") or i.get("file_path") or i.get("code") or i.get("query") or "", 80)
    return f"{x.get('name')}: {what}" if what else str(x.get("name"))


def age_of(stamp):
    try:
        return time.time() - datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0


def progress(sid, data=None):
    found = glob.glob(f"{HOME}/.claude/projects/*/{sid}.jsonl")
    if not found:
        return "No transcript yet for this chat."
    calls, done, bg, todos, tasks, said, since = {}, 0, {}, [], {}, "", {}
    recent, first_task, last_done, n_done = [], None, None, 0  # for the loop warning and the time left
    ctx = 0  # how big the chat is: what the last request sent
    for d in rows(found[0]):
        if d.get("isSidechain"):
            continue
        real = d.get("type") in ("assistant", "user")  # other record types repeat old tool calls
        u = (d.get("message") or {}).get("usage") or {}
        ctx = sum(u.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")) or ctx
        for x in blocks(d) if real else []:
            if x.get("type") == "tool_use":
                calls[x["id"]] = desc(x)
                since[x["id"]] = d.get("timestamp")
                i = x.get("input") or {}
                # waiting again and again is normal, and so is a script that polls: count only calls Claude itself made
                raw_in = json.dumps(i, sort_keys=True)
                if x.get("name") in ("Edit", "Write", "NotebookEdit"):
                    recent = []  # something changed: doing the same thing again now makes sense
                elif x.get("name") != "Poll" and not WAITS.search(raw_in) and (d.get("message") or {}).get("model") != "<synthetic>":
                    recent = (recent + [[x.get("name"), raw_in, desc(x), x["id"], None]])[-20:]
                if x.get("name") == "TodoWrite":
                    todos = i.get("todos") or []
                if x.get("name") == "TaskCreate":
                    tasks[str(len(tasks) + 1)] = [i.get("subject", ""), "pending"]
                if x.get("name") == "TaskUpdate" and str(i.get("taskId")) in tasks:
                    tasks[str(i["taskId"])][1] = i.get("status", "pending")
                if i.get("run_in_background") or x.get("name") == "Monitor":
                    bg[x["id"]] = desc(x)
            elif x.get("type") == "tool_result":
                for r in recent:
                    if r[3] == x.get("tool_use_id"):
                        r[4] = json.dumps(x.get("content"), sort_keys=True)
                if calls.pop(x.get("tool_use_id"), None) is not None:
                    done += 1
                if x.get("is_error"):  # denied or failed: it never started
                    bg.pop(x.get("tool_use_id"), None)
            elif x.get("type") == "text" and d.get("type") == "assistant" and x["text"].strip():
                said = x["text"].strip()
        now_done = sum(t.get("status") == "completed" for t in todos) if todos else sum(s == "completed" for _, s in tasks.values())
        if (todos or tasks) and first_task is None:
            first_task = d.get("timestamp")
        if now_done > n_done:
            last_done = d.get("timestamp")
        n_done = now_done
        raw = json.dumps(d)
        if "<task-notification>" in raw:
            for tid in [t for t in bg if t in raw]:
                bg.pop(tid)
    part = " (recent part of a long chat)" if os.path.getsize(found[0]) > 4_000_000 else ""
    out = [f"Finished tool steps: {done}{part}"]
    if os.path.exists(f"{BOX}/{sid}"):
        out.append("Nudge: waiting for the next tool step")
    items = [(t.get("status"), t.get("content")) for t in todos] or [(s, c) for c, s in tasks.values()]
    if items:
        out.append("Task list:")
        out += [f"  {'✓' if s == 'completed' else '●' if s == 'in_progress' else '○'} {short(c)}" for s, c in items]
    out.append("Running now:")
    running = [v for k, v in calls.items() if k not in bg] + list(bg.values())
    quiet = [(age_of(since.get(k)), v) for k, v in calls.items() if k not in bg]  # (seconds without news, what)
    agents = sorted(glob.glob(found[0][:-6] + "/subagents/*.jsonl"), key=os.path.getmtime, reverse=True)
    for f in agents:
        age = time.time() - os.path.getmtime(f)
        if age > 30 * 60:  # long silent commands are normal; older than this is a dead agent
            continue
        recs = [d for d in rows(f, 300_000) if d.get("type") in ("assistant", "user")]
        if recs and recs[-1]["type"] == "assistant" and not any(x.get("type") == "tool_use" for x in blocks(recs[-1])) \
                and (recs[-1].get("message") or {}).get("stop_reason") == "end_turn":
            continue  # finished
        uses = [x for d in recs for x in blocks(d) if x.get("type") == "tool_use"]
        try:
            label = json.load(open(f[:-6] + ".meta.json")).get("description", "")
        except (OSError, ValueError):
            label = ""
        quiet.append((age, f"agent '{label or os.path.basename(f)[6:14]}'"))
        running.append(f"agent '{label or os.path.basename(f)[6:14]}' ({int(age)}s ago) {desc(uses[-1]) if uses else 'thinking'}")
    out += [f"  - {r}" for r in running] or ["  (nothing: thinking, writing, or finished)"]
    if said:
        out.append("Last thing Claude said:")
        out += ["  " + short(l, 160) for l in said.splitlines() if l.strip()][:8]
    if data is not None:
        oldest = max((q for q in quiet if not WAITS.search(q[1]) and "waiting on a running script" not in q[1]), default=(0, ""))
        seen = [(r[0], r[1], r[4]) for r in recent if r[4] is not None]  # a repeat only if the answer did not change either
        worst = max(seen, key=seen.count, default=None)
        times = seen.count(worst) if worst else 0
        what = next((r[2] for r in recent if worst and (r[0], r[1]) == worst[:2]), "")
        left_min = None  # only from real task counts: the pace so far, once two tasks are done
        if n_done >= 2 and len(items) > n_done and first_task and last_done:
            pace = (age_of(first_task) - age_of(last_done)) / n_done
            left_min = max(1, round((pace * (len(items) - n_done) - age_of(last_done)) / 60))
        data.update(loop=f"the same action {times} times: {short(what, 60)}" if times >= 3 else "",
                    left_min=left_min, agents=sum(r.startswith("agent ") for r in running), ctx=ctx,
                    quiet_s=int(time.time() - max(os.path.getmtime(f) for f in [found[0], *agents])))
        data.update(done=done, tasks_done=sum(s == "completed" for s, _ in items), tasks_total=len(items),
                    left=[short(c, 60) for s, c in items if s != "completed"], running=[short(r, 90) for r in running],
                    stuck=f"{short(oldest[1], 60)}: no news for {int(oldest[0] // 60)} min" if oldest[0] > 180 else "")
        data["stuck"] = data["stuck"] or data["loop"]
    return "\n".join(out)


def status(sid):
    data = {"pending": os.path.exists(f"{BOX}/{sid}"), "read": None, "done": 0, "tasks_done": 0, "tasks_total": 0,
            "left": [], "running": [], "stuck": "", "loop": "", "left_min": None, "agents": 0, "ctx": 0,
            "long": False, "quiet_s": 0, "silent_min": 0}
    try:
        data["read"] = os.path.getmtime(os.path.join(BOX + "-read", sid))
    except OSError:
        pass
    data["details"] = progress(sid, data)
    state = next((c.get("status") for c in chats() if c["sessionId"] == sid), None)
    if state == "waiting":
        data["stuck"] = "it is waiting for your answer"
    data["long"] = data["ctx"] > LONG_CHAT
    if state == "busy" and data["quiet_s"] >= SILENT:  # nothing written by the chat or its agents
        data["silent_min"] = data["quiet_s"] // 60
    return data


def main(argv):
    if argv == ["wait"]:
        try:
            wait()
        except Exception:
            pass  # SystemExit(2) is not an Exception, so the wake still happens
        return
    if argv[:1] == ["hook"]:
        try:
            hook()
        except Exception:
            pass  # a hook error must never get in the chat's way
        return
    if argv[:1] in (["-h"], ["--help"]):
        return print(__doc__)
    # "nudge progress bars look wrong" is a hint, not the progress command
    is_cmd = argv[:1] == ["send"] or (argv[:1] in (["progress"], ["pending"], ["status"]) and (len(argv) == 1 or argv[1] in ("-t", "--watch")))
    cmd = argv.pop(0) if is_cmd else "send"
    target, watch = None, "--watch" in argv
    argv = [a for a in argv if a != "--watch"]
    if argv[:1] == ["-t"] and len(argv) > 1:
        target, argv = argv[1], argv[2:]
    if cmd == "send":
        return send(target, " ".join(argv).strip())
    sid, name = pick(target)
    if cmd == "pending":
        return print("yes" if os.path.exists(f"{BOX}/{sid}") else "no")
    if cmd == "status":
        return print(json.dumps(status(sid)))
    while True:
        view = f"== {name} ==\n{progress(sid)}"
        if not watch:
            return print(view)
        print("\033[2J\033[H" + view + "\n\n(Ctrl-C closes this view only)", flush=True)
        try:
            time.sleep(3)
        except KeyboardInterrupt:
            return


if __name__ == "__main__":
    main(sys.argv[1:])
