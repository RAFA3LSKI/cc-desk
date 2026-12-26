#!/usr/bin/env python3
"""python3 test_nudge.py"""
import json, os, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
box = tempfile.mkdtemp()


def hook(event="PostToolUse", sid="s1", **extra):
    return subprocess.run([sys.executable, "-I", f"{HERE}/nudge.py", "hook"], env={**os.environ, "NUDGE_DIR": box},
                          input=json.dumps({"session_id": sid, "hook_event_name": event, **extra}),
                          capture_output=True, text=True, check=True).stdout


def put(age=0):
    with open(f"{box}/s1", "w") as f:
        f.write("go faster")
    os.utime(f"{box}/s1", (time.time() - age,) * 2)


assert hook() == ""  # off: no output at all
put()
assert hook(agent_id="a1") == "" and os.path.exists(f"{box}/s1")  # subagents never eat it
assert hook(sid="other") == "" and os.path.exists(f"{box}/s1")  # other chats never see it
assert json.loads(hook("PreToolUse"))["hookSpecificOutput"] == {"hookEventName": "PreToolUse", "additionalContext": "go faster"}
assert hook() == "" and not os.listdir(box)  # once only
put()
assert hook("Stop") == "" and not os.listdir(box)  # bare speed-up at the end of a turn: dropped, no forced reply
with open(f"{box}/s1", "w") as f:
    f.write("go faster\nHint from the user, weigh it now: x")
assert json.loads(hook("Stop"))["decision"] == "block" and hook("Stop") == ""  # a hint is never lost, delivered once
put(age=3600)
assert hook() == "" and not os.listdir(box)  # stale: dropped
assert subprocess.run([sys.executable, "-I", f"{HERE}/nudge.py", "hook"], input="garbage", env={**os.environ, "NUDGE_DIR": box},
                      capture_output=True, text=True).returncode == 0  # fails open

def waiter(sid="s1", scripted=None, **extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_CODE_")}
    env.update({"NUDGE_DIR": box}, **(scripted or {}))
    return subprocess.Popen([sys.executable, "-I", f"{HERE}/nudge.py", "wait"], env=env,
                            stdin=subprocess.PIPE, stderr=subprocess.PIPE, text=True), json.dumps({"session_id": sid, **extra})


p, data = waiter()
p.stdin.write(data); p.stdin.close()
time.sleep(0.6); put()
assert p.wait(8) == 2 and "Nothing to do" in p.stderr.read() and os.path.exists(f"{box}/s1")  # wakes, leaves the note
assert hook().strip()  # the normal hook then delivers it
p, data = waiter()
p.stdin.write(data); p.stdin.close()
time.sleep(0.6); put(); assert hook().strip(); time.sleep(2); assert p.poll() is None  # picked up in time: no wake
q, data = waiter()
q.stdin.write(data); q.stdin.close(); assert q.wait(5) == 0  # one waiter per chat
p.kill()
a, data = waiter(agent_id="a1")
a.stdin.write(data); a.stdin.close(); assert a.wait(5) == 0  # subagents get none
for scripted in ({"CLAUDE_CODE_ENTRYPOINT": "sdk-cli"}, {"CLAUDE_CODE_SESSION_ATTENDED": "0"}):
    s, data = waiter(scripted=scripted)
    s.stdin.write(data); s.stdin.close(); assert s.wait(5) == 0  # claude -p must never be kept alive
assert os.path.exists(f"{box}-read/s1")  # a delivered note leaves a receipt
r = subprocess.run([sys.executable, "-I", "-c", f"import sys; sys.path.insert(0, {HERE!r}); import nudge; print(nudge.status('nobody')['pending'], nudge.status('nobody')['read'])"],
                   env={**os.environ, "NUDGE_DIR": box}, capture_output=True, text=True, check=True).stdout
assert r.split() == ["False", "None"]
sys.path.insert(0, HERE)
import nudge
assert nudge.tailor({}) == ""  # nothing known: only the standard advice
assert "Do not run it again" in nudge.tailor({"loop": "the same action 3 times: Bash", "stuck": "x"})
assert "still alive" in nudge.tailor({"stuck": "Bash: no news for 4 min"})
assert "required review" in nudge.tailor({"tasks_total": 5, "tasks_done": 4})  # never hint past a review
assert "hand the independent ones" in nudge.tailor({"tasks_total": 6, "tasks_done": 1, "left": ["a", "b"]})
assert "launch no more" in nudge.tailor({"tasks_total": 9, "tasks_done": 1, "agents": 4})

# loop warning and time left, read from a made transcript
home = tempfile.mkdtemp()
os.makedirs(f"{home}/.claude/projects/p")
def row(minutes_ago, name, inp, n):
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - minutes_ago * 60))
    return json.dumps({"type": "assistant", "timestamp": stamp, "message": {"content": [{"type": "tool_use", "id": f"t{n}", "name": name, "input": inp}]}})
def result(n, text):
    return json.dumps({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": f"t{n}", "content": text}]}})
def todos(done): return {"todos": [{"content": f"task {i}", "status": "completed" if i < done else "pending"} for i in range(4)]}
with open(f"{home}/.claude/projects/p/s9.jsonl", "w") as f:
    f.write("\n".join([row(10, "TodoWrite", todos(0), 1), row(6, "TodoWrite", todos(1), 2), row(0, "TodoWrite", todos(2), 3)]
                      + [r for i in range(3) for r in (row(0, "Bash", {"command": "make"}, 4 + i), result(4 + i, "boom"))]
                      + [r for i in range(3) for r in (row(0, "Bash", {"command": "sleep 60; tail log"}, 60 + i), result(60 + i, "same"))] + [row(0, "Poll", {}, 20 + i) for i in range(5)]) + "\n")
with open(f"{home}/.claude/projects/p/s9.jsonl", "a") as f:  # a script polling 9 times is not a loop
    for i in range(9):
        r = json.loads(row(0, "db_list", {}, 40 + i)); r["message"]["model"] = "<synthetic>"; f.write(json.dumps(r) + "\n")
nudge.HOME = home
d = {}
nudge.progress("s9", d)
assert d["loop"].startswith("the same action 3 times: Bash") and d["left_min"] == 10, d  # 5 min a task, 2 left; Poll never counts
def loop_of(rows):
    with open(f"{home}/.claude/projects/p/s8.jsonl", "w") as f:
        f.write("\n".join(rows) + "\n")
    out = {}; nudge.progress("s8", out); return out["loop"]
same = lambda out: [r for i in range(3) for r in (row(0, "Bash", {"command": "t"}, i), result(i, out(i)))]
assert loop_of(same(lambda i: "boom"))
assert not loop_of(same(lambda i: f"new {i}"))  # the answer changes: not a loop
assert not loop_of(same(lambda i: "boom") + [row(0, "Edit", {"file_path": "a"}, 9)])  # an edit resets it
assert "very long (412k" in nudge.tailor({"ctx": 412_345}) and nudge.tailor({"ctx": 100_000}) == ""
with open(f"{home}/.claude/projects/p/s7.jsonl", "w") as f:
    r = json.loads(row(0, "Bash", {"command": "x"}, 1))
    r["message"]["usage"] = {"input_tokens": 5, "cache_read_input_tokens": 300_000, "cache_creation_input_tokens": 20_000}
    f.write(json.dumps(r) + "\n")
os.utime(f"{home}/.claude/projects/p/s7.jsonl", (time.time() - 300,) * 2)
nudge.chats = lambda: [{"sessionId": "s7", "status": "busy"}]
d = nudge.status("s7")
assert d["ctx"] == 320_005 and d["long"] and d["silent_min"] == 5, d
nudge.chats = lambda: [{"sessionId": "s7", "status": "idle"}]
assert nudge.status("s7")["silent_min"] == 0  # a finished chat is not "silent"
print("OK")
