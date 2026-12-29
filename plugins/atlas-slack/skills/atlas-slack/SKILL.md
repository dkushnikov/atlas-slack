---
name: atlas-slack
description: Use for ANY Slack operation — reads, writes, and preparation steps (find user, lookup by email, open DM, DM someone, get channel ID, list members, check presence / is-online, search messages, read thread). Also post, reply, ping, react, pin, edit, upload, download a shared file, schedule, set status/DND/reminder, manage channels. Covers all 200+ Slack Web API methods through `slack_api` plus `slack_download` for file bytes. Invoke instead of raw `curl slack.com/api/...` or grabbing a Slack token from keychain (`security find-generic-password`) — token routing, attribution, dispatch all handled. Triggers on any mention of Slack, a channel/DM/thread, or a colleague to message — including `get X's channel ID` or `find Y's Slack user` that precede a send.
---

# atlas-slack — Slack for the person and their agent

Works on its own. Where the official Slack MCP is installed too, the two coexist (that one covers canvas and semantic search; this one the full Web API, two voices, attribution and the write gate) — and when both could perform a write, use `slack_api`: the guarantees below (two voices, a decision per operation, the journal) apply only to calls made through it. Reading a canvas's text does not need that MCP: `slack_api("canvases.getContent", …)` — Quick start, «Read or download the text of a canvas».

Two tools, that's the whole surface (since v1.2; output contract v1.15, plugin 0.8.4):

- **`slack_api(method, params, as_bot=?)`** — every Slack Web API method (200+).
- **`slack_download(file_id, out_dir?, as_bot?)`** — file bytes to local disk (the JSON API never serves file content).

Two identities, set by the profile (`~/.config/atlas-slack/<name>.yaml`): **the person** (`person_user_id`, the user token — the human you work for; the card addresses them as *you*) and **the bot** (`bot_user_id`, the bot token — the app's bot user, whatever it is named in the workspace). The names on the approval card come from the profile and from Slack, not from this skill.

## Quick start — pick your task

Pick the row that matches your intent. The right column is what to call. Three labels recur: **core send** — the six message sends that go through the door (approval card, journal row, binding to the exact operation; § Sending a message); **transitional** — every other write, on today's gate (a compact card, no journal row, no check of the decision by the server); **extra scopes** — the shipped app manifest does not grant what the row needs, so the install must add them (Slack answers `missing_scope` with the name).

| I want to... | Method |
|---|---|
| Find a user by email or name | `slack_api("users.lookupByEmail", {"email": "..."})` · `slack_api("users.list", {})` |
| Find existing DMs/conversations of a user | `slack_api("users.conversations", {"user": "U...", "types": "im,mpim"})` — read, no side effects |
| Open a DM with a user (get the channel ID) | `slack_api("conversations.open", {"users": "U..."})` — **creates** the DM/MPIM if absent |
| Get info on a user | `slack_api("users.info", {"user": "U..."})` |
| List channels or find a channel by name | `slack_api("conversations.list", {"types": "public_channel,private_channel"})` |
| Search messages (with filters) | `slack_api("search.messages", {"query": "keyword in:channel from:@user"})` |
| Read a channel's recent history | `slack_api("conversations.history", {"channel": "C..."})` — limit defaults to 100 |
| Read replies in a thread | `slack_api("conversations.replies", {"channel": "C...", "ts": "..."})` |
| List members of a channel | `slack_api("conversations.members", {"channel": "C..."})` |
| Check unread state of a channel/DM | `slack_api("conversations.info", {"channel": "..."})` — shows `last_read` / `unread` |
| Post a message in the bot's voice | `slack_api("chat.postMessage", {...}, as_bot=True)` |
| Message the person in the bot's voice (a report, a check-in) | `slack_api("chat.postMessage", {"channel": "<person_bot_dm_id>", ...}, as_bot=True)` — core send; `slack_api("_rights")` → `identities:` names the bot DM, or says `none yet`: then `channel` = the person's **user id** (`U…`, from the same line, or from `slack_api("auth.test")` under the user token when it shows `?`), Slack opens the bot's DM on that first post (the journal records the DM it opened), and afterwards `python3 -m atlas_slack init --force` records its id in a file profile (an env-only profile: the person sets `ATLAS_SLACK_PERSON_BOT_DM_ID`); if that first post's outcome comes back `unknown`, `_reconcile` cannot read a user id as a conversation — the person looks and resolves it by hand |
| Post a message in the person's voice, with the bot's mark | `slack_api("chat.postMessage", {...}, as_bot=False)` |
| React to a message | `slack_api("reactions.add", {"channel": "C...", "timestamp": "<ts>", "name": "thumbsup"}, as_bot=True)` |
| Pin / unpin | `slack_api("pins.add" / "pins.remove", {"channel": "C...", "timestamp": "<ts>"}, as_bot=True)` |
| Edit a message | `slack_api("chat.update", {"channel": "C...", "ts": "<ts>", "text": "..."}, as_bot=?)` — core send: the door reads the message first, the card shows «was / becomes»; `as_bot` must match the original's author (`author_mismatch` otherwise) |
| Delete a message | `slack_api("chat.delete", {"channel": "C...", "ts": "<ts>"}, as_bot=?)` — transitional (compact card); `as_bot` must match the message's author token |
| Upload a file | `slack_api("files.uploadV2", {"file": "/abs/path", "channel": "C...", "initial_comment": "..."}, as_bot=?)` — one call, core send (section below) |
| Show something to one person only | `slack_api("chat.postEphemeral", {"channel": "C...", "user": "U...", "text": "..."}, as_bot=?)` — core send; the viewer is a bound recipient |
| Download a Slack file to local disk | `slack_download(file_id)` — the JSON API never serves file bytes. Not for a canvas (an `F…` id too): see «Read or download the text of a canvas» below |
| Slack's own transcript of a video/clip | `files.info` shows `transcription: complete (en-US) — "…"` + `vtt: available` when Slack has one → `slack_download(file_id, vtt=True)`; otherwise download the media — transcription is outside this plugin |
| Read or download the text of a canvas | `slack_api("canvases.getContent", {"canvas_id": "F..."})` — a read; the whole canvas as one string, markdown by default, `"content_type": "html"` for HTML; extra scope `canvases:read`. To keep a copy, write the returned text to a file. Not `slack_download`: on a canvas it answers `access_denied` (`got HTML (Slack login page) instead of file bytes … if it is a canvas, read it with slack_api("canvases.getContent", …)`) under either token. Follow the error's canvas part, which is this row; its last part, `try as_bot=…`, is for other files and repeats the error on a canvas |
| See the raw JSON (e.g. the `blocks` of a message you just sent) | add `"_raw": true` to params — `slack_api("conversations.history", {"channel": "C...", "limit": 1, "_raw": true})`; delivery checks and debugging only |
| Set the person's status | `slack_api("users.profile.set", {"profile": {"status_text": "...", "status_emoji": ":...:"}})` |
| DND on/off | `slack_api("dnd.setSnooze", {"num_minutes": N})` · `slack_api("dnd.endSnooze", {})` |
| Reminder | `slack_api("reminders.add", {"text": "...", "time": "in 2 hours"})` |
| Create / invite / archive channel | `slack_api("conversations.create" / "conversations.invite" / "conversations.archive", {...}, as_bot=True)` — transitional; extra scopes `channels:manage` (public) / `groups:write` (private) |
| See a usergroup and its members | `slack_api("usergroups.list", {})` · `slack_api("usergroups.users.list", {"usergroup": "S..."})` — reads; extra scope `usergroups:read` |
| Replace a usergroup's members | `slack_api("usergroups.users.update", {"usergroup": "S...", "users": "U1,U2"}, as_bot=True)` — **replaces the whole member list** with `users`: read the current list first and pass everyone who stays; transitional; extra scope `usergroups:write` |
| Channel bookmark | `slack_api("bookmarks.add", {"channel_id": "C...", "title": "...", "type": "link", "link": "https://..."}, as_bot=True)` — transitional; extra scope `bookmarks:write` |
| What may this host do right now | `slack_api("_rights")` — profile × policy × class, no Slack call |
| Anything else in the Slack Web API | `slack_api(method, params, as_bot=?)` — all 200+ methods work (the app's scopes decide; `missing_scope` names the scope to add) |

Note the v1.2 removal: the typed convenience wrappers (`slack_react`, `slack_upload`, `slack_pin`, …) no longer exist — every row above goes through `slack_api` directly. Only `slack_download` remains as a separate tool.

## Never use raw bash+curl for Slack

If you're reaching for `curl https://slack.com/api/...` or `security find-generic-password -s slack-user-token`, **stop**. Every Slack Web API method is accessible via `slack_api(method, params)`. Token lookup, attribution, and error formatting are already handled.

| Bash/curl anti-pattern | MCP replacement |
|---|---|
| `curl -H "Authorization: Bearer $TOKEN" slack.com/api/conversations.open -d "users=U..."` | `slack_api("conversations.open", {"users": "U..."})` |
| `curl ... slack.com/api/users.lookupByEmail?email=...` | `slack_api("users.lookupByEmail", {"email": "..."})` |
| `curl -H "Authorization: Bearer $TOKEN" files.slack.com/files-pri/... -o file` | `slack_download(file_id)` — auth, login-page detection, safe filename handled |
| `security find-generic-password -s slack-user-token -w` | Unnecessary — `slack_api` resolves tokens via env, set once in the shell profile |

File uploads are no exception: `slack_api("files.uploadV2", …)` does the binary PUT internally (section below). A hand-rolled `getUploadURLExternal` → PUT → `completeUploadExternal` sequence bypasses the write gate and the attribution — every upload incident before 2026-10-22 ran that way.

If you're preparing a send (looking up a user, opening a DM, fetching a channel ID), stay in this skill — don't drop into bash. The preparation layer is why most sessions fall out of the MCP path; it's covered here.

## Working model — two axes

Every Slack action lives at the intersection of two questions. Decide both before composing the call.

**Axis 1 — Where is the message going?**
- *Channel/group where the bot is a member* — the bot can speak in its own voice (bot token).
- *The person's DM with someone else* — the bot is not a member there; the only delivery path is the person's user token (`as_bot=False`).

**Axis 2 — Who authored this content?**
- *The agent drafted, the person will send it themselves* — no API call from this skill; return the text to the person in the reply (a clipboard tool, where one exists, is a convenience, not the path).
- *The agent sends directly* — API call required. The recipient deserves to see whether the agent or the person was at the keyboard.

## Authorship → token mapping

| Where × Who | Token | Call | Recipient sees |
|---|---|---|---|
| Channel · authored by the agent | bot (`as_bot=True`) | `slack_api("chat.postMessage", ..., as_bot=True)` | the bot as poster; `cc @<person>` as the last line when the profile sets `cc_person` — in a thread only while the person does not follow it (§ Bot voice) |
| DM-as-the-person · authored by the agent | user (`as_bot=False`) | `slack_api("chat.postMessage", ..., as_bot=False)` | the person's name + the `:blue_heart: Sent via @<bot>` footer block |
| Any target · the person will send it themselves | n/a | no API call — return the text to the person | the person's name only |
| Reactions / pins / channel structure | bot (`as_bot=True`) | `reactions.add`, `pins.add`, `conversations.create` / `invite` / `archive` — **not** `conversations.open` for the person's DMs, which runs under the person's token (row above) | the bot as actor |
| Status / DND / reminders (the person's own state) | user (`as_bot=False`, default) | `users.profile.set`, `dnd.*`, `reminders.add` | the person's own state |

## Attribution rules

When `as_bot=False`, `slack_api` auto-applies the `:blue_heart: Sent via @<bot>` mark to recipient-facing text sends (the bot id comes from the profile's `bot_user_id`, the label from its `attribution_label` — default `Sent via`: the person is the sender, the bot is the channel, and a bare `@<bot>` reads as authorship; without the id a person-voice send refuses `attribution_unavailable`). Never add the mark yourself — the door does, on a post and on every edit. Coverage is method-aware:

| Method | Attribution shape |
|---|---|
| `chat.postMessage`, `chat.update`, `chat.scheduleMessage`, `chat.postEphemeral` | Block Kit context block appended; long `text` auto-split into ≤3000-char sections, each `expand: true` (no "Show more" folds) |
| same three (not postEphemeral) under `as_bot=True` | No attribution; `text` > 3000 chars with no caller `blocks` is auto-split the same way (since v1.3 — before, Slack cut bot posts at ~4000 chars mid-sentence); with `cc_person: true` in the profile the send ends with `cc @<person>` — a thread reply only while the person does not follow the thread (§ Bot voice, 0.8.0 / 0.8.1) |
| `files.uploadV2` / `files.completeUploadExternal` with `initial_comment` | Text suffix on `initial_comment` (file-share messages cannot carry blocks); `attribution: "block"` on `files.uploadV2` posts the comment as a separate attributed message instead — a child op under the same approval (0.6.0) |
| `chat.meMessage` | Text suffix on `text` (a /me message has no blocks) |
| `chat.startStream` / `chat.appendStream` / `chat.stopStream` | **Refused under user token** — streaming is bot-only, always pass `as_bot=True`; no cc on a stream either (v1 skips them) |
| Reactions, pins, reads, user-state changes (`users.profile.set`, `dnd.*`) | No injection — no recipient-facing text |

Bot-token calls (`as_bot=True`) never get attribution — the bot is already the author on record.

Caller-supplied `blocks` are never rewritten; a section over 3000 chars is refused pre-flight with the offending block index (split it, or pre-check with `blocks.validate`). `username` / `icon_emoji` / `icon_url` are refused on every write (`identity_override`): no caller sets the displayed sender.

## Bot voice — the cc to the person (0.8.0 / 0.8.1)

Recipients reply to the bot's messages, and nobody reads the bot's inbound. When the profile sets `cc_person: true`, a bot-voice message send to others ends with `cc @<person>` (the label is the profile's `cc_label`, default `cc`): the mention subscribes the person to the thread, so the cc is the subscription. The door adds it — never write it yourself: a text that already mentions the person gets no cc (one mention is enough). **A thread reply** (`thread_ts`) carries the cc only while the person does not follow the thread yet (0.8.1): before the send the door checks its journal (an earlier cc of ours in the same thread — a core send's, no Slack call) and otherwise reads the parent once (`conversations.replies`, `limit: 1`) — the person wrote it, replied in it (`reply_users`) or is mentioned in it (a cc of ours on a parent we posted counts) → no cc; a parent the door cannot read → the cc goes (a missed subscription costs more than one extra mention). **An edit** (`chat.update`) keeps what the original had: the cc when the original mentioned the person (text, blocks or attachments), none otherwise; a `/me` is never a thread reply (no `thread_ts` on `chat.meMessage`); an edit whose text carries the old line gets one cc, not two. Shape: the last line of plain `text`; a trailing section block when the send carries `blocks`; a suffix on an upload's `initial_comment` and on a /me message. Never: in the person's own conversations (their bot DM and their user id, as the profile records them — a bot DM `init` did not find yet is recorded by `init --force` once it exists; until then a report into it carries the cc, and `doctor`'s `marks:` line says so), on `chat.postEphemeral` (one viewer, nobody replies), on the streams (v1 skips them), in the person's voice; a message that already has 50 blocks gets no cc section. A bot `chat.update` with `text` alone on a message that carried `blocks` (the caller's, or an auto-split over 3000 characters) leaves Slack's old blocks in place — Slack keeps `blocks` an edit does not pass; pass the new blocks too (true before 0.8.0 as well). The card shows the text you passed and names the mark on its From line («marked 💙 <bot>», without the label); the cc is not on it. `python3 -m atlas_slack doctor` prints the `marks:` line — both marks as this profile sends them; `init --set cc_person=true|false` is the person's switch (the setup skill).

## File upload — `files.uploadV2` (one call)

Since 2026-10-22 (UPL-002) the gateway maps `files.uploadV2` to the SDK's `files_upload_v2`, which runs `getUploadURLExternal → binary PUT → completeUploadExternal` internally. **Never do the three steps by hand** — the gateway has no tool for the PUT, and the Bash gate blocks `curl` to Slack.

```python
slack_api("files.uploadV2", {
    "file": "/abs/path/report.pdf",   # absolute local path — or "content": "<text>" for a snippet
    "channel": "C...",                 # a STRING — never `channels` (UPL-001: a string there is split char by char)
    "title": "...",                    # optional; filename defaults to the path's basename
    "thread_ts": "...",                # optional
    "initial_comment": "<text>",       # optional; user token → the :blue_heart: Sent via suffix; bot token → the cc line when the profile sets it
}, as_bot=False)
```

Result: `File: <name> (ID: F…)` + `permalink` first (§4.8), then `journal: op … ok · comm …`. **The upload is a core send (0.6.0):** one approval card (the file as `📎 <name> (<size>)`, the comment as the text), the file's bytes bound into the approval by sha256 — rewrite the file after the card and the door refuses `decision_mismatch`; a `channels` key (string or list) is refused — one `channel`. Attribution under the user token is a **text suffix** on `initial_comment` (Slack's file-share message cannot carry blocks). `"attribution": "block"` posts the comment as a separate attributed message with `<permalink|title>` — a **composite op**: the result adds `comment: op <id>.c1 ok ts=…`. Two failure branches, distinct: (1) Slack refused the comment post — `⚠ comment_not_posted … Do not upload again`: the file IS in Slack; never upload again; if the comment is still wanted, post it with `chat.postMessage` under the same `comm_id` **with `resend: true`** (the upload already counts as this comm's write). (2) The comment post's outcome is ambiguous — `⚠ comment_outcome_unknown … run slack_api("_reconcile") first`: neither upload nor post anything until `_reconcile` has resolved that child row. Bot uploads (`as_bot=True`) never get attribution; the `attribution` key is ignored there.

DM IDs are per-viewer: a bot upload into a DM needs the bot-side DM ID (`conversations.open` under `as_bot=True`), not the ID the person's client shows.

## Token routing (one-liner)

Reads → user token. Writes → `as_bot` flag picks bot or user. Pass `as_bot` as a JSON boolean (`true` / `false`) or leave it out: any other value, such as the string `"no"` or the number `0`, is refused by the hook (`invalid_arguments`), for reads too. All writes gated by the plugin's internal PreToolUse hook (`hooks/mcp-slack-gate.py`) — a thin adapter over the door's policy engine. `conversations.open` is a **write** (it creates the DM/MPIM); to look up an existing DM use `users.conversations`, or `conversations.open` with `"prevent_creation": true` and exactly one user (row 0, auto-allowed; returns "not found" instead of creating).

**Identity at connect (0.7.0):** before the first write under each token in a session — after policy and the decision check, before the journal intent — the door asks Slack `auth.test` once (a read) and compares the answer with the profile; transitional writes get the same check, reads do not. `Error: identity_mismatch` (another workspace, another person, a bot token in the user slot or the reverse) means **nothing was sent** and nothing will be until the profile or the token is fixed: tell the person to run `python3 -m atlas_slack doctor` and restart the session — do not retry, do not switch `as_bot` to get around it. `Error: identity_unverified` (Slack gave no usable answer: unreachable, or the token is invalid/revoked) also means nothing was sent; the check runs again at the next call — call once more, and if it persists, `doctor`.

## Sending a message — v2 core (contract v1.15)

The six message sends go through the door's core (0.6.0): `chat.postMessage`, `chat.scheduleMessage`, `chat.update`, `chat.postEphemeral`, `chat.meMessage`, `files.uploadV2` — policy → provenance → your human's decision → journal (written **before** the send) → Slack. A scheduled send needs `post_at` (epoch seconds, 1 min … 120 days ahead); it is bound into the approval, so changing the time means a new approval. **A time edit from the approval card** («tomorrow», «in an hour») is answered with `chat.scheduleMessage` — the same card, with the time in its first line. **An edit** (`chat.update`) needs `ts` and the new `text`, and belongs to the **original's `comm_id`** — an edit is a new version of the same communication, not a resend (no `resend` flag, no `duplicate_comm_id`); when the door posted the original, the edit inherits that `comm_id` (and `parent_op_id`) from the journal by `ts` — so you may omit `comm_id`; pass a `comm_id` only for a message the door did not post. Other provenance fields (`checks`, `target.users`) may be passed either way. The door reads the message before the card («was / becomes» — when the read fails the card says «⚠ not read» and the server reads again before the send), journals the prior text, and refuses `author_mismatch` when the original was posted by another identity (the bot edits the bot's, the person edits theirs — pick `as_bot` by the original; a post by the bot, or a bot post with no `user`, is never edited in the person's voice). **An ephemeral** needs `user`; that viewer is a bound recipient (deny lists apply; change the user → new approval). Everything else still runs on the labelled *transitional* path (compact card, no journal op, no binding): reactions, pins, delete, deleteScheduledMessage, structure (`conversations.*`, usergroups), and the row-1 writes that are not message sends — `files.completeUploadExternal`, canvases, streams, `chat.unfurl`, `reminders.add`, `views.publish`, topic/purpose/rename.

- **Provenance.** If this communication already has a `comm_id` (you minted one with `slack_api("_comm_id")` when you started the draft, or the person's workflow keeps one in a ledger file), pass it: `"provenance": {"comm_id": "<id>"}` — the whole minimal form; `cls` is derived from the voice (`as_bot=False` → `A`, `as_bot=True` → `B-h`). If it has none, omit `provenance`: the door mints a `comm_id` and the result line hands it back (`journal: op … ok · comm 20261031-9f3a (minted by the door — record it)`) — record it, and pass it on every later message of the same communication (an edit, a resend). `slack_api("_comm_id")` makes no Slack call; it returns a journal-unique `YYYYMMDD-xxxx` and notes the comm's first sighting (a `ttl_s` counts from here). Never invent "random hex" yourself: a model's random is not random (one ledger had the same 4 hex digits eight times).
- **Full schema** (every field optional except as noted; a wrong *type* refuses `provenance_invalid` before any Slack call — the message names the field):
  - `cls` `A` | `B-h` (| `B-a` `C1` `C2`, refused by the strict policy) · `voice` `person` | `bot` (derived from `as_bot`)
  - `comm_id` string · `op_id` string ≤128 (normally omitted; the door derives it) · `prepared_by` string · `context` string
  - `target` **object** `{"channel": "C…", "users": ["U…"], "is_mpim": false}` — not a string; `channel` must equal `params.channel`. For a group DM the door reads the members from Slack and names those on the card; your `users` name nobody, and the door compares them with the members by user id. Declare every member, by user id, and nobody else: a declared id that is not in the chat, a member that your list leaves out, or an entry that is no user id (a name, a handle) turns the recipient mark red on every send but an ephemeral; the card's first line names the ids that differ (the first of them where they are many, with a count of the rest) and counts the entries that are no user id. The policy's deny lists still check your `users` and the channel id, not the members that Slack returns (`KNOWN_ISSUES.md`, CARD-006)
  - `checks` **object** `{"voice": "…", "recipient": "…", "policy_row": "…", "mark": "…", "disclosure": "…"}` — free values, shown in the prompt, never judged; not a string. When the policy requires a check for the class (`required_checks`, 0.7.3), declare it only after doing it — `"checks": {"cicero": "<what was audited>"}`; the ledger path counts for `cicero` only on a text send whose `text` (an upload's `initial_comment`) equals the ledger file's last `## Draft` with `audit: pass` — a blocks-only send or an upload without `initial_comment` must declare `provenance.checks.cicero`. A check name is defined by the person's context: if you do not know how to perform `<name>`, ask the person; never declare a check that was not done. A missing check refuses before any card — the server answers `Error: check_missing — needed: <names> · provided: <names> — <message>`, the hook's deny reads `atlas-slack refused — check_missing: needed: <names> · provided: <names> — <message>` (an empty `provided` is omitted); nothing was sent and no approval overrides it; a send to the person (their bot DM or their user id) is exempt, and so is a send whose every recipient is on the policy's `required_checks_exempt` (bots with no human reader, 0.8.2 — the card's door line then shows `🧾 checks 🟡 waived by policy (no human reader)`; one human in `target.users` keeps the checks): do the `needed` checks, then send again
  - `sources` **list** of strings · `origin` `live` (default) | `prepared-as-human` (then `ttl_s` > 0 **and** `comm_id` are required, and only the person's voice, `as_bot=False`: `ttl_required` / `comm_id_required` / `prepared_as_human_bot_voice` otherwise) · `prepared_at` / `scheduled_for` epoch or ISO-8601 · `resend` true/false
  - `decision` — set by the hook, never by you.
- The approval prompt shows class, voice, recipient, policy row, declared checks and the text; a long text shows its head on the card and stands whole in the transcript just above the card. The approval covers **that exact operation**: change text, channel, thread, any param or the voice and the door refuses `decision_mismatch` — ask again instead of editing after approval.
- One approval = one send. A repeat refuses `decision_already_used`; the same `comm_id` again refuses `duplicate_comm_id` unless you pass `"resend": true` and get a fresh approval.
- **The approval window is 30 minutes** from the moment the prompt is issued. If the comm is `prepared-as-human` and its own `ttl_s` ran out meanwhile, the door refuses `ttl_expired`: the comm needs a fresh human look, not a retry. Otherwise `Error: decision_expired` means the human answered later than 30 minutes and **nothing was sent**: call the tool again with the same input — a fresh prompt is issued; no new `op_id`, no `resend`. Do not check the channel first: an expired decision never reaches Slack. The same applies to `decision_unknown` after a prompt sat for more than a day (the row is pruned) — nothing was sent, call again.
- A result line `journal: op <id> ok · comm <comm_id>` names the journal row and the communication it belongs to. `Error: outcome_unknown` means the post may or may not exist — run `slack_api("_reconcile")` (it sends nothing to Slack: it reads Slack and writes the journal; it resolves the row by what Slack has: bot sends by the op id in message metadata, the person's by text and author, edits by the text at `ts`, scheduled sends in the scheduled list, uploads in the channel's files); **never retry blindly**. Until that row is resolved, any send with the same `comm_id` refuses `reconcile_required` — `resend: true` does not override it. When the report says `still unknown` (too early, a read failure, a blocks-only edit, a snippet with no file name), stop: run `_reconcile` again later; if a read can never settle it, ask the person to look in Slack and record their word — `slack_api("_reconcile", {"op_ids": ["<op>"], "resolve": "ok"})` when the write is there, `"absent"` when it is not (the plugin's hook asks the person, showing each op's method, channel, time and text, and binds the answer to a one-time token like a send; the server records only what the hook approved; nothing is sent). **Never work around it by minting a new `comm_id`** — that is exactly the double post the rule prevents. An ephemeral cannot be checked (never in history): reconcile marks it `error reconciled_unobservable`; a repeat shows the viewer a second copy at worst.
- Refusals before any Slack call: `frozen` (profile freeze), `policy_invalid`, `journal_unavailable`, `identity_override` (`username`/`icon_emoji`/`icon_url` are never allowed), `not_enabled_by_policy` (autonomous classes B-a/C1/C2 are off by default), `recipient_denied`, `check_missing` (a check the policy requires is not declared — above), `ttl_expired`, `attribution_unavailable` (profile lacks `bot_user_id`).
- The approval card (the mod in `hooks/approval.tsx`, Claude Code 2.1.314+) shows: to · format · when / from / text / the door line — recipient · voice · binding · journal · policy, `🧾 checks 🟡 waived` when the policy's `required_checks_exempt` covers every recipient (0.8.2), and a ledger mark when the profile names a `ledger_dir` (an optional layer: a per-communication Markdown file with `comm_id:` in its frontmatter and an `audit:` field; without the folder there is no ledger line; the ledger itself never refuses — a refusal comes only from the policy, when `required_checks` names `cicero` and no check is declared, see below) / «Context checked» (your `checks`, listed, never judged) / «Not checked». Card marks: ✅ the door verified · 🟡 declared / skipped / built-in policy / checks waived by policy · 🔴 missing, not found, mismatch. A name of the profile's own for a DM or a person is ✅ with nothing read. The recipient mark of a group DM is ✅ only where the door read the members from Slack for this card and, by user id, your `target.users` are those members (or you declared none; an ephemeral is not compared, because only its viewer reads it); `🔴 the declared people do not match the members by id` where they differ, with the difference on the first line; `🔴 members not read` where the read failed. `🔴 id unresolved` stands for a channel, the person of a DM, the viewer of an ephemeral or a member of a group DM that the door could not name, and for a group DM of more than 12 members. `🟡 named by the profile, kind of chat not read` stands for a chat that the profile names itself where the door could not read whether it is a group DM. Transitional writes get a compact card too: the action in words, the channel and the people by name (the door looks up the user and channel ids of the call, up to 100 people: an id it looked up and could not resolve is marked 🔴; an id it did not look up, such as a user group, a file or a canvas, stays on the card as it is, and an unmarked id is not a checked one; where the people of the call (`users`, `user`) are more than 12, the card names the first 12 and the module prints every name in the transcript just above the card), «was / becomes» for a topic, a description or a rename, the message behind a reaction, a pin or a delete (one line of at most 200 characters; of a longer message the card says «shown X of Y characters»), the text, and every other param under «Parameters» (a param over 300 characters shows its head on the card and its whole value in the transcript just above the card) — with the door line saying they run outside the core (`🟡 transitional path: the server does not check the decision, no operation journal`). The card's language follows the profile (`language: en|ru`, default `en`). A card is at most 2,000 characters, the limit of Claude Code's question dialog, by the module's count of the dialog's rule (in it a soft hyphen counts as 8, and an emoji with its selector, such as a heart, counts 9 where its `.length` is 2), and it never drops its door lines. A character that the dialog rewrites and the module does not know can still make Claude Code refuse a card near the limit: then «Claude Code refused to show the approval card», below. A long text shows its head with «shown X of Y characters». A core card shows the `blocks` and the `attachments` of the send in words: rich text, a button with the address a click leads to and what it sends to the app, what stands beside a section, an image by its address. A line under the words names every other field as JSON (all but the fields that only say how Slack draws or names a thing, such as a block's id, and the fields that hold nothing), and a block the card has no words for is its JSON. The module prints whole in the transcript just above the card what a card cuts: the message text; a line cut at 300 characters (a param of either card, the path of an upload, a JSON line of a block or of an attachment); the text of a snippet past 400 characters or 8 lines; the whole card where it had to shorten other lines; every name where the people of a call are more than 12; an edit's prior text past 400 characters; the message behind a delete past 200 characters (the door reads at most 20,000 characters of a message: of a longer one the module prints those, and the card says that the message is longer). It does not print the message behind a reaction or a pin. A core card lists every param of the send that it has no line for under «Parameters» (`unfurl_links`, `parse`, `metadata`, a `post_at` on a plain post and others). Of an upload it shows the path of the file as you named it on disk (on one line), under the name the file is sent under; the text of a snippet (`content`), each line behind two spaces; and each file of `file_uploads` with its path or its snippet and its other fields. `filename`, `title` and `attribution` stand under «Parameters». The card does not open a file: tell the person what a file holds before the call. Where the module cannot print what it cuts or fit the card, no card is shown and the call is denied, **nothing was sent**: «the shortest card the module can build is N characters» → do not shorten the message text, the blocks or the attachments (in that number the text already takes no more than its one line «shown X of Y», and the blocks and the attachments are not in it); if your own declared `checks` (`provenance.checks`) are long, shorten them and call the send again; if anything else is long (the `intention:` line of the ledger file, a recipient or a file name, a new topic, description or name, the people of the call, a quoted message, the prior text of an edit), tell the person and change nothing; «the module would have to print … above the card» → tell the person what is too long and do what the person chooses (the deny names it: the message text, the value of a param (the `content` of a snippet among them: a snippet of more than about 150 lines gets no card), the path of the file, the whole card, the prior text of an edit, the message that a delete points at, or the list of the people of the call; where the prior text of an edit or the message of a delete is too long by itself, no change to the call gets a card, and the deny says so: tell the person that this door cannot show a card for that message; an edit, `chat.update`, cannot be split; a second part is a new send with its own `comm_id`: the same `comm_id` refuses `duplicate_comm_id`); «what the card cuts could not be printed above the card» → ask the person. When the card got no answer: «Claude Code refused to show the approval card» → do not shorten or split the text because of it (the plugin builds the card, not you), and do not make the call again until the person says so: tell the person the reason; «this session has no question tool» → tell the person that the send works from a session in a terminal tab; «the approval dialog was closed (Esc)» or «the approval card got no answer» → ask the person what to do next. Text the person types on the card comes back as the tool error «atlas-slack: edit from the person — «…»» (ru: «правка с карточки») and **nothing was sent**. Read it as the person's instruction before doing anything: an edit → rework the message with it and send again (a new card); a question → answer it, no send; «stop», «later», a different plan → follow it. Never resend the same text.
- Refusals after the decision check and before the intent, with one `auth.test` read: `identity_mismatch` (the token is not the workspace / person / bot the profile names) · `identity_unverified` (Slack gave no usable answer; checked again at the next call) — nothing was sent either way.
- `Error: version_skew` = the hook and the MCP server run different plugin versions (a live session after `/reload-plugins` or an update): nothing was sent; tell the person the session needs a restart.
- `slack_api("_rights")` prints what this host may do right now — capabilities × class × policy. Use it when a refusal surprises you.

## Search modifiers for `search.messages`

Slack search supports these filters in the `query` string:

- `in:channel-name` — within a channel
- `from:username` or `from:<@U123>` — from a user
- `before:2026-04-01` / `after:2026-04-01` / `on:2026-04-01` — date filters
- `"exact phrase"` — exact match
- `has:pin` / `has:link` / `has:file` — content filters
- `is:thread` — threaded messages only
- `-word` — exclude

Combine freely: `"deploy" in:incidents from:@alice after:2026-04-01 -resolved`.

Full Slack method list (use via `slack_api`): https://api.slack.com/methods

## Slack mrkdwn Formatting

When composing Slack messages, use mrkdwn (NOT standard Markdown):

| Format | Syntax | NOT |
|--------|--------|----|
| Bold | `*text*` | ~~**text**~~ |
| Italic | `_text_` | same |
| Link | `<url\|text>` | ~~[text](url)~~ |
| User mention | `<@U123>` | |
| Channel | `<#C123>` | |
| Code | `` `code` `` | same |
| Quote | `> text` | same |

No headers (`##`), no horizontal rules (`---`), no `[text](url)` links.

## Reading the output (contract v1.15)

- **Errors are structural**: a failed Slack call comes back as an MCP tool error (`is_error=true`) with text `Error: <code> — <hint>`. Success text never starts with `Error:`.
- **List responses lead with an args echo**: `» conversations.members channel=C123` — use it to match parallel responses to their calls.
- `conversations.history` / `replies` default to `limit=100` when you pass none; the header shows `next_cursor=...` when more pages exist — also on an empty page (`0 messages on this page next_cursor=…` → keep paginating).
- `search.messages` matches show `in #channel (C…)` and a `permalink:` line — follow them to `conversations.replies` for the full thread.
- `conversations.info` includes unread state when Slack provides it: `last_read: <ts>`, `unread: N (M display)`. DMs render as `Channel: DM with U... (ID: D...)`.
- Messages render as `[timestamp] <user_id>` + text, then any extras the message carries:
  - `↳ [shared message] <author> <permalink>` + quoted text — a forwarded Slack message (full body, nothing truncated)
  - `↳ [attachment] ...` — link unfurls / legacy bot attachments
  - `📎 file F0XXXX: name (type, size)` — file stub; fetch the bytes with `slack_download(file_id)`

Use the timestamp directly as `ts`/`timestamp` for `reactions.add`, `pins.add`, `chat.update`, `chat.delete`.
