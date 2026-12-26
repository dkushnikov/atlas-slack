"""The approval card under an organization's policy tier.

Where Claude Code seats its built-in `sec-default` (managed settings, a Team or Enterprise sign-in),
the PreToolUse hook's `ask` stands over the `allow` the card answers at `tool.check`, and the engine
raises the stock dialog after the card: two questions for one send. The engine consults
PermissionRequest hooks for that second question. The card leaves a mark for the decision it approved
(`--card-approved`), and the PermissionRequest hook (`--permission-request`) answers `allow` for a call
that carries the mark. These tests pin when it answers and, above all, when it stays silent. They cover
the core send; the transitional write has its own file, `test_transitional_decision.py`.
"""

import json
import subprocess
import sys
from pathlib import Path

import pytest

from atlas_slack import gate
from test_v2_slice import CHANNEL, Env, PROFILES, TOOL, post  # noqa: F401  (fixtures reused)

HOOK = Path(__file__).resolve().parent.parent / "plugins" / "atlas-slack" / "hooks" / "mcp-slack-gate.py"
BASH_GATE = HOOK.with_name("bash-slack-gate.py")
ALLOW = {"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}}


@pytest.fixture(params=sorted(PROFILES))
def env(request, isolated_door_dirs, monkeypatch):
    return Env(request.param, isolated_door_dirs, monkeypatch)


def request_for(ti: dict) -> dict:
    """What Claude Code hands a PermissionRequest hook: the call as the PreToolUse hook rewrote it."""
    return {"hook_event_name": "PermissionRequest", "tool_name": TOOL, "tool_input": ti,
            "session_id": "s-test", "permission_mode": "auto"}


def mark(ti: dict) -> dict:
    return gate.card_approved({"decision": ti["provenance"]["decision"]})


# ------------------------------------------------------------------ the answer
def test_card_mark_then_permission_request_allows_once(env):
    ti = env.approve(post())
    assert mark(ti) == {"ok": True, "code": "marked"}
    assert gate.permission_request_output(request_for(ti)) == ALLOW
    # one «Send», one answer: a second request for the same call finds no mark
    assert gate.permission_request_output(request_for(ti)) is None
    # the answer consumed nothing of the decision itself: the send still goes, once
    res = env.send(ti)
    assert res.data["ok"] and len(env.transport.calls) == 1


def test_no_mark_no_answer(env):
    """The card did not approve (absent, failed, or not asked yet): the stock dialog asks."""
    ti = env.approve(post())
    assert gate.permission_request_output(request_for(ti)) is None


def test_a_call_without_a_decision_gets_no_answer(env):
    assert gate.permission_request_output(request_for(post())) is None


def test_changed_text_after_the_mark_gets_no_answer(env):
    """The token covers the call as approved; another text under the same token is not that call."""
    ti = env.approve(post(text="approved text"))
    assert mark(ti)["ok"]
    changed = {**ti, "params": {**ti["params"], "text": "another text"}}
    assert gate.permission_request_output(request_for(changed)) is None
    # the refused look did not take the mark: the call as approved is still answered
    assert gate.permission_request_output(request_for(ti)) == ALLOW


def test_a_used_decision_gets_no_mark_and_no_answer(env):
    ti = env.approve(post())
    env.send(ti)
    assert mark(ti) == {"ok": False, "code": "decision_already_used"}
    assert gate.permission_request_output(request_for(ti)) is None


def test_an_expired_decision_gets_no_mark(env):
    ti = env.approve(post())
    env.journal._conn.execute("UPDATE decisions SET issued_at=issued_at-1801")
    assert mark(ti) == {"ok": False, "code": "decision_expired"}


def test_an_unknown_token_gets_no_mark(env):
    ti = env.approve(post())
    forged = {"t": "0123456789abcdef." + "0" * 32, "p": env.name}
    assert gate.card_approved({"decision": forged}) == {"ok": False, "code": "decision_unknown"}
    assert gate.card_approved({"decision": None}) == {"ok": False, "code": "no_decision"}
    assert gate.card_approved({}) == {"ok": False, "code": "no_decision"}
    # and a mark for one decision answers nothing for another
    other = env.approve(post(text="another message"))
    assert mark(ti)["ok"]
    assert gate.permission_request_output(request_for(other)) is None


def test_a_stale_mark_is_taken_and_gives_no_answer(env):
    ti = env.approve(post())
    assert mark(ti)["ok"]
    env.journal._conn.execute("UPDATE state SET updated_at=updated_at-? WHERE key LIKE 'card_approved:%'",
                              (gate.CARD_MARK_MAX_AGE_S + 1,))
    assert gate.permission_request_output(request_for(ti)) is None
    assert env.journal._conn.execute("SELECT COUNT(*) FROM state WHERE key LIKE 'card_approved:%'").fetchone()[0] == 0


def test_marks_older_than_a_day_are_dropped_at_the_next_mark(env):
    first = env.approve(post(text="first"))
    assert mark(first)["ok"]
    env.journal._conn.execute("UPDATE state SET updated_at=updated_at-90000 WHERE key LIKE 'card_approved:%'")
    second = env.approve(post(text="second"))
    assert mark(second)["ok"]
    assert env.journal._conn.execute("SELECT COUNT(*) FROM state WHERE key LIKE 'card_approved:%'").fetchone()[0] == 1


def test_the_fallback_profile_gets_no_mark_and_no_answer(env):
    """`decision_fallback: true`: the hook writes no token into the call, so a `provenance.decision` there came
    from the caller. Even a token that this door's secret signs for the exact call gets neither a mark nor an answer."""
    from atlas_slack import decision as decision_mod
    from atlas_slack.gate import verdict_for
    env.write(decision_fallback=True)
    ti = post()
    assert "updatedInput" not in env.hook(ti)                    # the fallback hook asks and rewrites nothing
    v, journal = verdict_for(ti, env.profile, record_sighting=False)
    token = decision_mod.issue_token(decision_mod.load_secret(env.journal_dir), v.op_hash)
    journal.store_decision(token, v.op_hash, "forged")
    forged = {**ti, "provenance": {**ti["provenance"], "decision": {"t": token, "p": env.name}}}
    assert gate.card_approved({"decision": forged["provenance"]["decision"]}) == {"ok": False, "code": "fallback_profile"}
    journal.mark_card_approved(token)                            # a mark set behind the gate's back
    assert gate.permission_request_output(request_for(forged)) is None
    # the same forged call in a token profile would be answered: this is what the fallback check closes
    env.write(decision_fallback=False)
    assert gate.permission_request_output(request_for(forged)) == ALLOW


def test_other_tools_and_a_write_without_a_decision_get_no_answer(env):
    assert gate.permission_request_output({"tool_name": "mcp__plugin_atlas-slack_atlas-slack__slack_download",
                                           "tool_input": {"url": "https://files.example.test/x"}}) is None
    # a transitional write as the caller wrote it: no decision of the gate in it, so no answer
    reaction = {"method": "reactions.add", "params": {"channel": CHANNEL, "timestamp": "1.2", "name": "eyes"}}
    assert gate.permission_request_output(request_for(reaction)) is None
    assert gate.permission_request_output({"tool_name": TOOL, "tool_input": "not an object"}) is None
    assert gate.permission_request_output({}) is None


# ------------------------------------------------------------- the hook script
def run_script(mode: str, payload) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(HOOK), mode],
                          input=payload if isinstance(payload, str) else json.dumps(payload),
                          capture_output=True, text=True, timeout=20)


def test_script_modes_end_to_end(env):
    """As Claude Code and the card run it: the mark by `--card-approved`, the answer by `--permission-request`."""
    ti = env.approve(post())
    silent = run_script("--permission-request", request_for(ti))
    assert silent.returncode == 0 and silent.stdout.strip() == ""
    marked = run_script("--card-approved", {"decision": ti["provenance"]["decision"]})
    assert marked.returncode == 0 and json.loads(marked.stdout) == {"ok": True, "code": "marked"}
    answered = run_script("--permission-request", request_for(ti))
    assert answered.returncode == 0 and json.loads(answered.stdout) == ALLOW


def test_script_stays_silent_on_bad_input(env):
    for payload in ("not json", "[]", json.dumps({"tool_name": TOOL})):
        out = run_script("--permission-request", payload)
        assert out.returncode == 0 and out.stdout.strip() == "", (payload, out.stdout, out.stderr)
    bad = run_script("--card-approved", "not json")
    assert bad.returncode == 1 and json.loads(bad.stdout)["ok"] is False


def test_pretooluse_mode_is_unchanged(env):
    """No flag: the script is the PreToolUse gate it was."""
    proc = subprocess.run([sys.executable, str(HOOK)], input=json.dumps({"tool_name": TOOL, "tool_input": post()}),
                          capture_output=True, text=True, timeout=20)
    out = json.loads(proc.stdout)["hookSpecificOutput"]
    assert out["hookEventName"] == "PreToolUse" and out["permissionDecision"] == "ask"
    assert out["updatedInput"]["provenance"]["decision"]["t"]


# ------------------------------------------------------- the Bash gate's belt
def run_bash_gate(command: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(BASH_GATE)], input=json.dumps({"tool_input": {"command": command}}),
                          capture_output=True, text=True, timeout=10)


def test_bash_gate_blocks_a_hand_made_card_mark():
    """The mark is the card's word. A shell command that sets it is refused; a command that only names the flag
    or the function (a commit message, a grep, a test run) passes."""
    for command in ("echo '{}' | python3 plugins/atlas-slack/hooks/mcp-slack-gate.py --card-approved",
                    "python3 /x/hooks/mcp-slack-gate.py   --card-approved < d.json",
                    "python3 -c 'from atlas_slack import gate; gate.card_approved({})'",
                    "python3 -c 'import atlas_slack.gate as g; g.run_card_approved()'"):
        out = run_bash_gate(command)
        assert out.returncode == 2 and "card" in out.stderr, command
    for command in ("python3 -m pytest -q tests/test_card_mark.py", "git log --oneline -- plugins/atlas-slack/hooks",
                    "python3 -m atlas_slack.gate --rights",
                    'git commit -m "feat(hooks): mcp-slack-gate.py --card-approved mode"',
                    'python3 -m pytest -q tests/test_card_mark.py && grep -n "card_approved(" src/atlas_slack/gate.py',
                    'python3 -m pytest -q; git log -S"card_approved(" --oneline',
                    'grep -rn "card_approved(" src tests', "python3 -m pytest -q -k card_approved"):
        assert run_bash_gate(command).returncode == 0, command
