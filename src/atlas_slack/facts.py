"""Facts for the compact card of a transitional write — names for ids, what is there now.

The compact card (`plugins/atlas-slack/hooks/approval.tsx`) showed a transitional write by its ids:
«open a DM for U…, U…, U…», a reaction on «C… · message 1765872000.1234», `conversations.setTopic`
with no topic on it. The person approved without knowing with whom, on what, or what changes (seen
2026-12-16). The gate now reads what a person cannot read off an id and hands it to the card on the
last line of the ask reason:

    facts: {"names": {"U…": "Ann", "C…": "#team"}, "unresolved": ["U…"],
            "was": {"topic": "…"}, "msg": {"by": "Ann", "text": "…"}}

- `names` / `unresolved` — the user and channel ids in the id-bearing params (`ID_KEYS`), each label
  on one line of at most `NAME_MAX` characters, through
  `names.py`: profile override → 24 h cache → one live read. At most `MAX_USERS` people and
  `MAX_CHANNELS` channels are looked up; an id in neither list was not looked up, and the card
  shows it as it is. Of more than 12 people of a call the card names the first 12, and the card
  module prints every name into the transcript above the card.
- `was` — the channel's topic, purpose or name before `conversations.setTopic` / `setPurpose` /
  `rename` replaces it (one `conversations.info`, never cached: it is the state now). `was_error`
  when that read did not happen.
- `msg` — the message a reaction, a pin or a delete points at: its author and one line of its text
  (one `conversations.replies`, `limit: 1`). `msg_error` when that read did not happen. Where that
  line is a cut, `len` is the length of the whole text (UTF-16 units, the unit of the card's own
  counts). For a delete (`FULL_TEXT`) `full` is the text as the door read it, line breaks kept: the
  card module quotes it by its own count, and prints it into the transcript above the card where
  its quote is a cut. `truncated` says that the door read only the first `prior.PRIOR_TEXT_MAX`
  characters; `len` is then Slack's whole text in characters.

Reads only, best effort, bounded by `BUDGET_S` for one card: past it the live reads stop and the
cache still answers. Nothing here decides. The verdict is the policy's; a failed read costs a name
on the card, never the question. The line is the gate's own: `line()` writes one JSON line, and the
gate puts it last, after a message it has folded into one line, so no param can pose as it.
"""

from __future__ import annotations

import json
import re
import time

BUDGET_S = 8.0        # live reads for one card: the lookup starts no call after it; one that started inside it may still take
                      # its own 3 s, and once more where the Slack client retries a failed connection
MAX_USERS = 100       # people looked up for one card; of more than 12 the card names 12 and every name is printed above it
MAX_CHANNELS = 4      # channel ids looked up for one card
PREVIEW_MAX = 200     # one line of the message behind a reaction, a pin or a delete
STATE_MAX = 400       # a topic or a purpose as it stands (Slack caps both at 250)
NAME_MAX = 120        # one display label, on one line
PREFIX = "facts: "

# Params that carry ids. Free-text params (text, topic, purpose, name, title) are never scanned:
# an upper-case word there would read as an id.
ID_KEYS = ("channel", "channel_id", "channels", "users", "user", "user_id", "user_ids")
_USER_RE = re.compile(r"[UW][A-Z0-9]{2,}")
_CHANNEL_RE = re.compile(r"[CDG][A-Z0-9]{2,}")

# method → the param with the new value; the same key names the field of the channel's state
STATE_FIELDS = {"conversations.setTopic": "topic", "conversations.setPurpose": "purpose",
                "conversations.rename": "name"}
# method → the param with the ts of the message it points at
MESSAGE_TS = {"reactions.add": "timestamp", "reactions.remove": "timestamp", "pins.add": "timestamp",
              "pins.remove": "timestamp", "chat.delete": "ts"}
# Methods whose card gets the text of the message for a print above the card: all of it that the door read
# (`prior.PRIOR_TEXT_MAX` characters at most). A delete removes the text, so the person can read it first.
# A reaction and a pin leave the message as it is: the preview only says which one.
FULL_TEXT = ("chat.delete",)


def param_ids(params: dict) -> list[tuple[str, str]]:
    """`(kind, id)` for every user and channel id in the id-bearing params: in order, no repeats."""
    out: list[tuple[str, str]] = []
    seen: set[str] = set()
    for key in ID_KEYS:
        value = params.get(key)
        if isinstance(value, str):
            tokens = value.split(",")
        elif isinstance(value, list):
            tokens = [t for t in value if isinstance(t, str)]
        else:
            continue
        for token in tokens:
            token = token.strip()
            if token in seen:
                continue
            kind = "user" if _USER_RE.fullmatch(token) else "channel" if _CHANNEL_RE.fullmatch(token) else None
            if kind:
                seen.add(token)
                out.append((kind, token))
    return out


def _cut(text: str, cap: int) -> str:
    """One line, at most `cap` characters."""
    s = " ".join((text or "").split())
    return s if len(s) <= cap else s[:cap].rstrip() + "…"


def _person(names, uid, as_bot: bool) -> str | None:
    """The name of a person for the card: the name as the lookup writes it (`names.safe`: without marks that hide
    text), with ordinary spaces; the caller cuts it at `NAME_MAX`. None where the door has no name, or where the
    part of the name that a label shows holds no character that shows (`names.shown_name`): the card would name
    nobody in that place. The name that is checked and the name that is handed over are one text."""
    from atlas_slack.names import NBSP, shown_name
    raw = names.user(uid, prefer_bot=as_bot)
    if not raw or not shown_name(raw):
        return None
    return shown_name(raw, None).replace(NBSP, " ")


def _units(text: str) -> int:
    """The length of `text` in UTF-16 units: what the card module's `.length` gives for the same text."""
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def card_facts(method: str, params: dict | None, as_bot: bool, profile, names=None, clock=time.monotonic) -> dict:
    """The facts of one transitional write for its card. `names` and `clock` are injected by tests."""
    from atlas_slack.names import Names
    params = params if isinstance(params, dict) else {}
    names = names or Names(profile)
    names.clock = clock
    names.budget(BUDGET_S)        # the lookup checks it before every request, the one under the other token too
    deadline = clock() + BUDGET_S

    def in_budget() -> bool:
        if clock() > deadline:
            names.live = False          # the profile's names and the cache still answer
        return names.live

    facts: dict = {}
    channel = params.get("channel") if isinstance(params.get("channel"), str) else params.get("channel_id")
    channel = channel if isinstance(channel, str) and _CHANNEL_RE.fullmatch(channel) else None

    resolved: dict[str, str] = {}
    unresolved: list[str] = []

    # The state a structure write replaces. First: the same read also names the channel. A rename is the
    # one write that changes that name: its read stays out of the cache, the label comes from the state,
    # and whatever the cache held is dropped below, so the next card reads the name again.
    field = STATE_FIELDS.get(method)
    rename = method == "conversations.rename"
    if field and channel:
        state = names.channel_state(channel, as_bot, remember=not rename) if in_budget() else None
        if state is None:
            facts["was_error"] = "not read"
        else:
            facts["was"] = {field: _cut(state.get(field) or "", STATE_MAX)}
            if rename and state.get("kind") == "channel" and state.get("name") and channel not in profile.names:
                resolved[channel] = _cut("#" + state["name"], NAME_MAX)
    ids = param_ids(params)
    # two caps, so that a channel never takes the lookup of a person the card has a place for
    wanted = [i for i in ids if i[0] == "channel"][:MAX_CHANNELS] + [i for i in ids if i[0] == "user"][:MAX_USERS]
    for kind, ident in wanted:
        if ident in resolved:
            continue
        in_budget()
        if kind == "user":
            label = _person(names, ident, as_bot)
        else:
            label, ok = names.channel(ident, as_bot)
            label = label if ok else None
        if label:
            resolved[ident] = _cut(label, NAME_MAX)
        else:
            unresolved.append(ident)
    if rename and channel:
        names.forget_channel(channel)
    if resolved:
        facts["names"] = resolved
    if unresolved:
        facts["unresolved"] = unresolved

    # The message a reaction, a pin or a delete points at.
    ts = params.get(MESSAGE_TS.get(method, ""))
    if method in MESSAGE_TS and channel and isinstance(ts, str) and ts:
        if not in_budget():
            facts["msg_error"] = "not read"
        else:
            from atlas_slack import prior
            got = prior.fetch_prior(lambda m, pr, b: names._read(m, pr, b) or {"ok": False, "error": "read failed"},
                                    channel, ts, as_bot)
            if got.get("error"):
                facts["msg_error"] = str(got["error"])[:80]
            else:
                text = got.get("text") or ""
                msg: dict = {"text": _cut(text, PREVIEW_MAX)}
                truncated = got.get("text_truncated")
                if truncated or len(" ".join(text.split())) > PREVIEW_MAX:
                    # the preview is a cut: the card says how much of the text it shows
                    msg["len"] = truncated if isinstance(truncated, int) and truncated > 0 else _units(text)
                    if truncated:
                        msg["truncated"] = True
                if method in FULL_TEXT and text:
                    # the card module cuts and counts in its own way (UTF-16 units, no marks that show nothing): it
                    # gets the text of every delete, and decides itself what stands on the card and what it prints
                    msg["full"] = text
                author = _person(names, got.get("user"), as_bot)
                if author:
                    msg["by"] = _cut(author, NAME_MAX)
                elif got.get("bot_id"):
                    msg["bot"] = True
                facts["msg"] = msg

    names.save()
    return facts


def json_line(value) -> str:
    """Compact JSON that is one line for every reader. JSON escapes the control characters; three more line
    breaks stay as they are in a JSON string (U+0085, U+2028, U+2029), and this writes them as escapes too."""
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return text.replace("\u0085", "\\u0085").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def line(facts: dict | None) -> str:
    """The gate's last reason line: `facts: {json}` on one line (`json_line`)."""
    return PREFIX + json_line(facts or {})
