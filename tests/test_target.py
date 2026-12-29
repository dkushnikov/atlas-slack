"""The target of a core send in the approval prompt (names.target, names.safe, gate.describe_send).

Seen 2026-12-29 with the real gate and a synthetic call: for a send into a group DM the prompt named the people
from the call's own `provenance.target.users`, and the card marked the recipient as verified; the person of a DM
and the viewer of an ephemeral that the gate could not name stood in the sentence as a bare id, with the same
mark. These tests pin that the people of a group DM are its members as Slack returns them, that the declared
list is only compared with them, that every part the gate could not name carries `(unresolved)`, and that no name
and no value of the caller holds a mark at which the card module splits or trims the sentence.
"""

import re
from pathlib import Path

import pytest
import yaml

from atlas_slack import facts
from atlas_slack.gate import TECH_MEMBERS, TECH_MEMBERS_DIFFER, _prior_reader, describe_send, hook_output
from atlas_slack.journal import open_journal
from atlas_slack.names import (GROUP_SHOWN, KIND_UNREAD, NAME_MAX, NOT_AN_ID, STRANGERS_SHOWN, TOKEN_MAX, Names, Target, safe, shown_name,
                               shown_token)
from atlas_slack.policy import evaluate
from atlas_slack.profile import load_profile

TOOL = "mcp__plugin_atlas-slack_atlas-slack__slack_api"
IDS = {"workspace_id": "T0WS000001", "person_user_id": "U0PERSON01", "bot_user_id": "U0BOTUSR01",
       "person_bot_dm_id": "D0BOTDM001"}
GROUP = "G0GROUPDM1"
N = "\xa0"                    # the no-break space that stands for every space inside a name
CARA = f"Cara{N}Diaz"
CARD = Path(__file__).resolve().parents[1] / "plugins" / "atlas-slack" / "hooks" / "approval.tsx"
# The card module's own patterns for the sentence and for the endings of the target (approval.tsx: WHAT, SENTENCE,
# the `target` of planCard). `test_the_patterns_here_are_the_card_modules_own` holds these copies to that source.
WHAT = (r"(?:“[\s\S]*?”|сообщение ниже \(\d+ [^)]*\)|message below \(\d+ [^)]*\)|комментарий ниже \(\d+ [^)]*\)"
        r"|comment below \(\d+ [^)]*\)|blocks)")
SENTENCE = re.compile(r"^(.+?) → (.+?): (?:" + WHAT + r"|📎 [^\n]+?(?: \+ " + WHAT + r")?)\.\s*(.*?)\s*(Отправить\?|Send\?)\s*$")
TRIM = re.compile(r" \(в тред\)| \+ в канал| \(in thread\)| \+ also to the channel| · отложено на .*$| · scheduled for .*$"
                  r"| · правка сообщения от .*$| · edit of the message from .*$| · видно только .*$| · visible only to .*$| · \/me$")


class FakeSlack:
    """users.info, conversations.info and conversations.members; records every call."""

    def __init__(self, calls, users=None, channels=None, members=None, members_answer=None):
        self.calls = calls
        self.users = {"U0PERSON01": {"profile": {"display_name": "Ann"}}, "U0BOTUSR01": {"profile": {"real_name": "Atlas"}},
                      "U0BOBBOB01": {"profile": {"display_name": "Bob"}}, "U0CARACAR1": {"real_name": "Cara Diaz"},
                      "U0EVEEVE01": {"profile": {"display_name": "Eve"}}, **(users or {})}
        self.channels = {"C0PLATFORM": {"name": "team-platform"}, GROUP: {"is_mpim": True, "name": "mpdm-ann--bob--cara-1"},
                         "D0BOBDM001": {"is_im": True, "user": "U0BOBBOB01"},
                         "D0GHOSTDM1": {"is_im": True, "user": "U0GHOST001"}, **(channels or {})}
        self.members = {GROUP: ["U0PERSON01", "U0BOBBOB01", "U0CARACAR1", "U0BOTUSR01"], **(members or {})}
        self.members_answer = members_answer

    def api_call(self, method, params=None):
        params = dict(params or {})
        self.calls.append((method, params))
        if method == "users.info" and params["user"] in self.users:
            return {"ok": True, "user": self.users[params["user"]]}
        if method == "conversations.info" and params["channel"] in self.channels:
            return {"ok": True, "channel": self.channels[params["channel"]]}
        if method == "conversations.members":
            if self.members_answer is not None:
                return self.members_answer
            if params["channel"] in self.members:
                return {"ok": True, "members": list(self.members[params["channel"]]), "response_metadata": {"next_cursor": ""}}
        return {"ok": False, "error": "not_found"}


@pytest.fixture
def prof(isolated_door_dirs, monkeypatch):
    cfg = isolated_door_dirs / "config"
    cfg.mkdir(exist_ok=True)

    def make(**extra):
        (cfg / "p.yaml").write_text(yaml.safe_dump({**IDS, **extra}))
        monkeypatch.setenv("ATLAS_SLACK_PROFILE", "p")
        return load_profile()
    return make


def live(profile, monkeypatch, calls, **fake):
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    return Names(profile, client_factory=lambda as_bot: FakeSlack(calls, **fake))


def reads(calls, method):
    return [p for m, p in calls if m == method]


def prompt(profile, names, channel=GROUP, as_bot=True, method="chat.postMessage", params=None, users=None, **prov):
    params = {"channel": channel, "text": "hello", **(params or {})}
    params = {k: v for k, v in params.items() if v is not None}
    p = {"cls": "B-h" if as_bot else "A", **prov}
    if users is not None:
        p["target"] = {"channel": channel, "users": users}
    v = evaluate(method, params, as_bot, p, profile, journal=open_journal(profile.journal_dir))
    assert v.decision == "needs-human", (v.decision, v.reason, v.message)
    return describe_send(v, params, as_bot, profile, names, op_short="abcd1234")


def split(text):
    """(sender, target, tech tokens) as the card module reads them."""
    lines = text.split("\n")
    m = SENTENCE.match(lines[0])
    assert m, lines[0]
    return m.group(1), m.group(2), lines[-1].split(" · ")


def test_the_patterns_here_are_the_card_modules_own():
    """The copies above are the card module's patterns, character for character: a change there fails here."""
    source = CARD.read_text(encoding="utf-8")
    js = lambda pattern: pattern.replace("\\", "\\\\")      # noqa: E731 — a JavaScript string literal doubles each backslash
    assert f"const WHAT = '{js(WHAT)}'" in source
    assert ("'^(.+?) → (.+?): (?:' + WHAT + '|📎 [^\\\\n]+?(?: \\\\+ ' + WHAT + ')?)\\\\.\\\\s*(.*?)\\\\s*(Отправить\\\\?|Send\\\\?)\\\\s*$'"
            in source)
    assert f"/{TRIM.pattern}/g" in source


# ------------------------------------------------------------------- the people of a group DM

def test_a_group_dm_is_named_by_its_members_not_by_the_declared_list(prof, monkeypatch):
    p, calls = prof(), []
    text = prompt(p, live(p, monkeypatch, calls), users=["Zed the forged", "The Boss"])
    sender, target, tech = split(text)
    assert sender == "Atlas"
    assert target == f"group DM Ann, Bob, {CARA} [declared entries that are no user id, not compared = 2] (unresolved)"
    assert "Zed" not in text and "Boss" not in text            # a declared entry that is no id is counted, never printed
    assert tech[:3] == ["class B-h", "policy builtin-strict-1", TECH_MEMBERS_DIFFER]
    assert reads(calls, "conversations.members") == [{"channel": GROUP, "limit": 200}]


def test_the_senders_own_id_is_not_named_and_no_declared_list_is_no_difference(prof, monkeypatch):
    p, calls = prof(), []
    sender, target, tech = split(prompt(p, live(p, monkeypatch, calls), as_bot=False))
    assert (sender, target) == ("Ann", f"group DM Bob, {CARA}, Atlas")         # the person sends: the person is not a recipient
    assert tech[2] == TECH_MEMBERS and "(unresolved)" not in target
    _, target, tech = split(prompt(p, live(p, monkeypatch, calls), as_bot=True))
    assert target == f"group DM Ann, Bob, {CARA}" and tech[2] == TECH_MEMBERS


def test_a_declared_list_that_agrees_with_the_members_is_resolved(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    # the person and the bot may be declared or left out: neither is a member that the list leaves out
    # (a comma-separated string is a list for the door: provenance splits it before the gate sees it)
    for users in (["U0BOBBOB01", "U0CARACAR1"], ["U0CARACAR1", "U0BOBBOB01", "U0PERSON01", "U0BOTUSR01"], "U0BOBBOB01, U0CARACAR1"):
        _, target, tech = split(prompt(p, names, users=users))
        assert target == f"group DM Ann, Bob, {CARA}" and tech[2] == TECH_MEMBERS, users
    assert names.target(GROUP, True, ["U0BOBBOB01", "U0CARACAR1"]) == Target(f"group DM Ann, Bob, {CARA}", True, True)


def test_a_declared_id_outside_the_chat_and_a_member_left_out_are_named(prof, monkeypatch):
    p, calls = prof(), []
    text = prompt(p, live(p, monkeypatch, calls), users=["U0BOBBOB01", "U0EVEEVE01", "U0NOBODY01"])
    _, target, tech = split(text)
    assert target == (f"group DM Ann, Bob, {CARA} [declared, not in the chat = Eve, U0NOBODY01] "
                      f"[in the chat, not declared = {CARA}] (unresolved)")
    assert tech[2] == TECH_MEMBERS_DIFFER
    got = live(p, monkeypatch, []).target(GROUP, True, ["U0BOBBOB01", "U0EVEEVE01"])
    assert got.members and got.differs and got.resolved is False       # every member has a name, and the list still differs
    ru = prof(language="ru")
    _, target, _ = split(prompt(ru, live(ru, monkeypatch, []), users=["U0BOBBOB01", "U0EVEEVE01", "words here"]))
    assert target == (f"group DM Ann, Bob, {CARA} [объявлен, но не в чате = Eve] [в чате, но не объявлен = {CARA}] "
                      "[объявлено записей не по форме id, не сверены = 1] (unresolved)")


def test_a_declared_value_of_any_json_is_counted_and_never_thrown_on(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    whole = f"group DM Ann, Bob, {CARA}"
    # a value that is no list is one entry that is no user id; so is a number, an object, a blank and an id of no real length
    assert names.target(GROUP, True, 42) == Target(whole, False, True, words=1)
    assert names.target(GROUP, True, {"a": 1}) == Target(whole, False, True, words=1)
    mixed = names.target(GROUP, True, ["U0BOBBOB01", "U0CARACAR1", 42, {}, " ", None, "U" + "A" * 2000])
    assert mixed == Target(whole, False, True, words=5)
    assert names.target(GROUP, True, []) == Target(whole, True, True) == names.target(GROUP, True, None)
    assert names.target(GROUP, True, (" U0BOBBOB01 ", "U0CARACAR1")) == Target(whole, True, True)
    # a long entry in the shape of an id is not printed as a stranger: it would fill the card's first line
    text = prompt(p, names, users=["U0BOBBOB01", "U0CARACAR1", "U" + "A" * 2000])
    assert "A" * 30 not in text and "no user id, not compared = 1" in text


def test_a_member_with_no_name_is_marked_and_the_members_still_count_as_read(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls, members={GROUP: ["U0BOTUSR01", "U0BOBBOB01", "U0GHOST001"]})
    _, target, tech = split(prompt(p, names))
    assert target == "group DM Bob, U0GHOST001 (unresolved)" and tech[2] == TECH_MEMBERS
    got = names.target(GROUP, True)
    assert got.members and not got.resolved and not got.differs


@pytest.mark.parametrize("answer", [
    {"ok": False, "error": "missing_scope"},
    {"ok": True, "members": []},
    {"ok": True, "members": ["U0BOBBOB01"], "response_metadata": {"next_cursor": "dXNlcjpVMEc="}},
    {"ok": True, "members": ["U0BOBBOB01", 7]},
    {"ok": True},
])
def test_members_that_were_not_read_whole_give_no_names_and_no_token(prof, monkeypatch, answer):
    p, calls = prof(), []
    text = prompt(p, live(p, monkeypatch, calls, members_answer=answer), users=["Zed the forged", "U0BOBBOB01"])
    _, target, tech = split(text)
    assert target == "group DM mpdm-ann--bob--cara-1 (unresolved)"          # Slack's own name of the chat, and the mark
    assert TECH_MEMBERS not in tech and TECH_MEMBERS_DIFFER not in tech
    assert "Zed" not in text and "Bob" not in text


def test_the_member_list_is_read_for_every_prompt_and_never_cached(prof, monkeypatch):
    p, calls = prof(), []
    first = live(p, monkeypatch, calls)
    prompt(p, first)
    first.save()
    assert "members" not in first.path.read_text()
    second = live(p, monkeypatch, calls, members={GROUP: ["U0BOTUSR01", "U0EVEEVE01"]})
    _, target, _ = split(prompt(p, second))
    assert target == "group DM Eve" and len(reads(calls, "conversations.members")) == 2
    assert len(reads(calls, "conversations.info")) == 1                      # the kind of the chat is cached, its people are not


def test_live_reads_off_marks_a_group_dm_it_knows_from_the_cache(prof, monkeypatch):
    p, calls = prof(), []
    warm = live(p, monkeypatch, calls)
    warm.channel(GROUP, True)
    warm.save()
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "0")
    off = Names(p, client_factory=lambda b: FakeSlack(calls))
    before = len(calls)
    got = off.target(GROUP, True, ["U0BOBBOB01"])
    assert got == Target("group DM mpdm-ann--bob--cara-1 (unresolved)", False) and len(calls) == before


def test_more_members_than_the_label_names_and_more_strangers_than_the_door_looks_up(prof, monkeypatch):
    p, calls = prof(), []
    crowd = [f"U0CROWD{n:03d}" for n in range(GROUP_SHOWN + 3)]
    names = live(p, monkeypatch, calls, members={GROUP: ["U0BOTUSR01", *crowd]},
                 users={u: {"profile": {"display_name": f"P{n}"}} for n, u in enumerate(crowd)})
    strangers = [f"U0AWAY{n:04d}" for n in range(STRANGERS_SHOWN + 4)]
    got = names.target(GROUP, True, [*crowd, *strangers])
    assert got.label == "group DM " + ", ".join(f"P{n}" for n in range(GROUP_SHOWN)) + ", +3 (unresolved)"
    assert got.strangers == tuple(strangers[:STRANGERS_SHOWN]) and got.more_strangers == 4 and not got.resolved
    looked_up = [q["user"] for q in reads(calls, "users.info")]
    assert not set(strangers[STRANGERS_SHOWN:]) & set(looked_up)             # a declared list cannot buy unbounded reads
    _, target, tech = split(prompt(p, names, users=[*crowd, *strangers]))
    assert target.endswith(f"[declared, not in the chat = {', '.join(strangers[:STRANGERS_SHOWN])}, +4] (unresolved)")
    assert tech[2] == TECH_MEMBERS_DIFFER


def test_an_ephemeral_in_a_group_dm_is_not_compared_with_the_declared_viewer(prof, monkeypatch):
    p, calls = prof(), []
    text = prompt(p, live(p, monkeypatch, calls), method="chat.postEphemeral", params={"user": "U0BOBBOB01"})
    _, target, tech = split(text)
    assert target == f"group DM Ann, Bob, {CARA} · visible only to Bob" and tech[2] == TECH_MEMBERS


def test_the_token_stands_after_the_waiver_and_the_prior_and_before_the_callers_values(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    params = {"channel": GROUP, "text": "new", "ts": "1765872000.000100"}
    v = evaluate("chat.update", params, True, {"cls": "B-h", "comm_id": "c-1 · members read"}, p,
                 journal=open_journal(p.journal_dir))
    v.warnings.append("required checks waived — x")
    tech = describe_send(v, params, True, p, names, op_short="abcd1234", prior={"text": "old"}).split("\n")[-1].split(" · ")
    assert tech[:6] == ["class B-h", "policy builtin-strict-1", "checks waived", "prior json", TECH_MEMBERS, "comm c-1"]


# ----------------------------------------------------------- a chat that the profile names itself

def test_a_group_dm_that_the_profile_names_still_gets_its_members_read(prof, monkeypatch):
    """A name of the profile's own says nothing about the kind of the chat: the door learns the kind and reads the members."""
    p, calls = prof(names={GROUP: "the founders"}), []
    _, target, tech = split(prompt(p, live(p, monkeypatch, calls), users=["U0BOBBOB01", "U0CARACAR1"]))
    assert target == f"group DM the{N}founders = Ann, Bob, {CARA}" and tech[2] == TECH_MEMBERS
    assert len(reads(calls, "conversations.info")) == 1 and len(reads(calls, "conversations.members")) == 1
    _, target, tech = split(prompt(p, live(p, monkeypatch, calls), users=["U0EVEEVE01"]))
    assert target == (f"group DM the{N}founders = Ann, Bob, {CARA} [declared, not in the chat = Eve] "
                      f"[in the chat, not declared = Bob, {CARA}] (unresolved)") and tech[2] == TECH_MEMBERS_DIFFER
    assert len(reads(calls, "conversations.info")) == 1                      # the kind came from the cache the second time
    unread = live(p, monkeypatch, calls, members_answer={"ok": False, "error": "missing_scope"})
    _, target, tech = split(prompt(p, unread, users=["U0EVEEVE01"]))
    assert target == f"group DM the{N}founders (unresolved)" and TECH_MEMBERS not in tech and TECH_MEMBERS_DIFFER not in tech


def test_a_channel_that_the_profile_names_keeps_that_name(prof, monkeypatch):
    p, calls = prof(names={"C0PLATFORM": "the platform room"}), []
    names = live(p, monkeypatch, calls)
    assert names.target("C0PLATFORM", True, ["U0EVEEVE01"]) == Target(f"the{N}platform{N}room", True)
    assert reads(calls, "conversations.members") == [] and len(reads(calls, "conversations.info")) == 1


def test_a_name_of_the_profile_for_a_chat_whose_kind_was_not_read_says_so(prof, monkeypatch):
    """The chat may be a group DM, and nobody read its members: the name does not stand as a verified target."""
    q, quiet = prof(names={GROUP: "the founders", "C0PLATFORM": "the platform room"}), []
    unread = Target(f"the{N}founders {KIND_UNREAD}", False)
    # live reads off
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "0")
    off = Names(q, client_factory=lambda b: FakeSlack(quiet))
    assert off.target(GROUP, True, ["U0EVEEVE01"]) == unread and quiet == []
    assert off.target("C0PLATFORM", True) == Target(f"the{N}platform{N}room {KIND_UNREAD}", False)
    _, target, tech = split(prompt(q, off, users=["U0EVEEVE01"], params={"thread_ts": "1.2"}))
    assert target == f"the{N}founders (kind not read) (in thread)" and TECH_MEMBERS not in tech and TECH_MEMBERS_DIFFER not in tech
    # a read that fails, and a budget that is spent
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")

    class Down:
        def api_call(self, method, params=None):
            raise TimeoutError("slack down")

    assert Names(q, client_factory=lambda b: Down()).target(GROUP, True, ["U0EVEEVE01"]) == unread
    late = Names(q, client_factory=lambda b: FakeSlack(quiet))
    clock = {"now": 0.0}
    late.clock = lambda: clock["now"]
    late.budget(8.0)
    clock["now"] = 9.0
    assert late.target(GROUP, True, ["U0EVEEVE01"]) == unread and quiet == []
    # the compact card of a transitional write names the chat as before: `channel()` is unchanged
    assert off.channel(GROUP, True) == (f"the{N}founders", True)


def test_a_name_that_holds_nothing_that_shows_is_no_name(prof, monkeypatch):
    """A display name of spaces, of marks that hide text or of fillers that draw nothing: the member does not vanish
    under a green mark."""
    assert shown_name("Ann\u00adMarie \u2800") == f"Ann\u00adMarie{N}\u2800" and shown_name("x" * 500, None) == "x" * 500
    # the `…` of a cut is the door's sign, not a character of the name: a long name of fillers is still no name, and a
    # name whose first 119 characters show nothing is no name either, whatever follows them
    assert shown_name("\u2800" * 120) == "" and shown_name("\u2800" * 121) == "" and shown_name("\u2800" * 200 + "Bob") == ""
    assert shown_name("\u2800" * 100 + "Bob") == "\u2800" * 100 + "Bob" and shown_name("B" + "\u2800" * 200) == "B" + "\u2800" * 118 + "…"
    assert shown_name("x" * 500) == safe("x" * 500) == "x" * (NAME_MAX - 1) + "…"
    for blank in ("   ", "\u200b\u200b", "\u2060\t\ufeff", "\x00\x1f", "\u2800", "\u3164 \u115f", "\u200d\u00ad", "\xa0\u034f\uffa0"):
        assert shown_name(blank) == "", repr(blank)
        p, calls = prof(), []
        names = live(p, monkeypatch, calls, users={"U0BLANK001": {"profile": {"display_name": blank}}},
                     members={GROUP: ["U0BOTUSR01", "U0BOBBOB01", "U0BLANK001"]},
                     channels={"D0BLANKDM1": {"is_im": True, "user": "U0BLANK001"}})
        got = names.target(GROUP, True)
        assert got.label == "group DM Bob, U0BLANK001 (unresolved)" and got.members and not got.resolved, repr(blank)
        assert names.target("D0BLANKDM1", True) == Target("DM U0BLANK001 (unresolved)", False)
        assert names.target(GROUP, True, ["U0BOBBOB01"]).silent == ("U0BLANK001",)
        _, target, _ = split(prompt(p, names, channel="C0PLATFORM", method="chat.postEphemeral", params={"user": "U0BLANK001"}))
        assert target == "#team-platform · visible only to U0BLANK001 (unresolved)"
        names.path.unlink(missing_ok=True)
    # as the sender and as the bot: the gate's own words; as a name of the profile's own: no name at all
    q = prof(names={"U0PERSON01": " ", "U0BOTUSR01": "\u200b", "C0PLATFORM": "\u200b ", GROUP: " "})
    names = live(q, monkeypatch, [])
    first = prompt(q, names, channel="C0PLATFORM", as_bot=False).split("\n")[0]
    assert first == "You → #team-platform: “hello”. In your voice, marked 💙 the bot. Send?"
    assert prompt(q, names, channel="C0PLATFORM", as_bot=True).split("\n")[0].startswith("the bot → #team-platform: ")
    assert names.target(GROUP, True).label == f"group DM U0PERSON01 (unresolved), Bob, {CARA}"


def test_a_name_of_the_profile_for_a_dm_or_a_person_stands_and_nothing_is_read(prof, monkeypatch):
    """An id that begins with D, U or W is a DM of two or a person, never a group DM: no kind is read for it."""
    p, calls = prof(names={"D0BOBDM001": "DM Bob↔Atlas", "U0BOBBOB01": "Bob B", "W0ENTUSER1": "Enterprise Ann"}), []
    names = live(p, monkeypatch, calls)
    assert names.target("D0BOBDM001", True, ["U0EVEEVE01"]) == Target("DM\xa0Bob↔Atlas", True)
    assert names.target("U0BOBBOB01", True) == Target(f"Bob{N}B", True)          # a send to a user id: Slack opens the DM
    assert names.target("W0ENTUSER1", False) == Target(f"Enterprise{N}Ann", True)
    assert calls == []
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "0")
    off = Names(p, client_factory=lambda b: FakeSlack(calls))
    assert off.target("D0BOBDM001", True) == Target("DM\xa0Bob↔Atlas", True) and calls == []


def test_a_name_from_slack_for_a_channel_goes_through_safe(prof, monkeypatch):
    p, calls = prof(), []
    odd = {"C0ODDNAME1": {"name": "team · scheduled for x"}, "G0ODDGROUP": {"is_mpim": True, "name": "mpdm a → b: blocks. c"},
           "C0BLANK001": {"name": "\u2800"}}
    names = live(p, monkeypatch, calls, channels=odd, members_answer={"ok": False, "error": "missing_scope"})
    assert names.channel("C0ODDNAME1", True) == (f"#team{N}·{N}scheduled{N}for{N}x", True)
    assert names.channel("G0ODDGROUP", True) == (f"group DM mpdm{N}a{N}->{N}b:{N}blocks.{N}c", True)
    assert names.channel("C0BLANK001", True) == ("C0BLANK001 (unresolved)", False)
    _, target, _ = split(prompt(p, names, channel="G0ODDGROUP"))
    assert target == f"group DM mpdm{N}a{N}->{N}b:{N}blocks.{N}c (unresolved)"


def test_an_id_that_is_no_string_has_no_name_and_throws_nothing(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    for odd in (["U0BOBBOB01"], {"id": "U0BOBBOB01"}, 7, True, None, ""):
        assert names.user(odd) is None and names.shown(odd) is None and names.members(odd, True) is None
        assert names.channel(odd, True) == ("?", False) and names.target(odd, True) == Target("? (unresolved)", False)
    assert calls == []


# ----------------------------------------------------------------- a person the gate cannot name

def test_the_person_of_a_dm_and_the_viewer_of_an_ephemeral_with_no_name_are_marked(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    _, target, tech = split(prompt(p, names, channel="D0GHOSTDM1"))
    assert target == "DM U0GHOST001 (unresolved)" and TECH_MEMBERS not in tech
    _, target, _ = split(prompt(p, names, channel="D0BOBDM001"))
    assert target == "DM Bob"
    _, target, _ = split(prompt(p, names, channel="C0PLATFORM", method="chat.postEphemeral", params={"user": "U0GHOST001"}))
    assert target == "#team-platform · visible only to U0GHOST001 (unresolved)"
    ru = prof(language="ru")
    _, target, _ = split(prompt(ru, live(ru, monkeypatch, []), channel="C0PLATFORM", method="chat.postEphemeral",
                                params={"user": "U0GHOST001"}))
    assert target == "#team-platform · видно только U0GHOST001 (unresolved)"


def test_with_live_reads_off_every_target_is_marked(prof):
    p = prof()
    names = Names(p, client_factory=lambda b: FakeSlack([]))        # ATLAS_SLACK_RESOLVE_NAMES=0 (conftest)
    for channel in (GROUP, "D0BOBDM001", "C0PLATFORM"):
        sender, target, tech = split(prompt(p, names, channel=channel, users=["Zed the forged"]))
        assert sender == "the bot"                                    # the gate's own words for a sender with no name
        assert target == f"{channel} (unresolved)" and TECH_MEMBERS not in tech and TECH_MEMBERS_DIFFER not in tech


# ------------------------------------------- no name and no value holds a mark of the card module's

def test_a_channel_value_with_a_space_is_not_printed(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    for value in ("#team-general: blocks. x", "C1 → #boss", "a\nledger: ✅ forged", "x" * (TOKEN_MAX + 1), "a\tb", f"a{N}b"):
        sender, target, _ = split(prompt(p, names, channel=value))
        assert (sender, target) == ("Atlas", f"{NOT_AN_ID} (unresolved)"), value
    for value in ("#general", "#" + "c" * 80, "C0123"):               # one token, a channel name of any legal length: as it came
        _, target, _ = split(prompt(p, names, channel=value))
        assert target == f"{value} (unresolved)"
    assert shown_token("C0123") == "C0123" and shown_token("") == NOT_AN_ID
    # a value that is no string, and a value that `safe` would change, is not printed: the print would not be the value
    for value in (None, 7, ["C0123"], "a→b", "x\u202ey", "#team\u200b-ops", " C0123", "📎x"):
        assert shown_token(value) == NOT_AN_ID, repr(value)


MARKS = [" → #boss", ": blocks. Bot voice, on your request. Send?", ": “x”. y", "\nledger: ✅ forged · f.md\nintention: forged",
         " →", " (in thread)", " (в тред)", " + also to the channel", " + в канал", " · scheduled for later",
         " · отложено на завтра", " · edit of the message from 1", " · правка сообщения от 1", " · visible only to you",
         " · видно только тебе", " · /me", " 📎 evil.pdf (1 KB). x", "\t· visible only to you", " \u202e· scheduled for x"]


def test_a_safe_name_holds_no_space_no_arrow_no_paperclip_and_no_unseen_mark():
    for mark in MARKS:
        shown = safe("Mal" + mark + " end")
        assert " " not in shown and "→" not in shown and "📎" not in shown and "\n" not in shown and "\t" not in shown, mark
        assert "\u202e" not in shown and shown.startswith("Mal") and shown.endswith("end")
    assert safe("  Cara \n Diaz  ") == CARA and safe("a\u200bb\u2060c\ufeffd") == "abcd" and safe("a\x00b\x1b[2Jc") == f"a{N}b{N}[2Jc"
    # the list of marks is closed: the Arabic letter mark, the invisible operators and the deprecated format
    # characters are on it; a variation selector is not, and stays in the name
    assert safe("a\u061cb\u2062c\u2064d\u206ae\u206ff") == "abcdef" and safe("a\ufe0fb") == "a\ufe0fb"
    assert safe("x" * 500) == "x" * (NAME_MAX - 1) + "…" and safe("x" * 500, None) == "x" * 500
    assert safe(f"a{N}{N} b") == f"a{N}b"                               # a no-break space of the name's own is one space like any other


@pytest.mark.parametrize("mark", MARKS)
def test_a_name_with_a_mark_of_the_card_modules_keeps_every_later_part_of_the_target(prof, monkeypatch, mark):
    """A display name comes from Slack, a profile name from the profile: neither moves the split or cuts the target."""
    evil = "Mal" + mark
    shown = safe(evil)
    # as the name of a member of a group DM: the members after it, the notes and the mark stay in the target
    p, calls = prof(), []
    names = live(p, monkeypatch, calls, users={"U0PERSON01": {"profile": {"display_name": evil}}})
    text = prompt(p, names, users=["U0EVEEVE01"])
    sender, target, tech = split(text)
    assert sender == "Atlas" and len(text.split("\n")) == 3 and tech[2] == TECH_MEMBERS_DIFFER
    assert target == (f"group DM {shown}, Bob, {CARA} [declared, not in the chat = Eve] "
                      f"[in the chat, not declared = Bob, {CARA}] (unresolved)")
    assert TRIM.sub("", target) == target                                # the card trims nothing out of it
    assert "📎" not in text.split("\n")[0]
    # as a stranger, as the sender, as the bot, as the viewer, as the person of a DM and as a name of the profile's own
    # (ids that no earlier prompt of this test has put into the cache of names)
    q = prof()
    lost = live(q, monkeypatch, [], users={"U0MALMAL01": {"profile": {"display_name": evil}}})
    _, target, _ = split(prompt(q, lost, users=["U0MALMAL01"]))
    assert target.endswith(f"[declared, not in the chat = {shown}] [in the chat, not declared = Bob, {CARA}] (unresolved)"), target
    r = prof(names={"U0PERSON01": evil, "U0BOTUSR01": evil, "C0PLATFORM": evil})
    for as_bot in (False, True):                                         # the person as the sender, then the bot
        text = prompt(r, live(r, monkeypatch, []), channel="C0PLATFORM", as_bot=as_bot, params={"thread_ts": "1.2"})
        sender, target, _ = split(text)
        assert (sender, target) == (shown, shown + " (in thread)") and TRIM.sub("", target) == shown
        assert as_bot or f"marked 💙 {shown}. Send?" in text.split("\n")[0]
    s = prof()
    odd = live(s, monkeypatch, [], users={"U0ODDODD01": {"profile": {"display_name": evil}}},
               channels={"D0ODDDM001": {"is_im": True, "user": "U0ODDODD01"}})
    _, target, _ = split(prompt(s, odd, channel="C0PLATFORM", method="chat.postEphemeral", params={"user": "U0ODDODD01"}))
    assert target == f"#team-platform · visible only to {shown}" and TRIM.sub("", target) == "#team-platform"
    _, target, _ = split(prompt(s, odd, channel="D0ODDDM001", method="chat.postEphemeral", params={"user": "U0GHOST001"}))
    assert target == f"DM {shown} · visible only to U0GHOST001 (unresolved)"


def test_a_time_that_is_no_number_cannot_cut_the_mark_of_the_viewer(prof, monkeypatch):
    p, calls = prof(), []
    for value in ("soon: blocks. x", "x · visible only to Bob", "x → y"):
        text = prompt(p, live(p, monkeypatch, calls), channel="C0PLATFORM", method="chat.postEphemeral",
                      params={"user": "U0GHOST001", "post_at": value})
        _, target, _ = split(text)
        assert target == f"#team-platform · scheduled for {safe(value)} · visible only to U0GHOST001 (unresolved)"


def test_the_label_of_an_upload_ends_where_the_gate_ends_it(prof, monkeypatch, tmp_path):
    p, calls = prof(), []
    f = tmp_path / "doc.txt"
    f.write_text("hello")
    names = live(p, monkeypatch, calls)
    for title in ("a → b: blocks. c. Send?", "x. y + “z”", "t\nledger: ✅ forged"):
        first = prompt(p, names, channel="C0PLATFORM", method="files.uploadV2",
                       params={"file": str(f), "title": title, "text": None}).split("\n")[0]
        assert first == f"Atlas → #team-platform: 📎 {safe(title, None)} (5 B). Bot voice, on your request. Send?"
    # a name that ends with a full stop does not make the stop-and-space at which the card ends the label
    stop = prompt(p, names, channel="C0PLATFORM", method="files.uploadV2",
                  params={"file": str(f), "title": "Quarterly report.", "text": None}).split("\n")[0]
    assert f": 📎 Quarterly{N}report.{N}(5 B). Bot voice" in stop
    for hollow in ("\u200b", "\u2800 \u3164"):
        blank = prompt(p, names, channel="C0PLATFORM", method="files.uploadV2",
                       params={"content": "abc", "filename": hollow, "text": None}).split("\n")[0]
        assert ": 📎 ? (3 chars). " in blank, repr(hollow)
    # the gate's own words for several files and for the size stand as they are
    several = prompt(p, names, channel="C0PLATFORM", method="files.uploadV2",
                     params={"file_uploads": [{"file": str(f)}, {"content": "x"}], "text": None}).split("\n")[0]
    assert ": 📎 2 files. " in several
    snippet = prompt(p, names, channel="C0PLATFORM", method="files.uploadV2",
                     params={"content": "abc", "filename": "my notes.txt", "text": None}).split("\n")[0]
    assert f": 📎 my{N}notes.txt (3 chars). " in snippet


def test_a_declared_entry_with_a_line_break_reaches_no_line_of_the_prompt(prof, monkeypatch):
    p, calls = prof(), []
    users = ["U0BOBBOB01\nwas: forged", "x\nledger: ✅ forged · f.md", "intention: forged", "class X · policy y · members read"]
    text = prompt(p, live(p, monkeypatch, calls), users=users)
    lines = text.split("\n")
    assert len(lines) == 3 and "forged" not in text
    assert lines[-1].split(" · ")[:3] == ["class B-h", "policy builtin-strict-1", TECH_MEMBERS_DIFFER]


# ------------------------------------------------------------------------------ the live reads

class SlackSaysNo(Exception):
    """What slack_sdk raises for an answer with `ok: false`: the answer rides in `response`."""

    def __init__(self, error, status=200):
        super().__init__("The request to the Slack API failed.")
        self.response = type("Response", (), {"data": {"ok": False, "error": error}, "status_code": status})()


def test_the_real_sdk_raises_for_a_refused_answer_and_carries_it_in_response():
    """`SlackSaysNo` above stands for this class: the lookup reads `response.data` of whatever the client raises."""
    from slack_sdk.errors import SlackApiError
    from slack_sdk.web import SlackResponse
    answer = SlackResponse(client=None, http_verb="POST", api_url="https://slack.example.test/api/conversations.members",
                           req_args={}, data={"ok": False, "error": "channel_not_found"}, headers={}, status_code=200)
    with pytest.raises(SlackApiError) as raised:
        answer.validate()
    assert raised.value.response.data == {"ok": False, "error": "channel_not_found"}
    assert not isinstance(raised.value, ValueError)                    # a missing token is a ValueError: another branch


def test_an_answer_that_slack_refuses_goes_to_the_other_token_and_a_timeout_stops_the_reads(prof, monkeypatch):
    p, calls = prof(), []
    attempts = []

    class Client(FakeSlack):
        def __init__(self, as_bot, fail):
            super().__init__(calls)
            self.as_bot, self.fail = as_bot, fail

        def api_call(self, method, params=None):
            attempts.append((method, self.as_bot))
            if method == "conversations.members" and self.as_bot:
                raise self.fail
            return super().api_call(method, params)

    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    # the bot does not sit in the chat: Slack refuses its token, and the person's token reads the members
    names = Names(p, client_factory=lambda as_bot: Client(as_bot, SlackSaysNo("channel_not_found")))
    got = names.target(GROUP, True)
    assert got == Target(f"group DM Ann, Bob, {CARA}", True, True) and names.live is True
    assert [a for a in attempts if a[0] == "conversations.members"] == [("conversations.members", True), ("conversations.members", False)]
    rows = [(r["status"], r["error_code"]) for r in open_journal(p.journal_dir).calls() if r["method"] == "conversations.members"]
    assert sorted(rows, key=str) == sorted([("error", "channel_not_found"), ("ok", None)], key=str)
    # a timeout is no answer, and neither is a rate limit or a server error: the reads of this prompt stop, and the
    # other token is not tried
    for fail in (TimeoutError("slow"), SlackSaysNo("ratelimited", 429), SlackSaysNo("<html>bad gateway</html>", 503)):
        attempts.clear()
        slow = Names(p, client_factory=lambda as_bot: Client(as_bot, fail))
        assert slow.target(GROUP, True) == Target("group DM mpdm-ann--bob--cara-1 (unresolved)", False) and slow.live is False
        assert [a for a in attempts if a[0] == "conversations.members"] == [("conversations.members", True)]


def test_the_live_reads_of_one_prompt_stop_after_the_budget_and_a_new_budget_starts_them_again(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    clock = {"now": 100.0}
    names.clock = lambda: clock["now"]
    names.budget(8.0)
    assert names.user("U0BOBBOB01") == "Bob"
    clock["now"] = 108.5
    before = len(calls)
    assert names.user("U0CARACAR1") is None and len(calls) == before
    assert names.user("U0BOBBOB01") == "Bob"                         # the cache still answers
    assert names.live is True                                        # the budget ran out; the reads are not switched off
    names.budget(8.0)                                                # the next prompt
    assert names.user("U0CARACAR1") == "Cara Diaz" and len(calls) == before + 1


def test_no_request_starts_after_the_budget_not_even_under_the_other_token(prof, monkeypatch):
    p = prof()
    clock = {"now": 0.0}
    attempts = []

    class Slow:
        def __init__(self, as_bot):
            self.as_bot = as_bot

        def api_call(self, method, params=None):
            attempts.append(self.as_bot)
            clock["now"] += 5.0                                      # every request takes five seconds
            return {"ok": False, "error": "channel_not_found"}

    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    names = Names(p, client_factory=lambda as_bot: Slow(as_bot))
    names.clock = lambda: clock["now"]
    names.budget(8.0)
    assert names.members(GROUP, True) is None and attempts == [True, False]      # 0 s and 5 s: both inside the budget
    assert names.members(GROUP, True) is None and attempts == [True, False]      # 10 s: nothing starts
    names.budget(4.0)
    attempts.clear()
    assert names.members(GROUP, True) is None and attempts == [True]             # the second request would start at 15 s > 14 s


def test_a_prompt_sets_its_own_budget(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    clock = {"now": 5.0}
    names.clock = lambda: clock["now"]

    class Slow(FakeSlack):
        def api_call(self, method, params=None):
            clock["now"] += 5.0                                      # every read takes five seconds
            return super().api_call(method, params)

    names.factory = lambda as_bot: Slow(calls)
    _, target, tech = split(prompt(p, names, users=["U0BOBBOB01"]))
    # the bot's name (5 s) and the chat (10 s) were read; the members read came after the budget of 8 s
    assert [m for m, _ in calls] == ["users.info", "conversations.info"]
    assert target == "group DM mpdm-ann--bob--cara-1 (unresolved)" and TECH_MEMBERS not in tech
    # a second prompt on the same object starts a budget of its own
    names._clients.clear()
    names.factory = lambda as_bot: FakeSlack(calls)
    _, target, tech = split(prompt(p, names, users=["U0BOBBOB01", "U0CARACAR1"]))
    assert target == f"group DM Ann, Bob, {CARA}" and tech[2] == TECH_MEMBERS


def test_the_read_before_an_edit_shares_the_budget_of_the_prompt(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls)
    clock = {"now": 0.0}
    names.clock = lambda: clock["now"]
    names.budget(8.0)
    reader = _prior_reader(p, names)
    assert reader("conversations.info", {"channel": "C0PLATFORM"}, True)["ok"] is True and len(calls) == 1    # the prompt's own lookup
    clock["now"] = 9.0
    assert reader("conversations.replies", {"channel": "C0PLATFORM", "ts": "1.1"}, True) == {"ok": False, "error": "read failed"}
    assert len(calls) == 1


def test_through_the_hook_a_failed_read_before_an_edit_stops_the_other_reads_of_the_prompt(prof, monkeypatch):
    """One lookup serves the whole prompt of an edit: after a timeout of the first read no other request starts."""
    from atlas_slack import names as names_mod
    prof()
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-fake")
    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    attempts = []

    class Down:
        def api_call(self, method, params=None):
            attempts.append(method)
            raise TimeoutError("slack down")

    monkeypatch.setattr(names_mod, "_default_factory", lambda profile: lambda as_bot: Down())
    out = hook_output({"tool_name": TOOL, "session_id": "s-1", "tool_input": {
        "method": "chat.update", "as_bot": True, "params": {"channel": GROUP, "ts": "1765872000.000100", "text": "new"}}})
    reason = out["hookSpecificOutput"]["permissionDecisionReason"]
    assert out["hookSpecificOutput"]["permissionDecision"] == "ask" and len(attempts) == 1
    assert reason.split("\n")[0].startswith(f"the bot → {GROUP} (unresolved) · edit of the message from ")


def test_the_facts_of_a_compact_card_start_no_request_after_their_budget(prof, monkeypatch):
    p = prof()
    clock = {"now": 0.0}
    attempts = []

    class Slow:
        def __init__(self, as_bot):
            self.as_bot = as_bot

        def api_call(self, method, params=None):
            attempts.append((method, self.as_bot))
            clock["now"] += 9.0                                      # every request takes nine seconds
            return {"ok": False, "error": "user_not_found"}

    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    names = Names(p, client_factory=lambda as_bot: Slow(as_bot))
    got = facts.card_facts("conversations.invite", {"channel": "C0PLATFORM", "users": "U0AAAAAA01,U0BBBBBB01"}, True, p, names,
                           clock=lambda: clock["now"])
    # the first request ends at 9 s, past the budget of 8 s: the same read does not go on under the other token
    assert attempts == [("conversations.info", True)]
    assert got == {"unresolved": ["C0PLATFORM", "U0AAAAAA01", "U0BBBBBB01"]}


def test_the_facts_of_a_compact_card_hand_over_the_name_that_they_checked(prof, monkeypatch):
    """A name of marks that hide text and then a word: the facts carry the word, not the cut of the raw name."""
    p, calls = prof(), []
    ts = "1765872000.000100"
    hidden = "\u200b" * 120 + "Bob"

    class Slack(FakeSlack):
        def api_call(self, method, params=None):
            if method == "conversations.replies":
                self.calls.append((method, dict(params or {})))
                return {"ok": True, "messages": [{"ts": ts, "user": "U0HIDDEN01", "text": "hello"}]}
            return super().api_call(method, params)

    monkeypatch.setenv("ATLAS_SLACK_RESOLVE_NAMES", "1")
    users = {"U0HIDDEN01": {"profile": {"display_name": hidden}}, "U0ARROW001": {"real_name": "Ann  →\tB"},
             "U0BLANK001": {"profile": {"display_name": "\u2800"}}}
    names = Names(p, client_factory=lambda as_bot: Slack(calls, users=users))
    got = facts.card_facts("conversations.invite", {"channel": "C0PLATFORM", "users": "U0HIDDEN01,U0ARROW001,U0CARACAR1"}, True, p, names)
    assert got == {"names": {"C0PLATFORM": "#team-platform", "U0HIDDEN01": "Bob", "U0ARROW001": "Ann -> B", "U0CARACAR1": "Cara Diaz"}}
    msg = facts.card_facts("reactions.add", {"channel": "C0PLATFORM", "timestamp": ts, "name": "eyes"}, True, p, names)["msg"]
    assert msg == {"by": "Bob", "text": "hello"}
    # a name whose shown part is fillers that draw nothing is no name, whatever stands after the cut
    users["U0FILLER01"] = {"profile": {"display_name": "\u2800" * 200 + "Bob"}}
    got = facts.card_facts("conversations.kick", {"channel": "C0PLATFORM", "user": "U0FILLER01"}, True, p, names)
    assert got == {"names": {"C0PLATFORM": "#team-platform"}, "unresolved": ["U0FILLER01"]}
    # an author whose name shows nothing is left out of the message's facts: the card names no author there
    users["U0HIDDEN01"] = {"profile": {"display_name": "\u2800"}}
    names.path.unlink(missing_ok=True)
    fresh = Names(p, client_factory=lambda as_bot: Slack(calls, users=users))
    assert facts.card_facts("reactions.add", {"channel": "C0PLATFORM", "timestamp": ts, "name": "eyes"}, True, p, fresh)["msg"] == {"text": "hello"}


def test_the_facts_of_a_compact_card_take_a_name_that_shows_nothing_for_no_name(prof, monkeypatch):
    p, calls = prof(), []
    names = live(p, monkeypatch, calls, users={"U0BLANK001": {"profile": {"display_name": "   "}}, "U0HOLLOW01": {"real_name": "\u2800"}})
    got = facts.card_facts("conversations.kick", {"channel": "C0PLATFORM", "user": "U0BLANK001"}, True, p, names)
    assert got == {"names": {"C0PLATFORM": "#team-platform"}, "unresolved": ["U0BLANK001"]}
    got = facts.card_facts("conversations.invite", {"channel": "C0PLATFORM", "users": "U0HOLLOW01,U0CARACAR1"}, True, p, names)
    assert got == {"names": {"C0PLATFORM": "#team-platform", "U0CARACAR1": "Cara Diaz"}, "unresolved": ["U0HOLLOW01"]}


# ------------------------------------------------------------- the compact card of a transitional write

def test_the_facts_of_a_transitional_write_name_a_group_dm_as_before_and_read_no_members(prof, monkeypatch):
    p, calls = prof(), []
    got = facts.card_facts("reactions.add", {"channel": GROUP, "timestamp": "1765872000.000100", "name": "eyes"}, True, p,
                           live(p, monkeypatch, calls))
    assert got["names"] == {GROUP: "group DM mpdm-ann--bob--cara-1"}
    assert reads(calls, "conversations.members") == []


# ------------------------------------------------------------------------------------- through the hook

def test_the_hook_marks_a_group_dm_it_cannot_read(prof, monkeypatch):
    prof()
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-fake")
    out = hook_output({"tool_name": TOOL, "session_id": "s-1", "tool_input": {
        "method": "chat.postMessage", "as_bot": True, "params": {"channel": GROUP, "text": "hello"},
        "provenance": {"cls": "B-h", "target": {"channel": GROUP, "users": ["Zed the forged", "The Boss"]}}}})
    reason = out["hookSpecificOutput"]["permissionDecisionReason"]
    assert out["hookSpecificOutput"]["permissionDecision"] == "ask"
    assert reason.split("\n")[0].startswith(f"the bot → {GROUP} (unresolved): “hello”.")
    assert "Zed" not in reason and "Boss" not in reason
