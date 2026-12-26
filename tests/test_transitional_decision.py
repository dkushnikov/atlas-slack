"""One question for a transitional write under an organization's policy tier.

A transitional write (a reaction, a delete, a pin, structure) asked twice where a policy tier is seated:
the compact card, then the stock dialog. Now the PreToolUse hook puts a one-time decision into the call,
bound to {method, params, voice, profile}; the card marks it after «Proceed»; the PermissionRequest hook
answers for it once and consumes it. No server checks this decision: the ask and the card stay the gate.

These tests pin three things. The decision in a call is always the gate's own. The answer comes only for
the call the person approved, once. A voice flag that the hook and the server would read differently is
refused before anything is asked.
"""

import json
import subprocess
import sys
from pathlib import Path

import pytest

from atlas_slack import decision as decision_mod
from atlas_slack import gate
from atlas_slack.gate import hook_output
from atlas_slack.journal import Journal, JournalUnavailable, token_hash
from test_v2_slice import CHANNEL, Env, PROFILES, TOOL, post  # noqa: F401  (fixtures reused)

HOOK = Path(__file__).resolve().parent.parent / "plugins" / "atlas-slack" / "hooks" / "mcp-slack-gate.py"
ALLOW = {"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}}
TS = "1765872000.000100"


@pytest.fixture(params=sorted(PROFILES))
def env(request, isolated_door_dirs, monkeypatch):
    return Env(request.param, isolated_door_dirs, monkeypatch)


def reaction(name="eyes", as_bot=False, **extra):
    return {"method": "reactions.add", "params": {"channel": CHANNEL, "timestamp": TS, "name": name},
            "as_bot": as_bot, **extra}


def delete(ts=TS, as_bot=True):
    return {"method": "chat.delete", "params": {"channel": CHANNEL, "ts": ts}, "as_bot": as_bot}


def pre(ti: dict, mode: str | None = "default") -> dict:
    """The PreToolUse answer for one call, as Claude Code asks for it."""
    data = {"tool_name": TOOL, "tool_input": ti, "session_id": "s-test"}
    if mode is not None:
        data["permission_mode"] = mode
    return hook_output(data)["hookSpecificOutput"]


def request_for(ti: dict, mode: str = "default") -> dict:
    """What Claude Code hands a PermissionRequest hook: the call as the PreToolUse hook rewrote it."""
    return {"hook_event_name": "PermissionRequest", "tool_name": TOOL, "tool_input": ti,
            "session_id": "s-test", "permission_mode": mode}


def approved(ti: dict) -> dict:
    out = pre(ti)
    assert out["permissionDecision"] == "ask", out
    return out["updatedInput"]


def mark(ti: dict) -> dict:
    return gate.card_approved({"decision": ti["provenance"]["decision"]})


def rows(env) -> list[dict]:
    return [dict(r) for r in env.journal._conn.execute("SELECT * FROM decisions ORDER BY issued_at").fetchall()]


# ------------------------------------------------------------- the decision in the call
def test_a_transitional_ask_carries_a_one_time_decision(env):
    from atlas_slack import __version__
    ti = reaction()
    out = pre(ti)
    assert out["permissionDecision"] == "ask" and out["permissionDecisionReason"].split("\n")[-1].startswith("facts: ")
    updated = out["updatedInput"]
    assert {k: v for k, v in updated.items() if k != "provenance"} == ti       # nothing of the call is rewritten
    decision = updated["provenance"]["decision"]
    assert set(decision) == {"t", "p", "v"} and len(decision["t"]) == 49
    assert decision["p"] == env.name and decision["v"] == __version__
    [row] = rows(env)
    assert row["token_hash"] == token_hash(decision["t"]) and row["consumed_at"] is None
    assert row["adapter"] == f"cc-hook v={__version__} transitional session=s-test"
    assert row["op_hash"] == gate._transitional_hash(ti["method"], ti["params"], False, env.profile)


def test_two_asks_for_the_same_call_get_two_decisions(env):
    first, second = approved(reaction()), approved(reaction())
    assert first["provenance"]["decision"]["t"] != second["provenance"]["decision"]["t"]
    assert len(rows(env)) == 2


def test_the_caller_provenance_stays_and_a_caller_decision_is_replaced(env):
    forged = {"t": "0123456789abcdef." + "0" * 32, "p": env.name}
    updated = approved(reaction(provenance={"comm_id": "20261226-a1b2", "decision": forged}))
    assert updated["provenance"]["comm_id"] == "20261226-a1b2"
    assert updated["provenance"]["decision"]["t"] != forged["t"]
    # a provenance that is no object carries nothing the gate keeps
    assert set(approved(reaction(provenance="not an object"))["provenance"]) == {"decision"}


@pytest.mark.parametrize("mode", ["default", "auto", "acceptEdits", "plan", None])
def test_a_decision_in_every_mode_where_the_ask_reaches_a_person(env, mode):
    out = pre(reaction(), mode)
    assert out["permissionDecision"] == "ask" and out["updatedInput"]["provenance"]["decision"]["t"]


@pytest.mark.parametrize("mode", ["bypassPermissions", "dontAsk", "somethingNew"])
def test_no_decision_outside_the_profile_modes_and_the_ask_stays(env, mode):
    """Today's gate semantics for a transitional write: the plain ask. No decision, so no answer later."""
    out = pre(reaction(), mode)
    assert out["permissionDecision"] == "ask" and "updatedInput" not in out
    assert rows(env) == []


def test_no_decision_for_a_fallback_profile(env):
    env.write(decision_fallback=True)
    out = pre(reaction())
    assert out["permissionDecision"] == "ask" and "updatedInput" not in out and rows(env) == []


def _journal_refuses_the_row(m):
    def boom(self, *a, **k):
        raise JournalUnavailable("disk full (simulated)")
    m.setattr(Journal, "store_decision", boom)


def _no_secret(m):
    def boom(journal_dir):
        raise OSError("secret unreadable (simulated)")
    m.setattr(decision_mod, "load_secret", boom)


def _no_journal(m):
    real = gate.verdict_for
    m.setattr(gate, "verdict_for", lambda ti, profile=None, record_sighting=True: (real(ti, profile, record_sighting)[0], None))


# every branch where the gate issues no decision of its own: (the patch, the fallback switch, the mode)
NO_DECISION = {"fallback": (None, True, "default"), "mode": (None, False, "bypassPermissions"),
               "store": (_journal_refuses_the_row, False, "default"), "secret": (_no_secret, False, "default"),
               "journal": (_no_journal, False, "default")}


@pytest.mark.parametrize("branch", sorted(NO_DECISION))
def test_a_caller_decision_is_taken_out_wherever_the_gate_issues_none(env, monkeypatch, branch):
    """A decision in the call is always the gate's own (fresh-context check, 2026-12-25). The caller here
    replays a token that this door once issued for the very same call and that still carries a fresh mark:
    left in the call, it would get the PermissionRequest answer."""
    replayed = approved(reaction())
    assert mark(replayed) == {"ok": True, "code": "marked"}
    patch, fallback, mode = NO_DECISION[branch]
    env.write(decision_fallback=fallback)
    with monkeypatch.context() as m:              # scoped: the door's temp dirs of the fixture stay in place
        if patch:
            patch(m)
        out = pre(replayed, mode)
    env.write(decision_fallback=False)
    assert out["permissionDecision"] == "ask"
    assert "decision" not in out["updatedInput"]["provenance"]
    assert {k: v for k, v in out["updatedInput"].items() if k != "provenance"} == reaction()
    # the call as the gate rewrote it gets no answer; the replayed token, had it stayed, would have got one
    assert gate.permission_request_output(request_for(out["updatedInput"])) is None
    assert gate.permission_request_output(request_for(replayed)) == ALLOW


@pytest.mark.parametrize("branch", sorted(NO_DECISION))
def test_without_a_caller_decision_those_branches_rewrite_nothing(env, monkeypatch, branch):
    patch, fallback, mode = NO_DECISION[branch]
    env.write(decision_fallback=fallback)
    with monkeypatch.context() as m:
        if patch:
            patch(m)
        out = pre(reaction(), mode)
    assert out["permissionDecision"] == "ask" and "updatedInput" not in out      # the question is always asked
    assert rows(env) == []


# ------------------------------------------------------------------ the answer
@pytest.mark.parametrize("call", [reaction(), delete(), reaction(as_bot=True),
                                  {"method": "conversations.setTopic", "params": {"channel": CHANNEL, "topic": "on call: Ann"}}])
def test_mark_then_permission_request_allows_once_and_consumes_the_decision(env, call):
    ti = approved(call)
    assert gate.permission_request_output(request_for(ti)) is None    # before «Proceed»: no mark, no answer
    assert rows(env)[0]["consumed_at"] is None                        # and the silent look consumed nothing
    assert mark(ti) == {"ok": True, "code": "marked"}
    assert gate.permission_request_output(request_for(ti)) == ALLOW
    assert rows(env)[0]["consumed_at"] is not None                    # no server consumes it: this answer did
    assert gate.permission_request_output(request_for(ti)) is None    # one «Proceed», one answer
    assert mark(ti) == {"ok": False, "code": "decision_already_used"}
    assert env.transport.calls == []                                  # nothing here sends anything


@pytest.mark.parametrize("change", [
    lambda ti: {**ti, "params": {**ti["params"], "name": "thumbsup"}},              # another reaction
    lambda ti: {**ti, "params": {**ti["params"], "timestamp": "1765872001.000200"}},  # another message
    lambda ti: {**ti, "params": {**ti["params"], "channel": "C0OTHERCH1"}},         # another channel
    lambda ti: {**ti, "params": {**ti["params"], "extra": "1"}},                    # one more param
    lambda ti: {**ti, "as_bot": True},                                              # the other voice
    lambda ti: {**ti, "method": "reactions.remove"},                                # another method
])
def test_a_changed_call_after_the_mark_gets_no_answer(env, change):
    ti = approved(reaction())
    assert mark(ti)["ok"]
    assert gate.permission_request_output(request_for(change(ti))) is None
    # the refused look took neither the mark nor the decision: the call as approved is still answered
    assert gate.permission_request_output(request_for(ti)) == ALLOW


def test_the_rendering_flag_is_not_bound(env):
    """`_raw` changes what the tool prints, never what Slack receives (provenance.NON_BINDING_PARAMS)."""
    ti = approved(reaction())
    assert mark(ti)["ok"]
    raw = {**ti, "params": {**ti["params"], "_raw": True}}
    assert gate.permission_request_output(request_for(raw)) == ALLOW


def test_a_mark_for_one_call_answers_nothing_for_another(env):
    one, other = approved(reaction("eyes")), approved(delete())
    assert mark(one)["ok"]
    assert gate.permission_request_output(request_for(other)) is None
    # a decision moved into another call answers nothing either: it is bound to its own call
    moved = {**other, "provenance": one["provenance"]}
    assert gate.permission_request_output(request_for(moved)) is None
    assert gate.permission_request_output(request_for(one)) == ALLOW


def test_a_core_decision_and_a_transitional_decision_do_not_cross(env):
    send, react = env.approve(post()), approved(reaction())
    assert mark(send)["ok"] and mark(react)["ok"]
    assert gate.permission_request_output(request_for({**react, "provenance": send["provenance"]})) is None
    assert gate.permission_request_output(request_for({**send, "provenance": {**send["provenance"],
                                                                              "decision": react["provenance"]["decision"]}})) is None
    # each still answers for its own call; the core answer consumes nothing (the server does, at the send)
    assert gate.permission_request_output(request_for(react)) == ALLOW
    assert gate.permission_request_output(request_for(send)) == ALLOW
    by_adapter = {("transitional" in r["adapter"]): r["consumed_at"] for r in rows(env)}
    assert by_adapter[True] is not None and by_adapter[False] is None


def test_a_stale_mark_is_taken_and_gives_no_answer(env):
    ti = approved(reaction())
    assert mark(ti)["ok"]
    env.journal._conn.execute("UPDATE state SET updated_at=updated_at-? WHERE key LIKE 'card_approved:%'",
                              (gate.CARD_MARK_MAX_AGE_S + 1,))
    assert gate.permission_request_output(request_for(ti)) is None
    assert env.journal._conn.execute("SELECT COUNT(*) FROM state WHERE key LIKE 'card_approved:%'").fetchone()[0] == 0
    assert rows(env)[0]["consumed_at"] is None                        # a refused answer consumes nothing


def test_an_expired_decision_gets_no_mark_and_no_answer(env):
    ti = approved(reaction())
    env.journal._conn.execute("UPDATE decisions SET issued_at=issued_at-1801")
    assert mark(ti) == {"ok": False, "code": "decision_expired"}
    env.journal.mark_card_approved(ti["provenance"]["decision"]["t"])        # a mark set behind the gate's back
    assert gate.permission_request_output(request_for(ti)) is None


def test_a_fallback_profile_gets_no_answer_even_for_a_signed_token(env):
    ti = approved(reaction())
    assert mark(ti)["ok"]
    env.write(decision_fallback=True)
    assert gate.permission_request_output(request_for(ti)) is None
    assert mark(ti) == {"ok": False, "code": "fallback_profile"}


@pytest.mark.parametrize("mode", ["bypassPermissions", "dontAsk", "somethingNew"])
def test_no_answer_in_a_mode_where_the_gate_issues_no_decision(env, mode):
    """A decision issued in `default` gives no answer to a request that arrives in another mode."""
    ti = approved(reaction())
    assert mark(ti)["ok"]
    assert gate.permission_request_output(request_for(ti, mode)) is None
    assert gate.permission_request_output(request_for(ti, "plan")) == ALLOW      # the mark and the decision were not taken


def test_a_mark_written_straight_into_the_journal_is_answered(env):
    """The trust posture, pinned so that nobody reads more into the binding: the journal and the secret
    belong to the same OS user as the session. A process of that user can set the mark itself. The card
    waits for the person before the hook is ever asked; without a card the stock dialog asks."""
    ti = approved(reaction())
    env.journal.mark_card_approved(ti["provenance"]["decision"]["t"])
    assert gate.permission_request_output(request_for(ti)) == ALLOW


# ------------------------------------------------------------------ the voice flag
@pytest.mark.parametrize("value", ["false", "true", "no", "bot", "", 0, 1, None, [], {"x": 1}, 1.0])
@pytest.mark.parametrize("call", ["write", "send", "read", "local"])
def test_a_voice_flag_that_is_no_boolean_is_refused(env, value, call):
    """The hook reads `as_bot` by truth value, the server's schema parses `"false"` as False: one call, two
    voices. Refused before the verdict, for every method: nothing is asked, issued or noted."""
    ti = {"write": reaction(), "send": post(), "read": {"method": "conversations.history", "params": {"channel": CHANNEL}},
          "local": {"method": "_rights"}}[call]
    out = pre({**ti, "as_bot": value})
    assert out["permissionDecision"] == "deny" and "updatedInput" not in out
    reason = out["permissionDecisionReason"]
    assert reason.startswith("atlas-slack refused — invalid_arguments: as_bot must be a JSON boolean")
    assert rows(env) == []
    last = env.journal.calls()[-1]
    assert (last["method"], last["status"], last["caller"], last["error_code"], last["token_kind"]) == (
        ti["method"], "refused", "hook", "invalid_arguments", None)


@pytest.mark.parametrize("value", [True, False])
def test_a_boolean_voice_flag_and_an_absent_one_pass(env, value):
    assert pre(reaction(as_bot=value))["permissionDecision"] == "ask"
    absent = {k: v for k, v in reaction().items() if k != "as_bot"}
    assert pre(absent)["permissionDecision"] == "ask"
    assert pre({"method": "conversations.history", "params": {"channel": CHANNEL}, "as_bot": value})["permissionDecision"] == "allow"


def test_the_voice_refusal_shows_a_short_value_and_survives_a_broken_journal(env, monkeypatch):
    out = pre(reaction(as_bot="x" * 500))
    assert "'" + "x" * 40 + "'" in out["permissionDecisionReason"] and "x" * 41 not in out["permissionDecisionReason"]

    def boom(journal_dir):
        raise JournalUnavailable("disk gone (simulated)")
    monkeypatch.setattr(gate, "open_journal", boom)
    assert pre(reaction(as_bot="false"))["permissionDecision"] == "deny"      # the row is best effort; the refusal is not


def test_no_answer_for_a_call_whose_voice_flag_is_no_boolean(env):
    """A belt: the PreToolUse hook denies such a call, so no request for it should arrive."""
    ti = approved(reaction(as_bot=True))
    assert mark(ti)["ok"]
    assert gate.permission_request_output(request_for({**ti, "as_bot": "true"})) is None
    assert gate.permission_request_output(request_for({**ti, "as_bot": 1})) is None
    assert gate.permission_request_output(request_for(ti)) == ALLOW


# ------------------------------------------------------------- the hook script
def run_script(mode: str | None, payload) -> subprocess.CompletedProcess:
    argv = [sys.executable, str(HOOK)] + ([mode] if mode else [])
    return subprocess.run(argv, input=json.dumps(payload), capture_output=True, text=True, timeout=20)


def test_script_modes_end_to_end_for_a_transitional_write(env):
    """As Claude Code and the card run it: the ask, the mark by `--card-approved`, the answer by `--permission-request`."""
    asked = run_script(None, {"tool_name": TOOL, "tool_input": delete(), "session_id": "s-test", "permission_mode": "auto"})
    hso = json.loads(asked.stdout)["hookSpecificOutput"]
    assert hso["permissionDecision"] == "ask"
    ti = hso["updatedInput"]
    silent = run_script("--permission-request", request_for(ti, "auto"))
    assert silent.returncode == 0 and silent.stdout.strip() == ""
    marked = run_script("--card-approved", {"decision": ti["provenance"]["decision"]})
    assert marked.returncode == 0 and json.loads(marked.stdout) == {"ok": True, "code": "marked"}
    answered = run_script("--permission-request", request_for(ti, "auto"))
    assert answered.returncode == 0 and json.loads(answered.stdout) == ALLOW
    again = run_script("--permission-request", request_for(ti, "auto"))
    assert again.returncode == 0 and again.stdout.strip() == ""


def test_script_denies_a_string_voice_flag(env):
    out = run_script(None, {"tool_name": TOOL, "tool_input": {**reaction(), "as_bot": "false"}})
    hso = json.loads(out.stdout)["hookSpecificOutput"]
    assert hso["permissionDecision"] == "deny" and "invalid_arguments" in hso["permissionDecisionReason"]


# ------------------------------------------------------------- the server's side
def test_the_server_runs_a_transitional_write_with_the_decision_in_it(env, mock_webclient):
    """The decision travels in `provenance`; the server reads no provenance on the transitional path, so the
    call runs as before — also in a session whose server started before this change."""
    from atlas_slack import gateway
    ti = approved(reaction(as_bot=True))
    mock_webclient.api_call.return_value = {"ok": True}
    gateway.slack_api(**ti)
    mock_webclient.api_call.assert_called_once_with("reactions.add", params=ti["params"])
    assert rows(env)[0]["consumed_at"] is None                        # the server neither checks nor consumes it
