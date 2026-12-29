"""Gate face — the core's verdict for decision adapters (A6).

    python3 -m atlas_slack.gate            stdin: hook JSON or {method, params, as_bot, provenance}
                                           stdout: the verdict JSON (+ `decision_check` when a token is attached)
    python3 -m atlas_slack.gate --hook     stdout: Claude Code PreToolUse hookSpecificOutput
    python3 -m atlas_slack.gate --rights   stdout: the rights table (same as slack_api("_rights"))
    python3 -m atlas_slack.gate --reconcile  resolve `unknown` outcomes against Slack (same as slack_api("_reconcile"))

The Claude Code hook (`plugins/atlas-slack/hooks/mcp-slack-gate.py`) is a thin
wrapper around `run_cc_hook()`. Mapping: allow → allow; refuse → deny (reason
shown to Claude); needs-human → ask with the full provenance as the reason —
and a one-time decision token in `updatedInput`: bound to the op hash on the core
path, bound to {method, params, voice, profile} for a transitional write. A call
whose `as_bot` is not a JSON boolean → deny (`invalid_arguments`).

The same script has two more modes for the approval card under an organization's policy tier:
`--card-approved` (the card's mark after «Send» or «Proceed», `run_card_approved()`) and
`--permission-request` (the PermissionRequest hook, `run_cc_permission_request()`).
"""

from __future__ import annotations

import json
import sys
import time

from atlas_slack import decision as decision_mod
from atlas_slack.core import evaluate_with_journal, record_call
from atlas_slack.journal import JournalUnavailable, open_journal
from atlas_slack.policy import ALLOW, NEEDS_HUMAN, REFUSE, Verdict, load_policy, rights_table
from atlas_slack.profile import load_profile

TEXT_PREVIEW = 700


def _parts(tool_input: dict):
    method = tool_input.get("method", "") or ""
    params = tool_input.get("params")
    if not isinstance(params, dict):
        params = {}
    as_bot = bool(tool_input.get("as_bot", False))
    prov = tool_input.get("provenance")
    return method, params, as_bot, prov


def rights(profile=None) -> str:
    profile = profile or load_profile()
    try:
        j = open_journal(profile.journal_dir)
        ok, path = True, str(j.path)
    except JournalUnavailable as e:
        ok, path = False, f"unavailable: {e}"
    return rights_table(profile, load_policy(profile), journal_ok=ok, journal_path=path)


def verdict_for(tool_input: dict, profile=None, record_sighting: bool = True) -> tuple[Verdict, object]:
    profile = profile or load_profile()
    method, params, as_bot, prov = _parts(tool_input)
    return evaluate_with_journal(method, params, as_bot, prov, profile, face="mcp",
                                 record_sighting=record_sighting)


TEXT_INLINE = 120     # quoted inside the sentence when this short and single-line
TEXT_BLOCK = 400      # shown in full below the sentence up to this length
# Before every line of the message text below the sentence. The gate's own lines (`prior:`, `was:`, `checks:`,
# the policy warning, `ledger:`, `intention:`, the technical line) start at the first column, and the card module
# reads them from there. A line of the text never does, so it cannot read as one of them.
TEXT_INDENT = "  "


def _one(value) -> str:
    """`value` on one line: every run of whitespace, with every kind of line break, becomes one space.

    These values go through it before they stand on one of the gate's own lines: the keys and the values of the
    declared checks, the keys of the remaining params, the comm id and the op id, the names of the sender and of
    the target, the label of an upload (a file name or a title), a time that is no number, the version of the
    policy, the reason of a prior that was not read. So none of them can start a line of the prompt (seen
    2026-12-28: a check value with a line break put a `was:` line of its own below the gate's, and the card showed
    it as the prior text). `describe_send` also takes every line break out of each of its own lines at the end,
    whatever the line holds. The message text is not folded: its lines stand behind `TEXT_INDENT`, or inside the
    sentence where it is one short line."""
    return " ".join(str(value).split())


_T = {
    "en": {"bot_voice": "Bot voice, on your request.", "person_voice": "In your voice, marked 💙 {bot}.",
           "send": "Send?", "resend": "Resend.", "thread": " (in thread)", "broadcast": " + also to the channel",
           "below": "message below", "chars": "chars", "you": "You", "bot": "the bot", "scheduled": " · scheduled for {when}",
           "edit": " · edit of the message from {when}", "ephemeral": " · visible only to {user}", "me": " · /me",
           "was": "was: ", "was_unread": "was: ⚠ not read ({why})", "comment_below": "comment below",
           "no_policy": "⚠ no context policy — the built-in strict policy applies", "ledger_unread": "ledger: ⚠ not read",
           "declared_outside": "declared, not in the chat = {who}", "declared_missing": "in the chat, not declared = {who}",
           "declared_words": "declared entries that are no user id, not compared = {n}"},
    "ru": {"bot_voice": "Голос бота, по твоему запросу.", "person_voice": "Твоим голосом, с пометкой 💙 {bot}.",
           "send": "Отправить?", "resend": "Повторная отправка.", "thread": " (в тред)",
           "broadcast": " + в канал", "below": "сообщение ниже", "chars": "симв.", "you": "Ты", "bot": "бот", "scheduled": " · отложено на {when}",
           "edit": " · правка сообщения от {when}", "ephemeral": " · видно только {user}", "me": " · /me",
           "was": "было: ", "was_unread": "было: ⚠ не прочитано ({why})", "comment_below": "комментарий ниже",
           "no_policy": "⚠ политики контекста нет — действует встроенная строгая", "ledger_unread": "ledger: ⚠ не прочитан",
           "declared_outside": "объявлен, но не в чате = {who}", "declared_missing": "в чате, но не объявлен = {who}",
           "declared_words": "объявлено записей не по форме id, не сверены = {n}"},
}
# Params the prompt already shows in words — not repeated in the technical line.
_SHOWN_PARAMS = ("channel", "text", "blocks", "thread_ts", "_raw", "ts", "user", "post_at", "file", "content",
                 "initial_comment", "title", "filename", "attribution", "file_uploads")


def _when(post_at) -> str:
    """Local time of a `post_at` epoch for the prompt; the raw value when it is not a number."""
    import time as _t
    try:
        return _t.strftime("%d.%m %H:%M %Z", _t.localtime(float(post_at)))      # the hook host's zone, named
    except (TypeError, ValueError, OverflowError):
        from atlas_slack.names import safe
        return safe(post_at)


TECH_WAIVED = "checks waived"   # technical-line token: the send's required checks waived by required_checks_exempt
# The whole prior text of an edit, for the card module: one JSON line directly above the `was:` line. The `was:`
# line stays as it is (one line, cut at TEXT_BLOCK): an older card module and the stock dialog read it. The gate
# writes the JSON line for every chat.update (`{}` where the prior was not read), so the line above `was:` is
# always the gate's own, never a line of the message text. TECH_PRIOR on the technical line says that this gate
# writes it: the token sits right after the policy (and the waiver), a position that no caller's value reaches.
PRIOR_PREFIX = "prior: "
TECH_PRIOR = "prior json"
# A group DM whose members the gate read from Slack for this prompt: the people in the sentence are those members,
# not the call's own list. TECH_MEMBERS_DIFFER where the call declared people and, by user id, its list is not the
# members (an entry that is no user id cannot be compared, and counts as a difference). The
# token sits after the policy, the waiver and TECH_PRIOR, before every caller-supplied value of the line: the card
# reads it by position. Without it the card does not take the people of a group DM as read by the door.
TECH_MEMBERS = "members read"
TECH_MEMBERS_DIFFER = "members differ"


def _upload_label(params: dict) -> str:
    """The label of an upload for the sentence (`shaping.upload_label`), with the caller's part of it through
    `names.safe`: a file name or a title ends where the gate ends it, not at a mark of its own. The label is
    `<name> (<size>)` or `<name> (<n> chars)`, or the gate's own words (`<n> files`, `file`)."""
    from atlas_slack import shaping as _shaping
    from atlas_slack.names import NBSP, shown_name
    label = _shaping.upload_label(params)
    items = params.get("file_uploads")
    if (isinstance(items, list) and items) or not (isinstance(params.get("file"), str) or isinstance(params.get("content"), str)):
        return label
    name, sep, size = label.rpartition(" (")
    if not sep:
        return shown_name(label, None) or "?"
    shown = shown_name(name, None) or "?"
    # the card ends the label at a full stop with a space after it: a name that ends with a full stop gets a no-break
    # space before the gate's own `(size)`
    return f"{shown}{NBSP if shown.endswith('.') else ' '}({size}"


def _people(names: tuple, more: int) -> str:
    """Names on one line, and how many more there are."""
    return ", ".join([*names, *([f"+{more}"] if more else [])])


def target_notes(tgt, t: dict) -> str:
    """What the call's own list of people has that the members of a group DM do not, and the other way round:
    one note in square brackets for each kind, in the prompt's language. `''` where the two agree."""
    notes = []
    if tgt.strangers or tgt.more_strangers:
        notes.append(t["declared_outside"].format(who=_people(tgt.strangers, tgt.more_strangers)))
    if tgt.silent or tgt.more_silent:
        notes.append(t["declared_missing"].format(who=_people(tgt.silent, tgt.more_silent)))
    if tgt.words:
        notes.append(t["declared_words"].format(n=tgt.words))
    return "".join(f" [{n}]" for n in notes)


def prior_line(prior: dict | None) -> str:
    """`prior: {json}` on one line (JSON escapes every newline): the prior text as the door read it."""
    fact: dict = {}
    if prior and not prior.get("error"):
        fact["text"] = prior.get("text") if isinstance(prior.get("text"), str) else ""
        if prior.get("text_truncated"):
            fact["truncated"] = True          # the door read the first PRIOR_TEXT_MAX characters only
    from atlas_slack.facts import json_line
    return PRIOR_PREFIX + json_line(fact)


def describe_send(v: Verdict, params: dict, as_bot: bool, profile=None, names=None, op_short: str = "",
                  prior: dict | None = None, budget: bool = True) -> str:
    """The approval prompt: one human sentence, the text, one technical line (A4 "the adapter shows these fields").

    Recipient by name (names.py), language from the profile. The people of a group DM are its members as Slack
    returned them for this prompt; the call's own list (`provenance.target.users`) is only compared with them
    (`target_notes`). A target that the gate could not name whole carries `(unresolved)`: a channel, the person
    of a DM, the viewer of an ephemeral, a member of a group DM, a group DM whose members were not read or whose
    declared people differ. Inside the sentence, no name and no value of the caller before the message text holds
    a mark that the card module splits or trims the sentence at (`names.safe`: the sender, the bot, every name of
    the target, a time that is no number, the label of an upload). The live reads of the prompt stop after
    `names.BUDGET_S`; with `budget=False` the caller has started that budget itself. Every line of the message text below the
    sentence starts with `TEXT_INDENT`, and a value of the caller on one of the gate's own lines stands on
    one line (`_one`): the lines that start at the first column are the gate's own. Machine detail — row, mode,
    profile, origin, empty checks — lives in the journal, not in the prompt. `chat.update`
    adds a `was:` line (the message before the edit, one line, ≤ 400 chars) and, directly above it, a
    `prior:` JSON line with the whole prior text for the card module (`prior_line`); `files.uploadV2`
    says `📎 <name> (<size>)` and treats `initial_comment` as the text.
    """
    from atlas_slack.names import BUDGET_S, UNRESOLVED, Names, shown_token
    profile = profile or load_profile()
    t = _T.get(getattr(profile, "language", "en"), _T["en"])
    p = v.provenance or {}
    names = names or Names(profile)
    if budget:
        names.budget(BUDGET_S)
    # a name goes through `safe` (`names.shown`); the gate's own words for a sender with no name stand as they are
    bot = names.shown(profile.bot_user_id, True) or t["bot"]
    sender = bot if as_bot else names.shown(profile.person_user_id) or t["you"]
    # An ephemeral is read by its one viewer, whom the policy adds to the declared list: the other members of
    # the chat do not see it, so the list is not compared with them.
    declared = None if v.method == "chat.postEphemeral" else (p.get("target") or {}).get("users")
    tgt = names.target(v.channel, as_bot, declared)
    target = tgt.label              # every name in it went through `safe` (names.py)
    if tgt.differs:
        target += target_notes(tgt, t) + f" {UNRESOLVED}"
    if params.get("thread_ts"):
        target += t["thread"]
    if str(params.get("reply_broadcast", "")).lower() in ("true", "1"):
        target += t["broadcast"]
    if params.get("post_at") is not None:
        target += t["scheduled"].format(when=_when(params.get("post_at")))
    if v.method == "chat.update":
        target += t["edit"].format(when=_when(params.get("ts")))
    elif v.method == "chat.postEphemeral":
        viewer = names.shown(params.get("user"), as_bot)
        target += t["ephemeral"].format(user=viewer or f"{shown_token(params.get('user'))} {UNRESOLVED}")
    elif v.method == "chat.meMessage":
        target += t["me"]
    upload = v.method == "files.uploadV2"
    text_key = "initial_comment" if upload else "text"
    text = params.get(text_key) if isinstance(params.get(text_key), str) else ""
    # inside the sentence only where it is one line by every kind of line break
    inline = text and len(text) <= TEXT_INLINE and text.splitlines() == [text]
    if upload:
        what = f"📎 {_upload_label(params)}"
        if text:
            what += f" + “{text}”" if inline else f" + {t['comment_below']} ({len(text)} {t['chars']})"
    else:
        what = f"“{text}”" if inline else f"{t['below']} ({len(text)} {t['chars']})" if text else "blocks"
    voice = t["bot_voice"] if as_bot else t["person_voice"].format(bot=bot)
    parts = [f"{sender} → {target}: {what}.", voice]
    if p.get("resend"):
        parts.append(t["resend"])
    parts.append(t["send"])
    lines = [" ".join(parts)]
    as_is: set[int] = set()        # entries that keep their own text: the block of the message text, the `prior:` JSON
    if text and not inline:
        shown = text if len(text) <= TEXT_BLOCK else text[:TEXT_BLOCK] + f"… ({len(text)} {t['chars']})"
        # split at every kind of line break: a carriage return or a line separator starts no line without the indent
        lines.append("\n".join(TEXT_INDENT + part for part in shown.splitlines()))
        as_is.add(len(lines) - 1)
    if v.method == "chat.update":
        from atlas_slack.prior import one_line
        lines.append(prior_line(prior))          # always: the line above `was:` is the gate's own
        as_is.add(len(lines) - 1)
        if prior and not prior.get("error"):
            lines.append(t["was"] + one_line(prior.get("text") or "", TEXT_BLOCK))
        else:
            lines.append(t["was_unread"].format(why=_one((prior or {}).get("error") or "no read")))
    checks = p.get("checks") or {}
    if checks:
        lines.append("checks: " + ", ".join(f"{_one(k)}={_one(checks[k])}" for k in sorted(checks, key=str)))
    if v.policy_state == "builtin":
        lines.append(t["no_policy"])
    # The ledger behind the comm_id: the audit pass as a fact the door read, not a claim (0.5.2).
    from atlas_slack import ledger
    try:
        # with caller blocks the recipient reads the blocks, not `text`: not compared; an upload compares its
        # initial_comment — the same function core (ledger_at_send) and the policy's `cicero` check use
        lines.extend(ledger.prompt_lines(profile, p.get("comm_id"), ledger.compared_text(v.method, params)))
    except Exception:            # the ledger line is a courtesy; the prompt must always be issued
        lines.append(t["ledger_unread"])
    names.save()
    tech = [f"class {v.cls}", f"policy {_one(v.policy_version)}"]
    from atlas_slack.policy import WAIVER_PREFIX
    if any(w.startswith(WAIVER_PREFIX) for w in v.warnings):
        # 0.8.2: the policy, not a check, let it pass (required_checks_exempt). On the technical line — the last
        # line, always the gate's own — so a message text cannot forge it; the card reads it from there.
        tech.append(TECH_WAIVED)
    if v.method == "chat.update":
        tech.append(TECH_PRIOR)       # before every caller-supplied value of the line: the card reads it by position
    if tgt.members:
        tech.append(TECH_MEMBERS_DIFFER if tgt.differs else TECH_MEMBERS)   # by position too, after TECH_PRIOR
    if p.get("comm_id"):
        tech.append(f"comm {_one(p['comm_id'])}")
    if op_short:
        tech.append(f"op {_one(op_short)}")
    if isinstance(params.get("blocks"), list):
        tech.append(f"blocks {len(params['blocks'])}")
    if p.get("file_sha256"):
        tech.append("sha256 " + ",".join(h[:8] for h in p["file_sha256"]))
    extra = sorted(k for k in params if k not in _SHOWN_PARAMS)
    if extra:
        tech.append("params " + ",".join(_one(k) for k in extra))
    lines.append(" · ".join(tech))
    # Each line of the gate's own goes out as one line, whatever it holds: a value with a line break that reached a
    # line unfolded (an op id, a ledger field) cannot start a line of its own. Two entries keep their text: the
    # block of the message text, whose lines stand behind TEXT_INDENT, and the `prior:` line, which is JSON and
    # holds no line feed.
    return "\n".join(line if i in as_is else " ".join(line.splitlines()) for i, line in enumerate(lines))


def _journal_refusal(profile, journal, method: str, as_bot: bool, code: str) -> None:
    """Call-journal row for a hook-side deny (caller=hook, never content). Best effort."""
    if journal is None:
        return
    try:
        record_call(profile, method, "refused", as_bot=as_bot, caller="hook", error_code=code,
                    journal=journal)
    except Exception:
        pass


def _emit(decision: str, reason: str = "", updated_input: dict | None = None) -> dict:
    out = {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": decision}}
    if reason:
        out["hookSpecificOutput"]["permissionDecisionReason"] = reason
    if updated_input is not None:
        out["hookSpecificOutput"]["updatedInput"] = updated_input
    return out


def _prior_reader(profile, names=None):
    """The hook's read of a message before an edit — through Names' live-read switch, its 3 s timeout and the
    budget of the prompt where `names` is the prompt's own
    (`resolve_names: false` / ATLAS_SLACK_RESOLVE_NAMES=0 → no read; the server still reads before the send)."""
    from atlas_slack.names import Names
    names = names or Names(profile)
    if not names.live:
        return None
    return lambda m, pr, b: names._read(m, pr, b) or {"ok": False, "error": "read failed"}


def _voice_problem(tool_input: dict) -> str | None:
    """Why the call's voice flag is refused, or None. The hook and the card read `as_bot` by truth value
    (`bool("no")` is True: the bot's voice); the server's schema parses the strings `"no"` and `"false"`
    as False (the person's voice). A flag that the two read differently shows one voice and writes in the
    other, so only a JSON boolean passes (one rule: `0` and `1`, which both sides read alike, are refused
    too); an absent flag is the person's voice on both sides. Which values
    arrive depends on the client: Claude Code 2.1.341 turns the string `"false"` into a boolean before the
    hook and hands `"no"` and `0` on as they are (lab, 2026-12-26)."""
    if "as_bot" not in tool_input or isinstance(tool_input["as_bot"], bool):
        return None
    got = tool_input["as_bot"]
    return (f"as_bot must be a JSON boolean (true or false), got {type(got).__name__} {str(got)[:40]!r} — "
            "the hook and the server may read such a value as different voices; call again with as_bot: true "
            "(the bot's voice) or as_bot: false (your voice)")


def _transitional_hash(method: str, params: dict, as_bot: bool, profile) -> str:
    """What a transitional decision is bound to: the method, every param but the rendering flag `_raw`,
    the voice and the door profile's name. The same function as for a core send, with no provenance."""
    from atlas_slack.provenance import op_hash
    return op_hash(method, params, as_bot, None, profile.name)


def _transitional_input(data: dict, tool_input: dict, method: str, params: dict, as_bot: bool,
                        profile, journal) -> dict | None:
    """The `updatedInput` of a transitional ask: the call with a one-time decision of this hook in
    `provenance.decision`, or None where the call goes on as the caller wrote it.

    The decision is for the card's mark and the PermissionRequest answer under an organization's policy
    tier (`permission_request_output`). No server checks it: the ask and the card are the gate, as before.

    A decision in the call this ask rewrites is always this hook's own. No decision is issued for a `decision_fallback`
    profile, for a permission mode outside the profile's `decision_permission_modes`, without a journal,
    or when the decision row cannot be written. On each of those branches a `decision` that the caller put
    into `provenance` is taken out of the call: the PermissionRequest hook must never see it."""
    caller_prov = tool_input.get("provenance")
    caller_prov = caller_prov if isinstance(caller_prov, dict) else {}
    wire = {k: val for k, val in caller_prov.items() if k != "decision"}
    stripped = {**tool_input, "provenance": wire} if "decision" in caller_prov else None
    mode = data.get("permission_mode")
    if profile.decision_fallback or journal is None:
        return stripped
    if mode is not None and mode not in profile.decision_permission_modes:
        return stripped
    from atlas_slack import __version__ as _ver
    try:
        bound = _transitional_hash(method, params, as_bot, profile)
        token = decision_mod.issue_token(decision_mod.load_secret(profile.journal_dir), bound)
        sid = str(data.get("session_id") or "")[:36]
        journal.store_decision(token, bound, decision_mod.ADAPTER_CC_HOOK + f" v={_ver} transitional"
                               + (f" session={sid}" if sid else ""))
    except Exception:                # the decision serves the second question only; the first is always asked
        return stripped
    wire["decision"] = {"t": token, "p": profile.name, "v": _ver}
    return {**tool_input, "provenance": wire}


def hook_output(data: dict, profile=None, prior_reader=None) -> dict:
    """Claude Code PreToolUse decision for one hook payload. `prior_reader` overrides the live read (tests)."""
    tool_name = data.get("tool_name", "") or ""
    tool_input = data.get("tool_input") or {}
    if not isinstance(tool_input, dict):
        tool_input = {}
    short = tool_name.split("__")[-1]

    if short == "slack_download":
        # Slack-read-only (files.info + authenticated GET); local effect = the file in out_dir.
        return _emit("allow")
    if short != "slack_api":
        return _emit("ask", f"Slack write: {short}")

    profile = profile or load_profile()
    bad_voice = _voice_problem(tool_input)
    if bad_voice:
        # before the verdict: nothing is evaluated, noted or asked for a call whose voice is unreadable
        try:
            open_journal(profile.journal_dir).record_call(
                str(tool_input.get("method") or "")[:80], "refused", caller="hook", error_code="invalid_arguments")
        except Exception:            # the call-journal row is best effort; the refusal is not
            pass
        return _emit("deny", f"atlas-slack refused — invalid_arguments: {bad_voice}")
    v, journal = verdict_for(tool_input, profile)
    method, params, as_bot, prov_in = _parts(tool_input)

    if v.decision == ALLOW:
        if method == "_reconcile" and isinstance(params.get("resolve"), str):
            # the person's word on an unknown row — a decision, not a read: ask, naming what will be recorded.
            # Same guard as a core send: only where Claude Code's `ask` reaches a human (no token binds it —
            # the write is to the journal only, and the comm it unblocks still needs its own approval to send).
            mode = data.get("permission_mode")
            if mode is not None and mode not in profile.decision_permission_modes:
                _journal_refusal(profile, journal, method, as_bot, "permission_mode_unsafe")
                return _emit("deny", f"atlas-slack refused — permission_mode_unsafe: permission mode {mode!r} cannot "
                                     "guarantee that a human sees this question; switch to default (or auto) mode")
            ids = params.get("op_ids") if isinstance(params.get("op_ids"), list) else []
            if not ids or not all(isinstance(i, str) for i in ids) or params["resolve"] not in ("ok", "absent") or journal is None:
                return _emit("deny", "atlas-slack refused — invalid_arguments: _reconcile by hand needs op_ids (a non-empty "
                                     "list of op id strings) and resolve: \"ok\" | \"absent\"" + ("" if journal else " (journal unavailable)"))
            # a one-time decision bound to {these ops, this resolution, this profile}, like a send: the server
            # consumes it, so a call that never met the hook is refused `no_decision` (verifier, 2026-10-31)
            from atlas_slack import __version__ as _ver
            from atlas_slack import reconcile as _rec
            rhash = _rec.manual_hash(ids, params["resolve"], profile.name)
            try:
                secret = decision_mod.load_secret(profile.journal_dir)
                token = decision_mod.issue_token(secret, rhash)
                journal.store_decision(token, rhash, decision_mod.ADAPTER_CC_HOOK + f" v={_ver} manual-resolve"
                                       + (f" session={str(data.get('session_id') or '')[:36]}" if data.get("session_id") else ""))
            except (OSError, JournalUnavailable) as e:
                return _emit("deny", f"atlas-slack refused — journal_unavailable: cannot record the decision ({e})")
            rows = "\n".join(_rec.describe_rows(journal, ids))
            verdict_txt = "OK — it is in Slack" if params["resolve"] == "ok" else "ABSENT — it is not in Slack"
            updated = {**tool_input, "params": {**params, "decision": {"t": token, "p": profile.name, "v": _ver}}}
            reason = (f"atlas-slack: mark as {verdict_txt} by your word (you looked). Nothing is sent; the journal "
                      f"records your resolution and unblocks the comm.\n{rows}")
            return _emit("ask", reason) if profile.decision_fallback else _emit("ask", reason, updated)
        return _emit("allow", f"atlas-slack: {v.message}")
    if v.decision == REFUSE:
        # A refusal here never reaches the server, so the hook is the only place that can
        # journal it (3 days of 0.5.0: eight provenance_invalid refusals, none in the journal).
        _journal_refusal(profile, journal, method, as_bot, v.reason)
        tag = " (transitional)" if v.transitional else ""
        fields = v.fields                       # `needed: … · provided: …` on check_missing (v1.12), as on the server
        return _emit("deny", f"atlas-slack refused{tag} — {v.reason}: " + (f"{fields} — " if fields else "") + v.message)
    if v.route != "core":
        # The transitional reason is the policy's one sentence, then the gate's own trailer for the compact
        # card (hooks/approval.tsx): a non-default profile language on a `lang:` line, and always last a
        # `facts:` line — names for the ids in the call, the state a structure write replaces, the message
        # a reaction or a delete points at (facts.py). The sentence is folded into one line first, so
        # nothing a caller put into a param can sit below it and pose as the trailer.
        from atlas_slack import facts as facts_mod
        lang = getattr(profile, "language", "en")
        try:
            facts = facts_mod.card_facts(method, params, as_bot, profile)
        except Exception:            # the facts are a courtesy; the question must always be asked
            facts = {}
        sentence = " ".join(v.message.split())
        reason = sentence + (f"\nlang: {lang}" if lang != "en" else "") + "\n" + facts_mod.line(facts)
        # A one-time decision rides in the call, as for a core send: the card marks it after «Proceed», and
        # under an organization's policy tier the PermissionRequest hook answers the second question for it.
        updated = (_transitional_input(data, tool_input, method, params, as_bot, profile, journal)
                   if v.route == "transitional" else None)
        return _emit("ask", reason, updated)

    # needs-human on the core path → one-time decision bound to the op hash — but only
    # where Claude Code's `ask` reaches a human (permission_mode in the hook input).
    mode = data.get("permission_mode")
    if mode is not None and mode not in profile.decision_permission_modes:
        _journal_refusal(profile, journal, method, as_bot, "permission_mode_unsafe")
        return _emit("deny", f"atlas-slack refused — permission_mode_unsafe: permission mode {mode!r} cannot "
                             "guarantee that a human sees this prompt; switch to default (or auto) mode, or list "
                             "the mode in the profile's decision_permission_modes")
    prior = None
    # One lookup for the whole prompt: the read of the message before an edit and the names of the sentence share
    # the budget of the live reads.
    from atlas_slack.names import BUDGET_S, Names
    names = Names(profile)
    names.budget(BUDGET_S)
    if method == "chat.update":
        # The message before the edit — for the prompt («было → станет») and the author check, before any
        # token is issued (a denied edit leaves no decision row). Unreadable → the prompt says so; the
        # server reads again before the send and Slack enforces the author in the last resort.
        from atlas_slack import prior as prior_mod
        reader = prior_reader or _prior_reader(profile, names)
        prior = (prior_mod.fetch_prior(reader, params.get("channel"), params.get("ts"), as_bot) if reader
                 else {"error": "live reads off"})
        why = prior_mod.author_problem(prior, as_bot, profile)
        if why:
            _journal_refusal(profile, journal, method, as_bot, "author_mismatch")
            return _emit("deny", f"atlas-slack refused — author_mismatch: {why}")
    sid = str(data.get("session_id") or "")[:36]
    try:
        secret = decision_mod.load_secret(profile.journal_dir)
        token = decision_mod.issue_token(secret, v.op_hash)
        from atlas_slack import __version__ as _ver
        # the row carries the hook's version too: the fallback path has no wire token to carry it
        journal.store_decision(token, v.op_hash,
                               decision_mod.ADAPTER_CC_HOOK + f" v={_ver}" + (f" session={sid}" if sid else ""))
    except (OSError, JournalUnavailable, AttributeError) as e:
        _journal_refusal(profile, journal, method, as_bot, "journal_unavailable")
        return _emit("deny", f"atlas-slack refused — journal_unavailable: cannot record the decision ({e})")
    caller_prov = prov_in if isinstance(prov_in, dict) else {}
    op_short = (caller_prov.get("op_id") or decision_mod.derive_op_id(v.op_hash, token))[:8]
    reason = describe_send(v, params, as_bot, profile, names, op_short=op_short, prior=prior, budget=False)
    if profile.decision_fallback:
        return _emit("ask", reason)
    # Compact wire form: only what the caller supplied + the decision. Defaults (origin,
    # voice, class for a provenance-less send) and op_id are derived again by the server.
    wire = {k: val for k, val in caller_prov.items() if k != "decision"}
    from atlas_slack import __version__
    wire["decision"] = {"t": token, "p": profile.name, "v": __version__}   # the hook's code version
    updated = {**tool_input, "method": method, "params": params, "as_bot": as_bot, "provenance": wire}
    return _emit("ask", reason, updated)


def _printable(out: dict) -> str:
    """The hook's answer as JSON text that stdout takes. A lone half of a surrogate pair cannot be written as
    UTF-8, and a message that the door read can hold one (the prompt of an edit and the facts of a delete carry
    up to `prior.PRIOR_TEXT_MAX` characters of it). Then every non-ASCII character goes out as an escape."""
    text = json.dumps(out, ensure_ascii=False)
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:
        text = json.dumps(out)
    return text


def run_cc_hook() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception as e:
        print(json.dumps(_emit("ask", f"slack-gate parse error: {e}")))
        return
    try:
        out = hook_output(data if isinstance(data, dict) else {})
    except Exception as e:  # never crash the hook: a crash would let the call through the normal flow
        out = _emit("ask", f"atlas-slack gate error ({type(e).__name__}: {e}) — confirm manually")
    print(_printable(out))


# ------------------------------------------------------------------- the card under a policy tier
# Where an organization's policy tier is seated (managed settings, a Team or Enterprise sign-in), Claude
# Code's built-in `sec-default` holds a PreToolUse hook's `ask` over the `allow` that a person's hooks
# module answers at `tool.check`. The card (hooks/approval.tsx) is such a module: after «Send» on the card
# the engine raised the stock dialog for the same call — two questions for one send (seen 2026-12-07).
# The engine consults PermissionRequest hooks for that second question. So the card leaves a mark for
# the decision it approved, and the PermissionRequest hook answers `allow` for a call that carries it.
# The mark changes nothing where no policy tier is seated: there the card's `allow` stands and nothing asks.
# Its cost there is one short python process per write that carries a decision, before the card's `allow`.
#
# A transitional write (a reaction, a delete, a pin, structure) takes the same road: the PreToolUse hook
# issues a decision bound to {method, params, voice, profile} (`_transitional_input`), the card marks it
# after «Proceed», and the hook here answers for it. No server checks a transitional decision, so this
# answer consumes it: one «Proceed», one answer. Where no policy tier is seated nobody reads the decision
# or the mark; the journal drops each at its next write after a day.
#
# The `decision_fallback` profile gets neither a mark nor an answer. There the PreToolUse hook writes no
# token into the call, so a `provenance.decision` that reaches these functions came from the caller, not
# from the hook. Under a policy tier such a profile still asks twice.

# Between «Send» on the card and the engine's permission request lie milliseconds. The window only
# bounds how long a mark that nothing took stays usable.
CARD_MARK_MAX_AGE_S = 120


def _decision_of(tool_input: dict):
    prov = tool_input.get("provenance") if isinstance(tool_input, dict) else None
    return prov.get("decision") if isinstance(prov, dict) else None


def card_approved(data: dict, profile=None) -> dict:
    """The card's word that the person answered «Send» (a core send) or «Proceed» (a transitional write)
    for one decision: `{"decision": {"t": …}}`.

    Marks the decision row in the journal. Refuses a token this door did not issue, a used one and an
    expired one: a mark is only ever set beside a live decision."""
    token = decision_mod.token_of(data.get("decision") if isinstance(data, dict) else None)
    if not token:
        return {"ok": False, "code": "no_decision"}
    profile = profile or load_profile()
    if profile.decision_fallback:
        return {"ok": False, "code": "fallback_profile"}
    try:
        journal = open_journal(profile.journal_dir)
        row = journal.get_decision(token)
        if row is None:
            return {"ok": False, "code": "decision_unknown"}
        if row["consumed_at"] is not None:
            return {"ok": False, "code": "decision_already_used"}
        if time.time() - row["issued_at"] > decision_mod.DECISION_MAX_AGE_S:
            return {"ok": False, "code": "decision_expired"}
        journal.mark_card_approved(token)
    except JournalUnavailable as e:
        return {"ok": False, "code": "journal_unavailable", "detail": str(e)}
    return {"ok": True, "code": "marked"}


def permission_request_output(data: dict, profile=None) -> dict | None:
    """Claude Code PermissionRequest answer for one hook payload.

    `allow` only for a write whose decision the card already approved: the token covers the call as it
    stands now, its row is unused and inside its window, and the card's mark is there and fresh. A core
    send is covered by its op hash (same text, target, voice, class). A transitional write is covered by
    the hash of its method, params, voice and profile, computed again from the call. The mark is taken:
    one «Send», one answer. A transitional decision is consumed here as well, because no server does it.
    In every other case None — the hook prints nothing and the stock dialog asks the person."""
    tool_name = data.get("tool_name", "") or ""
    tool_input = data.get("tool_input") or {}
    if tool_name.split("__")[-1] != "slack_api" or not isinstance(tool_input, dict):
        return None
    decision = _decision_of(tool_input)
    token = decision_mod.token_of(decision)
    if not token:
        return None
    profile = profile or load_profile()
    if profile.decision_fallback:
        return None
    if _voice_problem(tool_input):
        return None                 # the PreToolUse hook denies such a call; a belt for a call that skipped it
    v, journal = verdict_for(tool_input, profile, record_sighting=False)
    if v.decision != NEEDS_HUMAN or journal is None:
        return None
    if v.route == "core":
        bound = v.op_hash
    elif v.route == "transitional":
        # the modes where the PreToolUse hook issues a transitional decision, read again from this payload
        mode = data.get("permission_mode")
        if mode is not None and mode not in profile.decision_permission_modes:
            return None
        method, params, as_bot, _ = _parts(tool_input)
        bound = _transitional_hash(method, params, as_bot, profile)
    else:
        return None
    dc = decision_mod.check(decision, bound, journal, profile.journal_dir, False)
    if not dc.ok:
        return None
    if not journal.take_card_approved(token, CARD_MARK_MAX_AGE_S):
        return None
    if v.route == "transitional" and not journal.consume_decision(token):
        return None                 # of two answers for one decision, one consumes it
    return {"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}}


def run_cc_permission_request() -> None:
    """PermissionRequest hook entry. Any failure prints nothing: the stock dialog then asks, as before."""
    try:
        data = json.load(sys.stdin)
        out = permission_request_output(data if isinstance(data, dict) else {})
    except Exception:
        return
    if out is not None:
        print(json.dumps(out, ensure_ascii=False))


def run_card_approved() -> int:
    """`--card-approved` entry, run by the card after «Send». Prints `{ok, code}`; exit 0 when marked."""
    try:
        out = card_approved(json.load(sys.stdin))
    except Exception as e:
        out = {"ok": False, "code": "error", "detail": f"{type(e).__name__}: {e}"}
    print(json.dumps(out, ensure_ascii=False))
    return 0 if out.get("ok") else 1


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if "--rights" in argv:
        print(rights())
        return 0
    if "--reconcile" in argv:
        # Resolve `unknown` outcomes against Slack (reads only; writes the journal). Same as slack_api("_reconcile").
        from atlas_slack.door import Door
        res = Door().call("_reconcile")
        print(res.data["report"] if res.ok else f"Error: {res.verdict.reason} — {res.verdict.message}")
        return 0 if res.ok else 2
    if "--hook" in argv:
        run_cc_hook()
        return 0
    raw = sys.stdin.read()
    try:
        data = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError as e:
        print(json.dumps({"decision": REFUSE, "reason": "parse_error", "message": str(e)}))
        return 2
    tool_input = data.get("tool_input", data) if isinstance(data, dict) else {}
    profile = load_profile()
    v, journal = verdict_for(tool_input, profile, record_sighting=False)   # dry run: no state written
    out = v.to_dict()
    prov = tool_input.get("provenance") if isinstance(tool_input, dict) else None
    if v.decision == NEEDS_HUMAN and v.route == "core":
        dc = decision_mod.check((prov or {}).get("decision") if isinstance(prov, dict) else None, v.op_hash,
                                journal, profile.journal_dir, profile.decision_fallback)
        out["decision_check"] = {"ok": dc.ok, "code": dc.code, "detail": dc.detail}
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
