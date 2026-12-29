"""Display names for the approval prompt — ids → "#channel", "DM Ann↔Atlas", "group DM Ann, Bob", "Atlas".

Resolution order per id: profile `names` override → cache (`<journal_dir>/names.json`,
TTL 24 h) → one live read (`conversations.info` / `users.info`, reads — row 0)
under the token of the send's voice, then the other token → fallback to the id
with "(unresolved)". Failures are never cached, so the next prompt tries again.

The people of a group DM are its members as Slack has them at the prompt (`target`): one
`conversations.members` read for each prompt of a core send, never answered from the cache. The
call's own list of people (`provenance.target.users`) names nobody. It is only compared with the
members, by user id: a declared id that is not in the chat, a member that the list leaves out and a
declared entry that is no user id each make the target unresolved. (Seen 2026-12-29: the label was
built from the declared list, and the card marked the recipient as verified.)

A name inside a label holds no ordinary space, no arrow and no paperclip (`safe`): the card module
splits and trims the sentence of the prompt at marks that begin with a space, and a name must not
hold one. (Seen 2026-12-29: a member's display name `Bob · scheduled for later` cut every later
member off the card, under a green mark.)

Live reads are skipped when the profile says `resolve_names: false` or the env
has `ATLAS_SLACK_RESOLVE_NAMES=0` (tests set it — no network in level 1).
Each live read gets a 3 s timeout: a slow Slack must not stall the prompt. `budget()` stops
the live reads of one prompt after a number of seconds; the cache still answers after that.
"""

from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Callable, NamedTuple

CACHE_TTL_S = 24 * 3600
TIMEOUT_S = 3
BUDGET_S = 8.0            # the live reads of one core prompt: no call starts after it; one that started inside it may
                          # still take its own 3 s, and once more where the Slack client retries a failed connection
MEMBERS_PAGE = 200        # one page of `conversations.members`; an answer with a next page is not the whole list
GROUP_SHOWN = 12          # the members that the label of a group DM names
STRANGERS_SHOWN = 5       # the declared ids outside the chat that the door looks up and names
TOKEN_MAX = 90            # the longest value of the caller that an unresolved label prints (`#` and a channel name: 81)
NAME_MAX = 120            # one name inside a label
UNRESOLVED = "(unresolved)"
NOT_AN_ID = "(not an id)"
KIND_UNREAD = "(kind not read)"   # after a name of the profile's own: the door did not read what kind of chat the id is
NBSP = chr(0xA0)
_USER_ID = re.compile(r"[UW][A-Z0-9]{2,23}")       # a longer entry is no user id: it is counted, never printed
# Marks that reorder or hide text and show nothing themselves, as a closed list: the zero-width space, the bidi marks
# (U+061C, U+200E, U+200F), the embeddings, overrides and isolates, the word joiner and the invisible operators
# (U+2060 to U+2064), the deprecated format characters (U+206A to U+206F), the byte-order mark. Then the control
# characters. From code points, so the source holds none of them. A mark outside the list stays in a name.
_UNSEEN = re.compile("[" + "".join(chr(c) for c in (0x061C, 0x200B, 0x200E, 0x200F, 0xFEFF)) + chr(0x2060) + "-" + chr(0x2064)
                     + chr(0x202A) + "-" + chr(0x202E) + chr(0x2066) + "-" + chr(0x206F) + "]")
_CONTROL = re.compile("[" + chr(0) + "-" + chr(0x1F) + chr(0x7F) + "-" + chr(0x9F) + "]")
# Characters that count as letters, marks or symbols and draw nothing, or that a dialog may draw as a code and not as
# a sign of the name: the soft hyphen, the combining grapheme joiner, the Hangul and Khmer fillers, the Mongolian
# vowel separator, the zero-width joiners, the blank braille pattern. A name made only of these and of spaces is no name.
_HOLLOW = re.compile("[" + "".join(chr(c) for c in (0xA0, 0xAD, 0x34F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x180E, 0x200C, 0x200D,
                                                     0x2800, 0x3164, 0xFFA0)) + "]")


class Target(NamedTuple):
    """Where a core send goes, for the sentence of the prompt.

    `label` — "#channel", "DM Ann", "group DM Ann, Bob", "group DM <the profile's name> = Ann, Bob". A part
    that the door could not read carries `UNRESOLVED`: a channel or a person with no name, a group DM whose
    members were not read. A name of the profile's own for a chat whose kind the door could not read carries
    `KIND_UNREAD`: it may be a group DM, and nobody read its members. Every name in it went through `safe`.
    `resolved` — the door named every part, and the call's own list of people agrees with the members by id.
    `members` — a group DM whose member list the door read from Slack for this prompt. Then:
    `strangers` — declared user ids that are not in the chat, by name where the door has one (the first
    `STRANGERS_SHOWN`; `more_strangers` counts the rest); `silent` — members that the declared list
    leaves out, by name (the first `GROUP_SHOWN`; `more_silent` counts the rest); `words` — declared
    entries that are no user id. The door counts those and never prints them: it cannot compare a word with
    a member."""

    label: str
    resolved: bool
    members: bool = False
    strangers: tuple = ()
    more_strangers: int = 0
    silent: tuple = ()
    more_silent: int = 0
    words: int = 0

    @property
    def differs(self) -> bool:
        """The call declared people, and by user id its list is not the chat's members."""
        return bool(self.strangers or self.more_strangers or self.silent or self.more_silent or self.words)


def safe(value, cap: int | None = NAME_MAX) -> str:
    """A name, or a value of the caller, as it stands inside the first sentence of the prompt.

    The sentence is `<sender> → <target>: <what>. <voice> Send?`. The card module takes the sender up to the first
    ` → ` and the target up to the first `: ` that a `<what>` follows. From the target it trims the gate's own
    endings, each of which begins with a space: ` (in thread)`, ` + also to the channel`, and to the end of the line
    ` · scheduled for …`, ` · edit of the message from …`, ` · visible only to …`. It reads an upload's label after
    the first paperclip. So inside a name every run of whitespace is one no-break space, an arrow is `->` and a
    paperclip is `[clip]`: no mark at which the card module splits or trims can begin inside a name. That holds for
    the card module of this change and for the one before it, with one exception: the card of before this change
    ends an upload's label at a full stop with a space of any kind after it, so there a file name such as
    `v1. draft.pdf` is still read as `v1`. The marks of the list `_UNSEEN` (they reorder or hide text) go, and a
    control character is a space (the card draws its first line as the gate wrote it).
    A name longer than `cap` characters is cut, with `…` in its last place."""
    s = NBSP.join(_CONTROL.sub(" ", _UNSEEN.sub("", str(value))).split()).replace("→", "->").replace(chr(0x1F4CE), "[clip]")
    return s if cap is None or len(s) <= cap else s[:cap - 1].rstrip(NBSP) + "…"


def shown_name(value, cap: int | None = NAME_MAX) -> str:
    """`safe(value)` where the part of the name that a label shows holds a character outside the list `_HOLLOW`,
    else `''`. A name of spaces, of marks that `safe` takes out or of the listed fillers that draw nothing would
    leave an empty place where a person or a file stands. The lists are closed: a name made of another character
    that draws nothing is still a name."""
    whole = safe(value, None)
    head = whole if cap is None or len(whole) <= cap else whole[:cap - 1].rstrip(NBSP)
    # the check is on what the label will show, before the `…` of a cut: that sign is the door's, not the name's
    if not _HOLLOW.sub("", head):
        return ""
    return head if head == whole else head + "…"


def shown_token(value) -> str:
    """A value of the caller inside a label that the door could not resolve: as it came where it is one token
    of at most `TOKEN_MAX` characters that `safe` leaves as it is, else `NOT_AN_ID`. A value with a space in
    it could hold the marks that the card module splits the sentence at, a long one would fill the card's
    first line, and one that `safe` would change would not be the value of the call. The card module then
    lists the value itself under «Parameters»."""
    token = safe(value, None)
    whole = isinstance(value, str) and token == value
    return token if whole and token and NBSP not in token and len(token) <= TOKEN_MAX else NOT_AN_ID

# client_factory(as_bot) -> object with .api_call(method, params=...) returning a dict-like
ClientFactory = Callable[[bool], object]


def _default_factory(profile) -> ClientFactory:
    def make(as_bot: bool):
        from slack_sdk import WebClient
        token = os.environ.get(profile.token_var(as_bot))
        if not token:
            raise ValueError(f"{profile.token_var(as_bot)} not set")
        # The client keeps its own one retry of a failed connection: without it one dropped connection would leave
        # every name of the prompt unresolved. That second try is inside one call, and the budget does not count it.
        return WebClient(token=token, timeout=TIMEOUT_S)
    return make


def _data(resp) -> dict:
    if isinstance(resp, dict):
        return resp
    return getattr(resp, "data", None) or {}


class Names:
    def __init__(self, profile, client_factory: ClientFactory | None = None, now: float | None = None):
        self.profile = profile
        self.path = Path(profile.journal_dir).expanduser() / "names.json"
        self.now = time.time() if now is None else now
        self.live = profile.resolve_names and os.environ.get("ATLAS_SLACK_RESOLVE_NAMES", "1") != "0"
        self.factory = client_factory or _default_factory(profile)
        self.clock = time.monotonic          # tests replace it
        self._deadline: float | None = None
        self._clients: dict = {}
        self._cache = self._load()
        self._dirty = False

    # ------------------------------------------------------------- cache
    def _load(self) -> dict:
        try:
            data = json.loads(self.path.read_text())
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def save(self) -> None:
        if not self._dirty:
            return
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            tmp = self.path.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(self._cache, ensure_ascii=False, sort_keys=True))
            os.replace(tmp, self.path)
            self._dirty = False
        except OSError:
            pass

    def _cached(self, key: str) -> dict | None:
        e = self._cache.get(key)
        if isinstance(e, dict) and self.now - float(e.get("at", 0)) < CACHE_TTL_S:
            return e
        return None

    def _put(self, key: str, info: dict) -> dict:
        info = {**info, "at": self.now}
        self._cache[key] = info
        self._dirty = True
        return info

    # -------------------------------------------------------------- live
    def budget(self, seconds: float) -> None:
        """Stop the live reads `seconds` from now: the lookup starts no call to Slack after that. One that started
        inside the budget may still take its own timeout (and the Slack client's own one retry of a failed
        connection); the profile's names and the cache answer after it. A new call starts a new budget."""
        self._deadline = self.clock() + seconds

    def _spent(self) -> bool:
        return self._deadline is not None and self.clock() > self._deadline

    def _read(self, method: str, params: dict, prefer_bot: bool) -> dict | None:
        from atlas_slack.core import record_call
        for as_bot in (prefer_bot, not prefer_bot):
            if not self.live or self._spent():      # before every request, the one under the other token too
                return None
            t0 = time.monotonic()
            try:
                if as_bot not in self._clients:
                    self._clients[as_bot] = self.factory(as_bot)
                data = _data(self._clients[as_bot].api_call(method, params=params))
            except ValueError:          # this voice has no token on the host — try the other
                continue
            except Exception as e:
                # slack_sdk raises for an answer with `ok: false` and carries the answer in `response`. That is
                # Slack's answer (this token does not see the chat, a missing scope): the other token is tried.
                # A rate limit and a server error (HTTP 429 and up) are no answer about the id.
                answer = getattr(e, "response", None)
                data = _data(answer) if answer is not None else None
                status = getattr(answer, "status_code", 200)
                refused = isinstance(data, dict) and data.get("ok") is False and isinstance(status, int) and status < 429
                if not refused:
                    # timeout / network / rate limit / server error: stop resolving for this prompt
                    record_call(self.profile, method, "error", as_bot=as_bot, caller="names",
                                error_code="exception", latency_ms=int((time.monotonic() - t0) * 1000))
                    self.live = False
                    return None
            record_call(self.profile, method, "ok" if data.get("ok") else "error", as_bot=as_bot, caller="names",
                        error_code=None if data.get("ok") else data.get("error"),
                        latency_ms=int((time.monotonic() - t0) * 1000))
            if data.get("ok"):
                return data
        return None

    def shown(self, uid, prefer_bot: bool = False) -> str | None:
        """The name of a user id as it stands inside a label (`safe`), or None where the door has no name for it
        or the name holds no character that shows (`shown_name`)."""
        name = self.user(uid, prefer_bot)
        return (shown_name(name) or None) if name else None

    def user(self, uid: str | None, prefer_bot: bool = False) -> str | None:
        """Display name of a user id, or None when unknown. An id that is no string has no name."""
        if not isinstance(uid, str) or not uid:
            return None
        if uid in self.profile.names:
            return self.profile.names[uid]
        e = self._cached(f"user:{uid}")
        if e is None:
            data = self._read("users.info", {"user": uid}, prefer_bot)
            if data is None:
                return None
            u = data.get("user") or {}
            prof = u.get("profile") or {}
            name = prof.get("display_name") or prof.get("real_name") or u.get("real_name") or u.get("name")
            if not name:
                return None
            e = self._put(f"user:{uid}", {"name": name})
        return e.get("name")

    def forget_channel(self, cid: str | None) -> None:
        """Drop a channel's cached name: the next prompt reads it again (a rename is about to change it)."""
        if cid and self._cache.pop(f"chan:{cid}", None) is not None:
            self._dirty = True

    def channel_state(self, cid: str | None, as_bot: bool, remember: bool = True) -> dict | None:
        """`{kind, name, topic, purpose}` of a channel as Slack has it now, or None when the read is off or fails.

        One live read, never answered from the cache: a topic changes, and the caller shows it as «was»
        (facts.py). With `remember` the read fills the name cache, so `channel()` after it costs nothing;
        a caller about to rename the channel passes False, or the old name would answer for 24 h."""
        if not cid:
            return None
        data = self._read("conversations.info", {"channel": cid}, as_bot)
        if data is None:
            return None
        c = data.get("channel") or {}
        kind = "im" if c.get("is_im") else "mpim" if c.get("is_mpim") else "channel"
        if remember:
            self._put(f"chan:{cid}", {"kind": kind, "name": c.get("name") or "", "user": c.get("user") or ""})

        def value(key: str) -> str:
            v = c.get(key)
            return v["value"] if isinstance(v, dict) and isinstance(v.get("value"), str) else ""

        return {"kind": kind, "name": c.get("name") or "", "topic": value("topic"), "purpose": value("purpose")}

    def _kind(self, cid: str, as_bot: bool) -> dict | None:
        """`{kind, name, user}` of a chat from the cache or from one read; None where the read is off or fails."""
        e = self._cached(f"chan:{cid}")
        if e is None:
            data = self._read("conversations.info", {"channel": cid}, as_bot)
            if data is None:
                return None
            c = data.get("channel") or {}
            kind = "im" if c.get("is_im") else "mpim" if c.get("is_mpim") else "channel"
            e = self._put(f"chan:{cid}", {"kind": kind, "name": c.get("name") or "", "user": c.get("user") or ""})
        return e

    def members(self, cid: str | None, as_bot: bool) -> list[str] | None:
        """The user ids in a conversation as Slack has them now, or None where the read is off, fails or does
        not hold the whole list (an answer with a next page, an empty list, an entry that is no string).

        One live read, never answered from the cache: the people who read the message are the point of the
        prompt, and a list from yesterday would name them wrongly."""
        if not isinstance(cid, str) or not cid:
            return None
        data = self._read("conversations.members", {"channel": cid, "limit": MEMBERS_PAGE}, as_bot)
        if data is None:
            return None
        got = data.get("members")
        if not isinstance(got, list) or not got or not all(isinstance(m, str) and m for m in got):
            return None
        meta = data.get("response_metadata")
        if isinstance(meta, dict) and meta.get("next_cursor"):
            return None
        return got

    def target(self, cid: str | None, as_bot: bool, declared=None) -> Target:
        """The target of a core send: `channel()` for the place, and for a group DM its members by name.

        `declared` is the call's own list of people. It gives no name. Where the members were read and the
        list holds a user id, the two are compared by id (`Target`). An entry that is no user id is counted;
        a value that is no list counts as one such entry. The sender's own id is not named among the
        members, and neither the person nor the bot counts as a member that the list leaves out.

        A name of the profile's own (`names`) says nothing about the kind of the chat. So for such an id the
        door still learns the kind (the cache, or one read), and a group DM gets its members read: its label
        is `group DM <the profile's name> = <members>`. Where the kind cannot be read (live reads off, a
        failed read, the budget spent), the profile's name carries `KIND_UNREAD`: the chat may be a group DM,
        and nobody read its members. An id that begins with `D`, `U` or `W` is a DM of two or a person, never
        a group DM: for such an id the profile's name stands as it is, and nothing is read."""
        if not isinstance(cid, str) or not cid:
            return Target(f"? {UNRESOLVED}", False)
        label, resolved = self.channel(cid, as_bot)
        alias = self._alias(cid)
        entry = self._cached(f"chan:{cid}")
        if entry is None and alias is not None and cid[:1] not in ("D", "U", "W"):
            entry = self._kind(cid, as_bot)
            if entry is None:
                return Target(f"{label} {KIND_UNREAD}", False)
        if not isinstance(entry, dict) or entry.get("kind") != "mpim":
            return Target(label if resolved or label.endswith(UNRESOLVED) else f"{label} {UNRESOLVED}", resolved)
        head = label if alias is None else f"group DM {alias}"
        ids = self.members(cid, as_bot)
        if ids is None:
            return Target(f"{head} {UNRESOLVED}", False)
        sender = self.profile.bot_user_id if as_bot else self.profile.person_user_id
        others = [m for m in ids if m != sender] or ids
        parts, named = [], True
        for m in others[:GROUP_SHOWN]:
            name = self.shown(m, as_bot)
            if not name:
                named = False
            parts.append(name or f"{shown_token(m)} {UNRESOLVED}")
        if len(others) > GROUP_SHOWN:
            named = False
            parts.append(f"+{len(others) - GROUP_SHOWN} {UNRESOLVED}")
        said = [] if declared is None else list(declared) if isinstance(declared, (list, tuple)) else [declared]
        ids_said = [d.strip() for d in said if isinstance(d, str) and _USER_ID.fullmatch(d.strip())]
        listed = list(dict.fromkeys(ids_said))
        words = len(said) - len(ids_said)
        outside = [d for d in listed if d not in ids]
        own = {self.profile.person_user_id, self.profile.bot_user_id}
        left_out = [m for m in others if m not in listed and m not in own] if listed else []
        strangers = tuple(self.shown(d, as_bot) or d for d in outside[:STRANGERS_SHOWN])
        silent = tuple(self.shown(m, as_bot) or shown_token(m) for m in left_out[:GROUP_SHOWN])
        people = ", ".join(parts)
        out = Target(f"group DM {people}" if alias is None else f"{head} = {people}", named, True, strangers,
                     max(0, len(outside) - STRANGERS_SHOWN), silent, max(0, len(left_out) - GROUP_SHOWN), words)
        return out._replace(resolved=named and not out.differs)

    def _alias(self, cid: str) -> str | None:
        """The profile's own name for a chat as it stands in a label, or None where the profile has none or the
        name holds nothing that shows."""
        name = self.profile.names.get(cid)
        return (shown_name(name) or None) if isinstance(name, str) else None

    def channel(self, cid: str | None, as_bot: bool) -> tuple[str, bool]:
        """(label, resolved) for a channel id. A group DM is named by Slack's own name of the chat; its people
        are in `target()`. Every name in a label goes through `safe`; a name that holds nothing that shows is no
        name. An unresolved label prints the id only where it is one token (`shown_token`)."""
        if not isinstance(cid, str) or not cid:
            return ("?", False)
        alias = self._alias(cid)
        if alias is not None:
            return (alias, True)
        if cid == self.profile.person_bot_dm_id:
            person = self.shown(self.profile.person_user_id, as_bot)
            bot = self.shown(self.profile.bot_user_id, as_bot)
            if person and bot:
                return (f"DM {person}↔{bot}", True)
        e = self._kind(cid, as_bot)
        if e is None:
            return (f"{shown_token(cid)} {UNRESOLVED}", False)
        kind = e.get("kind")
        if kind == "im":
            other = self.shown(e.get("user"), as_bot)
            if e.get("user") == self.profile.person_user_id and as_bot:
                bot = self.shown(self.profile.bot_user_id, True)
                if other and bot:
                    return (f"DM {other}↔{bot}", True)
            return (f"DM {other}" if other else f"DM {shown_token(e.get('user') or cid)}", bool(other))
        name = shown_name(e.get("name") or "")
        if kind == "mpim":
            return (f"group DM {name or shown_token(cid)}", True)
        return (f"#{name}" if name else f"{shown_token(cid)} {UNRESOLVED}", bool(name))
