---
title: atlas-slack — Output Contract
status: locked
version: 1.15
created: 2026-04-30
locked: 2026-04-30
updated: 2026-11-05
owner: Dmitry Kushnikov
---

# atlas-slack — Output Contract

## Changelog

- **v1.19 (unreleased)** — **the people of a group DM, and names in the approval prompt** (§15). In the prompt of a core send into a group DM the target names the members that Slack returns for that prompt (`conversations.members`), not the call's `provenance.target.users`; where the declared list does not match the members by user id the target carries notes in square brackets and ends with `(unresolved)`. The technical line carries `members read` or `members differ` after the policy, `checks waived` and `prior json`. A target that the door could not name whole carries `(unresolved)`: now also the person of a DM, the viewer of an ephemeral and a member of a group DM. A chat that the profile names itself, whose kind the door could not read, carries `(kind not read)`. Inside the sentence a name holds no ordinary space (each run of whitespace is one no-break space), no arrow and no paperclip; a value of the caller that cannot be resolved is printed only where it is one token, else it reads `(not an id)`. The approval card (mod) lists every param of a core send that it has no line for under «Parameters», and shows what an upload holds: the path of the file, the text of a snippet, the files of `file_uploads` (KNOWN_ISSUES CARD-004, CARD-006).
- **v1.18 (unreleased)** — **the whole prior text of an edit and the whole message of a delete, for the card** (§15). The approval prompt of a `chat.update` carries one more line, directly above its `was:` line: `prior: {json}`, the prior text as the door read it, for the approval card's print above the card. The technical line of such a prompt carries the token `prior json` right after the policy (and after `checks waived`). The `was:` line is unchanged. In the `facts:` line of a transitional ask, `msg` gains `len` (where its one line is a cut), `full` (for every `chat.delete` of a message with a text) and `truncated`, and the door looks up at most 100 people (12 before). The approval card (mod) shows the `blocks` and the `attachments` of a core send in words, and prints above the card what its head cuts: the people past 12, the prior text past 400 characters, the message behind a delete past 200. In every core prompt each line of the message text below the sentence now starts with two spaces, and a value of the caller on one of the gate's own lines (a declared check, a param key, a name, a file name, a time that is no number) stands on one line: the lines that start at the first column are the gate's own (KNOWN_ISSUES CARD-005). A text is quoted inside the sentence only where it has no line break of any kind. Tool output: no change.
- **v1.17 (unreleased)** — **a decision in a transitional ask; the voice flag; the compact card's door line** (§15). The PreToolUse hook now answers a transitional ask with `updatedInput`: the call as it came, plus `provenance.decision = {t, p, v}`. The token is one-time and bound to the method, the params (without `_raw`), the voice and the profile. It serves the approval card's mark and the PermissionRequest hook's answer under an organization's policy tier, and nothing else: on the transitional path the server reads no provenance, checks no decision and journals no `ops` row. In a transitional ask a `provenance.decision` that the caller wrote never stays in the call: the hook replaces it or takes it out (the gate's own error asks rewrite nothing). New hook refusal: `invalid_arguments` for a `slack_api` call whose `as_bot` is not a JSON boolean, reads included (§10b). The compact card's door line reads `🟡 transitional path: the server does not check the decision, no operation journal`. Core sends: no change.
- **v1.16 (unreleased)** — **the compact card's facts** (§15). The reason of a transitional ask ends with a line `facts: {json}`: names for the user and channel ids in the call, the channel's topic, description or name before `conversations.setTopic` / `setPurpose` / `rename`, the author and one line of the message behind a reaction, a pin or a delete. The gate's sentence above it is folded into one line. A `lang:` line (v1.10) now sits above the facts line, not last. The approval card (mod) of a transitional write shows names in place of ids, «was / becomes», the message, and every param it has no line for. Core sends: no change.
- **v1.15 (2026-11-05, plugin 0.8.2)** — **exempt recipients** (§15). A context policy may list recipients with no human reader (`required_checks_exempt: [D…, U…]`, `docs/policy-schema.md` § Required checks). A core send whose every recipient (the channel plus `provenance.target.users`) is on the list skips the required checks, so no `check_missing`. The approval prompt's technical line then carries `checks waived` right after the policy: `class <cls> · policy <version> · checks waived · …`. The card reads it only in that position, so neither a message text nor a `comm_id` can forge it, and shows `🧾 checks 🟡 waived by policy (no human reader)` on the door line. `_rights` (and `doctor`) add the line `exempt recipients (every recipient of the send on this list): <ids>` under the required checks, so only when the policy requires a check.
- **v1.14 (2026-11-05, plugin 0.8.1)** — **the cc on a thread reply, and on an edit** (§9). A bot-voice reply in a thread (`thread_ts`) carries the cc only while the person does not follow the thread: the door's journal (an earlier cc of ours in the thread) or one read of the parent (`conversations.replies`, `limit: 1`: the person wrote it, is in `reply_users`, or is mentioned in it) says they follow → no cc; a parent that cannot be read → the cc goes. `chat.update` keeps what the original had: the cc iff the prior message mentioned the person (`provenance.prior.mentions`, new); a prior that could not be read → the base rule. `files.uploadV2` / `files.completeUploadExternal` with `thread_ts`: the thread rule; a /me never is a thread reply. `channels` on `files.completeUploadExternal` counts as an addressed conversation. Top-level sends unchanged.
- **v1.13 (2026-11-05, plugin 0.8.0)** — **the marks come from the profile** (§9). The person-voice footer reads `:blue_heart: Sent via <@bot_user_id>` — the profile's `attribution_label` between the emoji and the mention (default `Sent via`; `""` = the mention alone), the same text in the context block and in the text suffix. Bot-voice message sends to others end with `cc <@person_user_id>` when the profile sets `cc_person: true` (`cc_label`, default `cc`): a text suffix on plain `text`, a trailing `section` block when the send carries `blocks`, a suffix on an upload's `initial_comment` and on a /me message; never in the person's own conversations (their bot DM, their user id), on `chat.postEphemeral`, on a stream, or when the text or blocks already mention the person; a bot `chat.update` re-applies it (one cc, not two). New profile keys `attribution_label` · `cc_person` · `cc_label`; `python3 -m atlas_slack init --set KEY=VALUE` writes them; `doctor` prints a `marks:` line. No new error code: `cc_person: true` without `person_user_id` is `profile_invalid`.
- **v1.12 (2026-11-05, plugin 0.7.3)** — **`check_missing`: checks a context policy requires.** A policy may name, per sender class, the checks a core send of that class to others must carry (`required_checks: {A: [cicero]}`, `docs/policy-schema.md` § Required checks; a send to the person — their bot DM or their user id — is exempt). A check is satisfied when `provenance.checks.<name>` is `true`; a non-empty string that is not one of `false`, `no`, `none`, `null`, `0`, `fail`, `failed`, `skip`, `skipped`, `n/a` (compared trimmed, in any case); or a non-empty object or list. That list is exhaustive: nothing else counts — numbers, `false`, `null`, an empty string, object or list do not; the door does not judge the content (A2): a declaration with no check behind it is the caller's false claim, tamper-evident through the journal — `provenance.checks` is stored on the op row of every send; `cicero` also by the door's own ledger lookup of `provenance.comm_id` when the card would read the plain `✅ Cicero audit` (audit `pass`, not dropped, and the text being sent equals the last `## Draft`; the «not compared» ✅ of a blocks-only or text-less send does not count). Otherwise the verdict refuses **`check_missing`** where `recipient_denied` refuses — before any human decision is asked, on the hook and on the server alike (a valid approval does not override it, invariant iii), no Slack call, a `calls` row `status=refused`. The refusal carries detail fields in the v1.11 shape: `needed` (the unsatisfied names, in the policy's order) and `provided` (the satisfied names — declared, or `cicero` from the ledger — sorted, only keys matching the check-name rule, at most 12): `Error: check_missing — needed: cicero · provided: recipient — policy <version> requires check(s) cicero for class A to others — <hint>` (§10b); a field with no names is not shown. The same fields reach the hook's deny (`atlas-slack refused — check_missing: needed: … — <message>`), the library face (`DoorResult.error` = `check_missing (refused) — <fields>`; other refusals keep `error` empty), and the verdict JSON (`details: {needed: […], provided: […]}`, gate CLI). Hint catalogue: `check_missing` (§10). `_rights` lists the policy's required checks. **`init --policy-path PATH [--pin | --no-pin]`** attaches a policy to an existing profile without tokens or network: the file is loaded and validated by the door's loader first (missing, invalid, or a pin that no longer matches without `--pin` → non-zero exit, nothing written); it writes `policy_path` as given (`~` allowed) and, with `--pin`, `policy_sha256`; `--no-pin` removes the pin (also on the profile's own policy file when that file is broken — the recovery path); no other key is written (the replaced lines become plain `key: value` lines; an unusual layout is rewritten as a whole and the command says so; a symlinked profile is written through). It prints one line, `policy: <version> sha256 <12 hex> pinned|unpinned <path>`. `doctor` prints the same line with the path expanded and `· valid`, or `policy: ✗ invalid — <loader error>`, and its `fix-policy` line names the re-pin command for a stale pin.
- **v1.11 (2026-11-02, plugin 0.7.2)** — **Slack's detail fields travel with the error.** An `ok: false` answer that carries `needed` / `provided` (Slack puts them beside `missing_scope`: the scope or scopes the method wants, comma-separated as Slack sends them — Slack does not document what several mean — and the scopes the token has) renders them as facts between the code and the hint: `Error: missing_scope — needed: todos:read · provided: identify, channels:history, … — <hint>` (§10, `formatters.error_fields`). On every face of the door: the generic `slack_api` path (the `SlackApiError` the WebClient raises and a plain `ok: false` dict), the six core sends (`Error: <code> — <fields> — <hint> — journal: op <op_id> error`; `core.SendFailed.fields`), `slack_download`'s `files.info` read, and the library face, where `DoorResult.error` reads `<code> (error) — <fields>` (a failed send has no `data`). A caller's own `detail` still replaces the hint, never the fields. The `missing_scope` hint now says what to do (add the scope for the voice under OAuth & Permissions, reinstall, update the token) instead of pointing at `auth.test` for the granted scopes — the answer itself names them now. Before, the door dropped both fields and the scope name behind `todos.list` had to be guessed (2026-11-02).
- **v1.10 (2026-10-31, plugin 0.7.0)** — **identity at connect**: before the first write under each token in a process (after policy and the decision check, before the intent; transitional writes too, reads not) the door asks `auth.test` once and compares the answer with the profile; refusals `identity_mismatch` / `identity_unverified` (§10b), no Slack write and no op row. `python3 -m atlas_slack init` writes the profile from the tokens; `python3 -m atlas_slack doctor` prints both tokens against the profile and the rights table. Deny texts of the approval card name no person; the card defaults to English when the profile sets no language, and a transitional ask's reason ends with `lang: <ru>` for a non-default profile language (the card strips that line). The card lists a missing ledger audit only when the gate printed a ledger line. The two refusals carry their next step in the message (mismatch → fix the profile or token and restart; unverified → the check runs again at the next call); `not_in_channel` names no bot.
- **v1.9 (2026-10-31, plugin 0.6.0)** — **slice 2, part 2: the six message sends (`chat.postMessage`, `chat.scheduleMessage`, `chat.update`, `chat.postEphemeral`, `chat.meMessage`, `files.uploadV2`) run through the door core** — `chat.update`, `files.uploadV2`, `chat.postEphemeral`, `chat.meMessage` join `chat.postMessage` / `chat.scheduleMessage` (same policy, provenance, one-time decision, write-ahead journal). Row-1 writes that are not message sends (`files.completeUploadExternal`, canvases, streams, `chat.unfurl`, `reminders.add`, `views.publish`, topic/purpose/rename) stay transitional. A policy that sets `mode: auto` for class C2 in the person's bot DM now auto-allows all six core methods there (it allowed `chat.postMessage` before). **`chat.update`**: `ts` is bound (any other `ts` after approval → `decision_mismatch`); an edit without a caller `comm_id` inherits the post's `comm_id` from the journal row behind `ts` and carries `parent_op_id` (live check 31.10 — the agent omitted it and a second comm was minted); `parent_op_id` always points at the **post** (the write that created the message), never at an earlier edit — a star, not a chain: the link edit → post is one lookup, the order of edits is their `intent_at` under the same `comm_id`, and each edit's own «was» sits on its row (`provenance.prior`); the door reads the message first — its prior text is journalled on the op row (`provenance.prior`, «was → becomes») and shown in the prompt as `was: …`; the original's author must be the voice behind the token (`author_mismatch`, A3: edits inherit the original's voice); an edit carries the original's `comm_id` without `resend` (a new version of the same communication, not a duplicate). **`files.uploadV2`**: the file bytes are bound by sha256 (`provenance.file_sha256`; a file rewritten after approval → `decision_mismatch`); `attribution: "block"` (person voice) is back as a **composite op** — the upload, then the comment as a separate attributed `chat.postMessage` with `<permalink|title>` as a child op `<op>.c1` (`parent_op_id`) under the same decision; the result carries `comment: op … ok ts=…`, `⚠ comment_not_posted … Do not upload again` when Slack refused the child, or `⚠ comment_outcome_unknown … run _reconcile first` when the child's outcome is ambiguous (the file IS in Slack either way). `channels` (string or list) is refused — one `channel`. **`chat.postEphemeral`**: `user` is a bound recipient (deny lists apply); shape §4.1b. **`chat.meMessage`**: text suffix attribution, `Done ✓` + the journal line. **Bot-voice `chat.postMessage` carries `{op_id, comm_id}` in Slack message metadata** (`event_type: atlas_slack_op`, unless the caller set `metadata`; never update — it would overwrite the original's handle; never scheduleMessage — Slack does not post scheduled messages with metadata, Codex addendum A1). **Reconciliation**: `slack_api("_reconcile")` (also `python3 -m atlas_slack.gate --reconcile`, `Door.call("_reconcile")`) resolves every `unknown` op against Slack by reading — metadata or text + author in the channel window, the message at `ts` for an update, the scheduled list, `files.list` for uploads; ephemeral is unobservable → `error reconciled_unobservable`; not found after the window → `error reconciled_absent`; too early → stays `unknown`. A `comm_id` with an `unknown` op refuses **`reconcile_required`** even with `resend: true`; a send **without** `comm_id` of the same method, text, channel, thread and `post_at` while an `unknown` (or still `pending` — in flight, or a process that died less than 10 min ago: the text says wait, then `_reconcile`) row of it exists refuses the same (the blind-repeat guard for jobs); `_reconcile` first turns stale `pending` rows into `unknown` (§10b). Caller `blocks` over the section cap refuse `invalid_blocks` before any prompt. New codes: `author_mismatch`, `file_mismatch`, `reconcile_required`; `composite_not_in_slice` retired. The approval card (mod) shows «Было / Станет» for an edit, the file for an upload, the one viewer for an ephemeral. **Codex implementation review (31.10), acted on in the same release:** a write is **one HTTP attempt** — the core's client has no SDK retry handler (the SDK's default repeated a request Slack may already have accepted); Slack's `internal_error` / `fatal_error` are **`unknown`**, not `error` (Slack: the request may have partially completed) — the comm then refuses `reconcile_required`; a `Door` built by name re-reads its profile before every call (`freeze: true` stops the next write of a running job); the decision row carries the hook's version, so `version_skew` also holds on the `decision_fallback` path; the card renders Block Kit `blocks` (header / section / context / divider / image; other block types are named as not rendered) and takes the bot's and sender's names from the gate; the ledger line reads «не сверен» when caller `blocks` are present (the recipient reads the blocks, not `text`).
- **v1.8 (2026-10-31, plugin 0.5.4)** — `version_skew`: the hook stamps its code version into the wire decision (`decision.v`); a server of another version refuses before any call (§10b). The scheduled-message result line carries `scheduled_message_id` and `post_at` (v1.7 follow-up).
- **v1.7 (2026-10-31, plugin 0.5.3)** — **`chat.scheduleMessage` runs through the door core** (slice 2, part 1): same policy, provenance, one-time decision and write-ahead journal as `chat.postMessage`; `post_at` is bound into the decision (`scheduled_for`), the op's outcome id is `scheduled_message_id`, the prompt's target reads ` · отложено на <dd.mm hh:mm>` / ` · scheduled for …`, and the verdict warns that the message leaves at `post_at` without a fresh look (migration rule A12.15, until Reception). New codes `schedule_in_past`, `schedule_too_far`, `schedule_mismatch` (§10b). The approval card shows the time in its first line.
- **v1.6 (2026-10-31, plugin 0.5.2)** — the approval prompt carries the ledger behind `comm_id` when a ledger dir is set: `ledger: ✅ аудит Cicero <date> · <file>` (only when `audit: pass` **and** the text being sent equals the file's last `## Draft vN` section) / `✅ … (текст в blocks — не сверен)` / `⚠ аудит … был для другого текста` / `⚠ аудит, но в ledger нет текста (## Draft)` / `☑ аудит пропущен` (`audit: skip`) / `⚠ аудит: <other value>` / `⚠ аудита нет` / `⚠ не найден` / `⚠ помечен dropped` / `⚠ папка ledger недоступна` / `⚠ не прочитан`, and `intention: …` (§15). The card reads these lines from just above the technical line, so message text cannot forge them; `comm_id` is one printable line (`provenance_invalid` otherwise). Read from the file's frontmatter (`audit:`, `audit_at:`, `intention:`, `status:`) and its last draft section, never judged, never a refusal. Profile field `ledger_dir` (a path list), env `ATLAS_SLACK_LEDGER_DIR`.
- **v1.5 (2026-10-31, plugin 0.5.1)** — after three days of 0.5.0 in production. **Result line** after a core send carries the communication: `journal: op <op_id> ok · comm <comm_id>`, with ` (minted by the door — record it in the ledger)` when the caller passed none (§4.1). **`comm_id` is minted by the door** (`YYYYMMDD-<4 hex>` from OS entropy, journal-unique) when provenance has none; the op row carries `comm_id_source: door` (§15). **`cls` is derived from `as_bot`** when provenance omits it, so `{"comm_id": …}` alone is valid provenance (§15). **Decision window 30 minutes** (was 10): `decision_expired` text now states the age, the window, that nothing was sent, and that the same call again yields a fresh prompt (§10b). **Hook-side refusals are journaled** as `calls` rows with `caller=hook` (§10b). `canvases.getContent` registered as a read. **`slack_api("_comm_id")`** mints a ledger id locally. **`comm_id_required`** for `prepared-as-human` (§10b). Unconsumed decisions pruned after 24 h (was 1 h), so a late approval reads `decision_expired`, not `decision_unknown`.
- **v1.4 (2026-10-28, branch `feat/v2-core`, not installed)** — first slice of Architecture v2. **`chat.postMessage` runs through the door core** (policy → provenance → one-time human decision → write-ahead journal → Slack); every other write is on the labelled *transitional* path (0.4.0 behaviour + verdict refusals). New optional tool parameter **`provenance`** (§15). New **result line** after a core send: `journal: op <op_id> ok` (§4.1). New pseudo-method **`slack_api("_rights")`** — the current rights table, no Slack call (§15). **Verdict text** in the approval prompt: class, voice, recipient, policy row/mode, declared checks, text preview, op hash (§15). **New error codes** (§10b): refusals before any Slack call (`frozen`, `policy_invalid`, `profile_invalid`/`profile_missing`, `journal_unavailable`, `identity_override`, `no_decision`, `decision_mismatch`, `decision_already_used`, `decision_expired`, `decision_unknown`, `duplicate_comm_id`, `duplicate_op_id`, `ttl_expired`, `ttl_required`, `prepared_at_future`, `not_enabled_by_policy`, `recipient_denied`, `voice_mismatch`, `target_mismatch`, `provenance_invalid`, `user_token_in_process`, `no_notary`, `attribution_unavailable`, `token_unavailable`, `method_refused`) and **`outcome_unknown`** after an ambiguous transport failure. **FMT-007** — `search.messages` matches render `in #<name> (<id>)` and a `permalink:` line (§4.2). **FMT-008** — an empty page with a cursor renders `0 <items> on this page next_cursor=<c> — more remain; continue with this cursor.` instead of `No <items> found.` (§4.2, §4.4, §4.7, §4.9, §4.12). **GATE-002** — `username` / `icon_emoji` / `icon_url` on any write refuse `identity_override`. §9 — the attributed bot id comes from the profile (`bot_user_id`), no workspace default in code.
- **v1.3 (2026-10-22)** — UPL-002 (issue #4): **`files.uploadV2` is live** — the gateway maps it to slack_sdk `files_upload_v2` (getUploadURLExternal → PUT → completeUploadExternal run by the SDK); before, it returned `unknown_method` and uploads from agent sessions needed a hand-rolled HTTP PUT outside the plugin. Pre-flight: `channel` string (a string in `channels` is refused — UPL-001), `file` absolute and existing, `content`/`file_uploads` passed through. §9 — attribution on `initial_comment` as a text suffix (as `completeUploadExternal`); `attribution: "block"` posts the comment separately with the context block and `<permalink|title>`. Render unchanged (§4.8/§4.9) plus a `comment: posted ts=…` line in block mode. Gate: `files.uploadV2` asks, like every write. **Same day, an ask after the live checks:** **bot auto-split** — `as_bot=True` on `chat.postMessage`/`update`/`scheduleMessage` with `text` > 3000 chars and no caller `blocks` gets the §9 section split (no context block); `text` kept as the fallback. **`_raw` flag** — `"_raw": true` in params is stripped before the call and the response is rendered as §4.16 JSON with no args-echo (delivery checks: the `blocks` of a sent message). **Transcription in §4.8** — `files.info` renders `transcription: <status> (<locale>) — "<preview ≤160>…"` and `vtt: available — slack_download(id, vtt=True)` when Slack has transcribed the media; `slack_download(…, vtt=True)` fetches the WebVTT (`no_transcript` when there is none).
- **v1.2 (2026-09-01)** — v1.2 build plan (Slack-stack audit): **structural errors** — Slack failures (ok:false / SlackApiError / exceptions) raise `ToolError`, so the MCP result carries `is_error=true`; error text (`Error: <code> — <hint>`) unchanged, and the Slack error code is now extracted from `SlackApiError` so the §10 hint catalogue fires on live calls (§10). **Unread state** — §4.3 renders `last_read` / `unread` (was whitelisted away); DMs render `Channel: DM with <user>` instead of `#?`. **Default limit** — `conversations.history`/`replies` get `limit=100` injected when the caller passes none. **Args echo** — list shapes lead with `» <method> <k=v ...>` echoing the caller's request args (§8). **Blocks pre-validation** — caller-supplied section blocks >3000 chars are refused pre-flight with block index + hint instead of an API 400 (§10). **Tool surface** — the 13 convenience wrappers removed; surface is `slack_api` + `slack_download`.
- **v1.1 (2026-08-21)** — minor, additive (issues #1/#3): §4.2b message extras — attachments (message shares, unfurls) and file stubs render in message lists and pins; `search.messages` nested `{"messages": {"matches": [...]}}` shape unwrapped (was erroring — FMT-003); §9 — streaming methods bot-only (pre-flight refusal under user token) + auto-split of >3000-char text into multiple section blocks on attribution wrap; §10 — `invalid_blocks` hint.
- **v1.0 (2026-04-30)** — locked with the owner.

What `slack_api(method, params, as_bot=...)` and `slack_download` return as text (v1.2 removed the typed convenience wrappers). The contract LLM consumers can rely on, and the contract `formatters.py` must implement.

> [!info] How to read this doc
> §2 is the orienting "why". §3 is the field taxonomy. §4 is the per-shape registry — that's the actual contract. §§5–10 are policy details (routing, truncation, lists, metadata, attribution, errors). §11 is out-of-scope. §12 is the locked decisions. Appendices give context.

## 1. TL;DR — what changes vs current

> [!decision] What you're accepting
> - Move from fallthrough-by-key to dispatch-by-shape with explicit field contract per shape.
> - Distinguish five field categories: **identifier**, **label**, **payload**, **metadata**, **routing** — each with own truncation rule.
> - List size cap becomes per-shape (was uniform 50). Messages 200, channels 100, users 50, pins/items 50, files 20, reminders uncapped.
> - `response_metadata.next_cursor` is no longer dropped — always echoed when non-empty.
> - `permalink`, `topic`, `purpose`, `num_members`, full `users.profile.get` fields are preserved (currently lost).
> - Errors get optional hints for common cases (e.g. `channel_not_found` → suggest `conversations.open`).

> [!implementation] What gets built
> A formatter dispatch table keyed by `method` (with shape inferred from response when method-specific contract is absent). One handler function per shape. Shape contracts live as constants — easy to read and test in isolation. ~3 days work including tests.

## 2. Principles

1. **The text output is the API surface.** LLM reads it. Spec the output, not the internal call.
2. **Field categories drive truncation, not shapes.** A name is a name in any shape; a body is a body in any shape. Truncation rules attach to category.
3. **Never silently lose payload.** Labels may truncate (visible `...` suffix); payload (body text, descriptions) never truncates.
4. **Always pass cursor.** Pagination control flow is the caller's job — formatter must surface it.
5. **Hints over raw errors.** When a known-recoverable error returns, suggest the recovery path (one line, no narration).
6. **Code reuse is not a contract.** Two methods sharing a key (`messages`) don't share semantics — split when they diverge.

## 3. Field categories

| Category | Definition | Examples | Truncation rule |
|----------|------------|----------|----------------|
| **identifier** | Opaque ID; meaningful only as a handle | channel ID, user ID, file ID, ts, thread_ts | **Never** |
| **label** | Short human-readable name | channel name, user real_name, file title, usergroup handle | Cap **200 chars**, suffix `...` |
| **payload** | Actual content carried by the response | message text, channel topic/purpose, file content | **Never** truncate. |
| **metadata** | Side info about the entity | ts, user, edited, num_members, reaction counts, file size | **Never** truncate; some fields conditionally included per shape (§4) |
| **routing** | Pagination & system signals | next_cursor, warnings, rate-limit hints | Always shown when present |

## 4. Shape registry

The contract: which fields each shape preserves, in which order. Output format is human-readable text, not JSON. Order matters — first field is the most-likely-needed.

### 4.1 Single message (`chat.postMessage`, `chat.update`, `chat.scheduleMessage` responses)

```
Message (ts=<ts>) <thread_ts=<thread_ts>>?:
<text>
<channel: <channel_id>>?
journal: op <op_id> ok · comm <comm_id>   ← v1.4/1.5, every core send (v1.9: postMessage, scheduleMessage, update, postEphemeral, meMessage, uploadV2); " (minted by the door — record it in the ledger)" when the caller passed no comm_id
<was: <prior text, one line ≤ 200>>?       ← v1.9, chat.update only: what the message said before the edit
```

Preserved: `ts`, `text` (full), `thread_ts` (if present), `channel` (echo).
Dropped: `bot_profile`, `app_id`, `team`, internals.

#### 4.1b Ephemeral message (`chat.postEphemeral`, v1.9)

```
Ephemeral message (message_ts=<message_ts>) — visible to one user only, not in history
journal: op <op_id> ok · comm <comm_id>
```

Slack returns only `message_ts`; the viewer and the text are the caller's. An ephemeral is never in history, so an `unknown` outcome cannot be reconciled against Slack (§10b).

### 4.2 Message list (`conversations.history`, `conversations.replies`, `search.messages`)

```
N messages: <next_cursor=<cursor>>?
  [<ts>] <<user>> <in #<name> (<channel_id>)>? <thread_ts=<thread_ts>>? <replies=N>? <👍3 ❤️1>?
  <text — full, no cap>
  <permalink: <url>>?

  [<ts>] ...
  ... and N more
```

Preserved per item: `ts`, `user`, `text` (full), `thread_ts` (if reply), reactions.
- **Reactions** rendered as visual aggregate `👍3 ❤️1 🎉2` (emoji char + count, space-separated). Omitted entirely when no reactions.
- **`thread_ts` shown only when message is a reply** (`thread_ts` present and `!= ts`). For thread parents, `reply_count` field signals thread existence — shown as `replies=N` instead.
- List cap: **200 messages**. Slack's natural max is 1000 per call.
- Cursor: passed through in header only when non-empty. **v1.4 (FMT-008):** an empty page with a non-empty cursor renders `0 messages on this page next_cursor=<c> — more remain; continue with this cursor.`; `No messages found.` only when there is no cursor. Same rule for channel, member, user, file and pin lists.
- **v1.4 (FMT-007):** a message that carries its channel (search matches: `channel: {id, name}`) renders `in #<name> (<id>)` first in the meta (DM/MPIM: no `#`), and its `permalink` on its own line after the text — the path from a hit to `conversations.replies`.

> Search results note: Slack's `search.messages` returns highlighted/truncated `text` server-side. Formatter preserves verbatim — caller should follow up with `conversations.replies(channel, ts)` if full body needed. This is documented in §5 of SKILL.md.
> The nested response shape `{"messages": {"total": N, "matches": [...]}}` is unwrapped to the match list before rendering (v1.1, FMT-003).

### 4.2b Message extras — attachments & file stubs (v1.1)

Messages carrying `attachments[]` (message shares, link unfurls, legacy bot attachments) or `files[]` render them under the text line. Applies to §4.2 message lists and §4.12 pins (which embed messages).

```
  ↳ [shared message|attachment] <<author>>? <title>? <link>?
    <attachment text — payload class, never truncated>
    — <footer>, <date>?
  📎 file <id>: <name> (<filetype>, <size>)?
```

- Kind marker: `[shared message]` when `is_msg_unfurl` is set, else `[attachment]`.
- Author = `author_name || author_subname || service_name` (label class); link = `title_link || from_url`.
- Attachment `text` (fallback field: `fallback`) is **payload class** — full, never truncated (principle #3; a message share carries the entire quoted message here — see FMT-002).
- File lines are **stubs**: id first — bytes come via `slack_download(file_id)`; the JSON API never serves file content.
- Render caps per message: **5 attachments, 10 files**; overflow → `... and N more attachments|files`. Caps bound pathological bot messages, not real usage.

### 4.3 Channel info (`conversations.info`, `conversations.create`)

```
Channel: #<name> (ID: <id>) <private>? <archived>? <general>?
  members: <num_members>
  topic: <topic.value>
  purpose: <purpose.value>
  last_read: <ts>
  unread: <unread_count> (<unread_count_display> display)?
  created: <YYYY-MM-DD>
```

`<general>?` — emitted as the literal token `general` in the header line when `is_general=true`. Acts as a "tread carefully" signal for posts; everyone sees this channel.

**DM header (v1.2):** when `is_im=true` (no `name`), the header is `Channel: DM with <user> (ID: <id>)` — was `#? (ID: D...)`.

**Unread state (v1.2):** `last_read`, `unread_count`, `unread_count_display` render when Slack returns them (membership-dependent). `unread: 0` is shown — "all read" is information, not absence; the display variant is appended only when it differs. Previously whitelisted away, which made "what's unread?" unanswerable through the tool (incident 2026-09-01).

Preserved: `id`, `name`, `is_private`, `is_archived`, `is_general` (when true), `is_im`+`user` (DM header), `num_members`, `topic.value`, `purpose.value`, `last_read`, `unread_count`, `unread_count_display`, `created`.
`topic`/`purpose`: full, no cap.
Dropped: `latest`, `parent_conversation`, `pending_shared`, locale.

### 4.4 Channel list (`conversations.list`)

```
N channels: <next_cursor: <cursor>>?
  C0XXXXXXX  #channel-name           private? archived? (<num_members>)
  ...
```

Preserved per item: `id`, `name`, `is_private`, `is_archived`, `num_members`.
List cap: **100**.

### 4.5 User info (`users.info`, `users.profile.get`)

```
User: <real_name> (ID: <id>) <bot>? <deleted>?
  display_name: <profile.display_name>
  email: <profile.email>
  title: <profile.title>
  tz: <tz>
  status: <status_emoji> <status_text>
  image: <profile.image_72>
```

Preserved: `id`, `real_name`, `display_name`, `email`, `title`, `tz`, `is_bot`, `deleted`, status fields, image url.
Dropped: phone, color, locale, two_factor settings.

### 4.6 User profile set (`users.profile.set`)

```
Profile updated: <status_emoji> <status_text>
```

Returns the diff — only updated fields. Same shape as current behavior.

### 4.7 User list (`users.list`)

```
N users: <next_cursor: <cursor>>?
  U0XXXXXXX  <real_name> <<email>>
  ...
```

List cap: **50**.

### 4.8 File (single — `files.info`)

```
File: <name> (ID: <id>)
  permalink: <permalink>
  type: <filetype>, size: <size_human>
  title: <title>
  created: <YYYY-MM-DD>
```

`permalink` is **first** after name — most common need post-upload. Transcription (v1.3): when `transcription.status` is not `none`, one line `transcription: <status> (<locale>) — "<preview, ≤160 chars>…"`, and `vtt: available — slack_download('<id>', vtt=True)` when the `vtt` URL is present (Slack transcribes clips and uploaded video asynchronously; uploaded mp4s had `complete`/`en-US` live on 2026-10-22, three native clips had `none`).

### 4.9 File list (`files.list`, `files.uploadV2` result)

```
N files: <next_cursor: <cursor>>?
  F0XXXXXXX  <name>  <permalink>
  ...
```

List cap: **20**.

### 4.10 Reminder (`reminders.add`, `reminders.info`)

```
Reminder (ID: <id>): <text>
  time: <ISO datetime>
  recurring: <true/false>
  complete: <true/false>
```

### 4.11 Usergroup (`usergroups.create`, `usergroups.users.update`)

```
Usergroup @<handle> (ID: <id>): <name>
  users: <count> members
  created: <YYYY-MM-DD>
```

For `usergroups.list`: list shape with `id`, `handle`, `name`, user count.

### 4.12 Pin / Star list (`pins.list`, `stars.list`)

```
N pins: <next_cursor: <cursor>>?
  [<ts>] <<user>> in #<channel_name>
  <text — full>
  ...
```

List cap: **50**.

### 4.13 Permalink (`chat.getPermalink`)

```
Permalink: <permalink>
  channel: <channel>, ts: <ts>
```

### 4.14 Auth / team (`auth.test`, `team.info`)

```
Auth: <user>@<team> (user_id=<id>, team_id=<id>)
  url: <url>
```

### 4.15 Reactions (`reactions.add`, `pins.add`, etc — empty success)

```
Done ✓
```

### 4.16 Unknown shape — JSON fallback

```
<pretty JSON, indent=2, ensure_ascii=False>
```

Last resort. Stable behavior: never raise, never truncate, just dump. Also the explicit path (v1.3): `"_raw": true` in the caller's params routes any method's response here (the cleaned dict — `ok`/`response_metadata` stripped, cursor as `_next_cursor`), without the args-echo line — the only way to inspect fields the shapes drop (`blocks`, `metadata`, …). Reserved flag, stripped before the API call; use with `limit: 1`.

If JSON fallback hits a method that returns a large response (e.g. an unrecognized list endpoint), the right fix is to **add the shape to the registry**, not to truncate. JSON fallback is intentionally permissive — its output size signals a missing shape entry.

## 5. Method → shape routing

Explicit table for ambiguity-prone methods. For unlisted methods, formatter infers from response keys per §4.16.

| Method | Shape |
|--------|-------|
| `chat.postMessage`, `chat.update`, `chat.scheduleMessage` | 4.1 |
| `chat.postEphemeral` | 4.1b |
| `conversations.history`, `conversations.replies` | 4.2 |
| `search.messages` | 4.2 (with note on Slack-side truncation) |
| `conversations.info`, `conversations.create`, `conversations.open` | 4.3 |
| `conversations.list`, `conversations.members` | 4.4 |
| `users.info`, `users.profile.get` | 4.5 |
| `users.profile.set` | 4.6 |
| `users.list` | 4.7 |
| `files.info`, `files.uploadV2` (single file) | 4.8 |
| `files.list`, `files.uploadV2` (multi) | 4.9 |
| `reminders.add`, `reminders.info` | 4.10 |
| `reminders.list` | list of 4.10 |
| `usergroups.create`, `usergroups.users.update` | 4.11 |
| `usergroups.list` | list of 4.11 |
| `pins.list`, `stars.list` | 4.12 |
| `chat.getPermalink` | 4.13 |
| `auth.test`, `team.info` | 4.14 |
| `reactions.add`, `reactions.remove`, `pins.add`, `pins.remove`, `stars.add`, `stars.remove`, `dnd.setSnooze`, `dnd.endSnooze`, `bookmarks.add`, `conversations.archive`, `conversations.invite`, `chat.delete` | 4.15 |

## 6. Truncation policy (cross-shape)

| Field type | Cap | Suffix |
|-----------|-----|--------|
| Identifier | none | — |
| Label (name, title, handle, real_name) | 200 chars | `...` |
| Body text (message text, file content) | none | — |
| Description (topic.value, purpose.value, file title, channel description) | none | — |
| Email, URL, permalink | none | — |
| Reaction aggregate string | 200 chars total | `...` |

Rule of thumb: when a field is the **reason the call was made**, no cap. When it's accessory metadata, cap 200/2000 by length class.

## 7. List size caps

| Shape | Cap | Rationale |
|-------|-----|-----------|
| Messages | **200** | Threads regularly exceed 50; 200 covers ~95% of real threads |
| Channels | **100** | Channel pickers; rare to need more for inspection |
| Users | **50** | Same — mostly used to find a user, not enumerate |
| Files | **20** | Most upload responses are single-file; 20 covers batch uploads |
| Pins, stars, items | **50** | Inbox-shaped lists |
| Reminders | **none** | Personal reminders rarely number more than ~30 |

When list exceeds cap: append `... and N more` as the last line. The cursor (if present) lives in the header line as `next_cursor=<cursor>` — not duplicated in footer.

## 8. Metadata pass-through

- **`response_metadata.next_cursor`**: appended as `next_cursor=<cursor>` in the **list-shape header line only** (one location, not duplicated in footer). Omitted when empty.
- **Slack `warning` field** (deprecation, missing optional scope): prefixed as a single `⚠️ <warning>` line **before everything else** in the output, including before shape header. Only one warning line per response, joined by `; ` if multiple.
- **Rate-limit hints (`Retry-After`)**: Slack SDK raises `SlackApiError` on 429; caught in gateway, returned as `format_error("rate_limit", retry_after_str)`.
- **Args echo (v1.2)** — list shapes only. List bodies don't self-identify (`12 members:` — of which channel?), so parallel responses were attributable only by call order (04-28 confusion class). When the gateway has the caller's request params, list-shape output leads with:

  ```
  » <method> <key>=<value> ...
  ```

  Echoed keys: `channel`, `ts`, `user`, `users`, `query`, `email`, `types` — the caller's **original** args (injected params like the default `limit` are not echoed). With none of these present, the line is `» <method>` alone. Order when combined: warning line (⚠️) first, then args echo, then shape body. Single-entity shapes (§4.1, §4.3, §4.5, …) are unchanged — they self-identify.

- **Default limit (v1.2)** — `conversations.history` / `conversations.replies` called without `limit` get `limit=100` injected by the gateway (Slack would otherwise serve up to 1000 — three 78–98K-char responses in the 86-day audit). An explicit caller `limit` always wins. Pagination via `next_cursor` is unchanged.

## 9. Attribution policy (formalize current behavior)

When `as_bot=False` (the person's user token, recipient-facing):

- `chat.postMessage`, `chat.update`, `chat.scheduleMessage`, `chat.postEphemeral` → append Block Kit context block: `:blue_heart: Sent via <@bot_user_id>` — the profile's `attribution_label` between the emoji and the mention, default `Sent via`, `""` = the mention alone (v1.13; v1.4: the bot id comes from the profile — `bot_user_id`, or `ATLAS_BOT_USER_ID` for the built-in profile; without it person-voice sends refuse `attribution_unavailable`, never attribute to a guessed bot). If no `blocks` key in params, wrap existing `text` into a section block first.
- `files.uploadV2.initial_comment`, `files.completeUploadExternal.initial_comment`, `chat.meMessage.text` → append text suffix: `\n\n:blue_heart: Sent via <@bot_user_id>` — the same text as the block, v1.13 (a file-share message cannot carry blocks). `files.uploadV2` with `attribution: "block"` (v1.3): the file is uploaded without the comment, then one `chat.postMessage` carries the comment (auto-split sections), `<permalink|title>` and the context block — two messages, block attribution preserved; `thread_ts` is carried over. Ignored under `as_bot=True`. v1.4 refused it (`composite_not_in_slice`); **v1.9: back as a composite op** — the comment post is a child op `<op>.c1` with `parent_op_id`, journalled under the same decision and `comm_id`; its failure never undoes the upload and the result says `⚠ comment_not_posted … Do not upload again` (A4: «составные действия — различимые дочерние op_id, чтобы повтор не загрузил файл снова»). The `attribution` key never reaches the SDK.
- **Bot-voice message metadata (v1.9).** `as_bot=True` on `chat.postMessage` adds `metadata: {event_type: "atlas_slack_op", event_payload: {op_id, comm_id}}` unless the caller set `metadata` — the reconciliation handle (invariant viii). Never on `chat.update` (an update replaces the message's metadata, which would erase the original post's own handle; an edit is reconciled by the text at `ts`) and never on `chat.scheduleMessage` — Slack's docs: «Messages scheduled with chat.scheduleMessage will not post if the metadata parameter is used» (Codex addendum A1, 31.10); a caller `metadata` on a scheduled send refuses `invalid_arguments`. A scheduled send is reconciled by text in the scheduled list and, after `post_at`, in the channel. User-token sends cannot carry app metadata; they are reconciled by text and author.
- All other methods (reactions, pins, reads, profile, dnd) → no injection.

When `as_bot=True` → no attribution: the bot is the author on record. The auto-split still applies (v1.3): `chat.postMessage` / `chat.update` / `chat.scheduleMessage` with plain `text` > 3000 chars and no caller `blocks` get the same section split, without the context block; `text` stays as the notification fallback.

**The cc to the person (v1.13).** With `cc_person: true` in the profile, a bot-voice message send to others ends with `<cc_label> <@person_user_id>` (default `cc <@U…>`): the mention subscribes the person to the thread the recipients reply in (nobody reads the bot's inbound). Methods: `chat.postMessage`, `chat.scheduleMessage`, `files.uploadV2` / `files.completeUploadExternal` `initial_comment`, `chat.meMessage`; `chat.update` keeps what the original had (below). Shape: appended to plain `text` as `\n\n<line>`; when the send carries `blocks` (the caller's or the auto-split) a trailing `section` block, `text` untouched. Never: when `channel` / `channel_id` / `channels` (any addressed conversation) is one of the person's own conversations (`person_bot_dm_id`, `person_user_id`), on `chat.postEphemeral`, on a stream, when the caller's text or blocks already mention the person, in the person's voice. `cc_person: true` without `person_user_id` is `profile_invalid`.

**A thread reply (v1.14).** A `chat.postMessage`, `chat.scheduleMessage`, `files.uploadV2` or `files.completeUploadExternal` with `thread_ts` carries the cc only while the person does not follow the thread (a /me has no thread: the base rule). Before the send the door asks, in this order: the journal — an earlier ok core bot-voice send of this door into the same `thread_ts` and channel that mentioned the person (a post or an upload's comment; not an ephemeral, not a scheduled message; the transitional `files.completeUploadExternal` leaves no row, so its cc is not remembered; no Slack call); then one read of the parent, `conversations.replies` with `ts = thread_ts`, `limit: 1`, `inclusive: true` under the send's token — the parent's `user` is the person, the person is in its `reply_users`, or the parent mentions the person (`<@U…>` / `<@U…|…>` in its text, blocks or attachments). Any of these → no cc. A read that fails, answers `ok: false` or does not return the parent → the cc goes (a missed subscription costs more than one extra mention). The read is not journalled.

**An edit (v1.14).** `chat.update` carries the cc iff the message it edits mentioned the person — `provenance.prior.mentions` (new: the user ids in the prior's text, blocks and attachments, journalled with the prior). An edit whose new text already carries the line gets one cc, not two. A prior that could not be read (`prior.error`) → the base rule above, as for a top-level send.

v1.1 additions:

- **Streaming is bot-only.** `chat.startStream` / `chat.appendStream` / `chat.stopStream` have no reliable attribution point (chunks arrive incrementally), so `as_bot=False` stream calls are refused pre-flight with `Error: user_token_stream — …` rather than ever posting unattributed. Streams post as the bot; the v1.13 cc does not apply to a stream.
- **Auto-split on attribution wrap.** When wrapping plain `text` into blocks, text >3000 chars is split into multiple ≤3000-char `section` blocks at newline/space boundaries (concatenation reproduces the input exactly; multiple sections render seamlessly). Slack's per-section cap otherwise fails the send with `invalid_blocks`. Caller-supplied `blocks` are never rewritten — they fail fast with the `invalid_blocks` hint (§10), pre-checkable via `blocks.validate`. Every auto-split section carries `expand: true`, so the client does not fold each chunk under "Show more" (2026-10-20).
- **Nested params travel as JSON strings.** `slack_api` JSON-encodes every list/dict value (`blocks`, `attachments`, `view`, `metadata`, …) before the form-encoded call, for every method. Before 2026-10-20 a nested list left as its Python repr: strings survived, any boolean broke the block with `invalid_blocks_format`.

## 10. Error policy

**Structural since v1.2:** every row below is raised as a `ToolError`, which FastMCP converts into an MCP result with `is_error=true` — callers detect failure structurally; the text below is the error message. (Pre-v1.2 these were plain success-content strings: a naive error detector saw 0% failures — 11/1045 calls in the 86-day audit were structurally invisible.) The gateway also extracts the Slack error code from `SlackApiError` (the WebClient raises on ok:false), so the hint catalogue fires on live calls — previously the code arrived buried inside `Error: exception — ...`.

| Error type | Message text |
|-----------|--------|
| Slack `ok=false` / `SlackApiError`, error code in hint catalogue | `Error: <error_code> — <hint>` |
| Slack `ok=false` / `SlackApiError`, error code not in catalogue | `Error: <error_code>` |
| Slack `ok=false` / `SlackApiError` with detail fields beside the code (v1.11: `needed`, `provided` — Slack sends them with `missing_scope`) | `Error: <error_code> — needed: <scope>[, …] · provided: <scope>, <scope>, … — <hint>` — the fields are facts and come first; the hint (or the caller's detail) follows; a field Slack did not send is not shown; comma lists are re-joined with `, ` and carried as Slack sent them (what several `needed` scopes mean is not documented by Slack). A core send renders them the same way, with ` — journal: op <op_id> error` last; `slack_download` on its `files.info` read too; the library face puts them on `DoorResult.error` (`<code> (error) — <fields>`). The door's own `check_missing` refusal (v1.12) carries `needed` / `provided` in the same place: `Error: check_missing — needed: <check> · provided: <check>, … — <message>` |
| Network/SDK exception (no Slack error code) | `Error: exception — <str(exception)>` |
| Missing required params (caught early) | `Error: missing_params — <which>` |
| Caller-supplied section block >3000 chars (v1.2, pre-flight) | `Error: invalid_blocks — blocks[<i>] section text is <n> chars ...` — refused before the API call; auto-split (§9) covers plain `text` only, never caller blocks |

### 10b. Door refusals and outcomes (v1.4, v2 core)

Raised as `ToolError` like every row above, text `Error: <code> — <message>`. **No Slack call was made** for any code in the first table.

| Code | When |
|---|---|
| `frozen` | profile `freeze: true` — every write refuses, reads continue |
| `policy_invalid` | the policy file has bad yaml, a schema error, or its sha256 ≠ the profile's `policy_sha256` pin |
| `profile_missing` / `profile_invalid` | `ATLAS_SLACK_PROFILE` names a missing file / the file is unparsable, has unknown keys or something token-shaped |
| `journal_unavailable` | the journal cannot record the intent (directory unwritable, disk) — nothing is sent, reports to the person included |
| `identity_override` | `username` / `icon_emoji` / `icon_url` on any write (invariant vii) |
| `identity_mismatch` | v1.10 — after the decision check, before the intent, with one `auth.test` read (the only Slack call in this table): the token behind this voice is not what the profile names: another workspace (`workspace_id`), another person (`person_user_id`), another bot (`bot_user_id`), a bot token in the user slot or a user token in the bot slot; checked once per process and token at the first write (core sends and transitional writes; reads are not checked); unset profile fields are not checked |
| `identity_unverified` | v1.10 — `auth.test` gave no usable answer (unreachable, `ok: false`, invalid token) — the check is retried at the next write |
| `method_refused` | a name in `policy.REFUSED_METHODS` (row 8 — never done through the door; the reason text names the case): `auth.revoke` (app/token management); `apps.user.connection.requestAuth`, `apps.user.connection.bulkUpdate` (app-connection management); the admin API, its reads included — `admin.users.getExpiration`, `admin.slackbot.skills.list` / `publish` / `setAutoEnabled` / `unpublish`, `admin.apps.mcp.servers.list` / `permissions.list` / `permissions.set`, `admin.conversations.bulkSetProperties`. The match is by exact name: an `admin.*` name not in the list is not refused, it takes the transitional path (`KNOWN_ISSUES.md` GATE-003) |
| `no_decision` | a core send arrived without a decision token (not approved through the hook) |
| `decision_mismatch` | the operation changed after approval: text, channel, thread, any param (`ts` of an edit, `user` of an ephemeral), voice, class, `scheduled_for`, the bytes of an uploaded file (`file_sha256`) |
| `decision_already_used` | the one-time decision was already consumed by a send |
| `version_skew` | the decision token came from a hook of another plugin version than this MCP server (after `/reload-plugins` or a plugin update in a live session) — restart the session; nothing was sent |
| `decision_expired` / `decision_unknown` | the approval came more than 30 min after the prompt was issued — nothing was sent; the same call again yields a fresh prompt (a prepared-as-human comm past its own `ttl_s` refuses `ttl_expired` instead) / token not recorded in this door's journal: another profile or journal, or a prompt unanswered for more than a day (unconsumed rows are pruned after 24 h) — nothing was sent, call again |
| `duplicate_comm_id` | the `comm_id` already has a write (ok/pending); pass `resend: true` with a fresh approval — not raised for `chat.update`, which carries the original's `comm_id` |
| `reconcile_required` | the `comm_id` has a write with an **unknown** outcome — `resend: true` does not help; run `slack_api("_reconcile")` first (a resend before that could post it twice). Without a `comm_id`: the same method and text to the same channel, thread and `post_at` has an `unknown` or `pending` row (the blind-repeat guard; uploads are not covered — pass a `comm_id`) |
| `duplicate_op_id` | the `op_id` is already reserved |
| `ttl_expired` / `ttl_required` / `comm_id_required` | `ttl_s` elapsed since the journal's first sighting of the `comm_id` / `origin: prepared-as-human` without `ttl_s` / `origin: prepared-as-human` without `comm_id` (get one from `slack_api("_comm_id")`) |
| `prepared_at_future` | caller `prepared_at`, or the journal's first sighting, is > 60 s in the future |
| `not_enabled_by_policy` | the class is off for that channel (built-in strict: B-a, C1, C2) |
| `recipient_denied` | channel or a declared recipient is on the policy deny list for the class |
| `check_missing` | v1.12 — the policy's `required_checks` for the class name a check the send does not carry (a core send to others; a send to the person's bot DM or user id is exempt, and so is a send whose every recipient is on the policy's `required_checks_exempt` — v1.15): `provenance.checks.<name>` absent or not satisfying the exhaustive rule of `docs/policy-schema.md` § Required checks, and for `cicero` no plain ✅ from the ledger behind `comm_id`; detail fields `needed` / `provided` before the message; a human decision does not override it |
| `voice_mismatch` / `prepared_as_human_bot_voice` | provenance voice ≠ token voice or ≠ the class's voice / prepared-as-human in the bot voice |
| `target_mismatch` | `provenance.target.channel` ≠ `params.channel` |
| `provenance_invalid` | provenance fails the schema (unknown fields, bad class, ...) |
| `user_token_in_process` / `no_notary` | autonomous class B-a/C1 in a process holding the person's token / without a notary stamp |
| `c2_not_to_person` | class C2 posting anywhere but the person's bot DM or their user id (v1.12: the user id counts as the person too, as for `required_checks`) |
| `attribution_unavailable` | person-voice send and the profile has no `bot_user_id` |
| `token_unavailable` | the token env var for the chosen voice is not set |
| `no_decision_adapter` | library face (`Door`): the send needs a human and the library has no adapter |
| `missing_params` | a core send without `channel`; `chat.scheduleMessage` without `post_at`; `chat.update` without `ts` (a `seconds.micros` string) or without new `text`/`blocks`; `chat.postEphemeral` without `user`; `chat.meMessage` without `text`; `files.uploadV2` without `file`/`content`/`file_uploads` |
| `schedule_in_past` / `schedule_too_far` / `schedule_mismatch` | `post_at` less than 60 s ahead · more than 120 days ahead · ≠ `provenance.scheduled_for` |
| `author_mismatch` | `chat.update` of a message another identity posted — the bot may edit only the bot's messages, the person only theirs (checked against `person_user_id` when the profile names it; a profile without it refuses only the bot's posts and lets Slack decide the rest); a post by the bot user, or a bot post with no `user`, is never edited in the person's voice (A3: edits inherit the original's voice). Checked by reading the message in the hook before any token is issued (when live reads are on: profile `resolve_names`, env `ATLAS_SLACK_RESOLVE_NAMES`) and again by the server before the send; unreadable on both → Slack decides (`cant_update_message`) |
| `file_mismatch` | `files.uploadV2`: caller `provenance.file_sha256` ≠ the sha256 of the file(s) on disk |
| `metadata_reserved` | caller `metadata` whose `event_type` is the door's own `atlas_slack_op` (the reconciliation handle) — never set by a caller, on any method; a caller `metadata` on `chat.update` is kept with a warning that it replaces the original's metadata and leaves the original post unreconcilable from Slack (text and handle both change) — resolve an unknown original first. Checked on the six core sends (the methods that take `metadata`) |
| `file_changed` | (after the intent row, outcome `error`) `files.uploadV2`: the file's bytes changed between the approval and the upload — the door reads the bytes once, hashes exactly those and sends exactly those (the journal keeps the path); nothing was uploaded; approve the new file |
| `method_noncanonical` | the method name is not exactly a Slack method name — another case or whitespace around a registered name (`"chat.PostMessage"`, `"chat.postMessage "`), or not a valid dotted name; the message names the canonical spelling |
| `profile_mismatch` | the decision was issued by the hook under another profile than the MCP server runs — `ATLAS_SLACK_PROFILE` differs between the two environments |
| `permission_mode_unsafe` | (hook `deny`) the session's permission mode cannot guarantee that a human sees the prompt — `bypassPermissions`, `dontAsk` or an unknown mode; allowed list: profile `decision_permission_modes` (default: default, acceptEdits, plan, auto) |
| `provenance_required` | an autonomous class (B-a, C1) without real provenance |
| `voice_not_allowed` | the policy's `voices` for the channel exclude the voice |
| `read_scope_violation` | library manifest: a read outside `read_scope` (channel not listed, channel-less method not in `read_scope.methods`, any `search.*`) |
| `method_not_in_manifest` / `target_not_in_manifest` / `class_not_in_manifest` | library manifest: method not in `allowed_methods` / channel not in `allowed_targets` / provenance class ≠ manifest `cls` |
| `not_in_slice` | library face: a transitional write or an unregistered read — the library runs registered reads and the core methods only |

Pre-flight codes kept from v1.1–v1.3 (no Slack call): `user_token_stream` (streams under the user token), `invalid_blocks` (caller section > 3000 chars — since v1.9 refused by the verdict, before any prompt), `invalid_arguments` (`files.uploadV2`: `channels` present — string or list — instead of one `channel`; a relative path; an `attribution` value other than `suffix` / `block`; since v1.17 also a hook `deny` for any `slack_api` call whose `as_bot` is not a JSON boolean — the hook reads the flag by truth value and the server's schema parses the string `"no"` as `false`, so the two can read one call as two voices; the hook refuses every value that is not a boolean, before the verdict, reads included; a client may convert a value first: Claude Code 2.1.341 turns the string `"false"` into a boolean before the hook), `file_not_found` (upload path missing / not a regular file), `exception` (SDK or network error without a Slack code — on the transitional path; on the core path it is `outcome_unknown`).

After the call (the intent row exists) — `outcome_not_journaled` is **not** an error: Slack accepted the post (its id shown) but the outcome row could not be written; the result ends with `⚠ outcome_not_journaled: sent (…) … do not resend` and the op stays `pending` → `unknown` in the journal. Slack `ok=false` → `Error: <code> — <hint> — journal: op <id> error` (outcome `error`, nothing posted) — except `internal_error` / `fatal_error`, which Slack documents as possibly partially completed: outcome `unknown`, `Error: outcome_unknown — Slack answered <code> — the write may have partially completed …` (v1.9). Timeout / connection error / any non-Slack exception → `Error: outcome_unknown — … outcome unknown (op <id>); reconcile before any resend, never retry blindly` (outcome `unknown`). A write is one HTTP attempt: the core's Slack client carries no SDK retry handler (v1.9); reads keep the SDK's connection-error retry. A composite upload whose child comment fails is **not** an error either: `⚠ comment_not_posted: … Slack refused the comment … Do not upload again; post the comment with chat.postMessage (… the same comm_id with resend: true)` when the child's outcome is `error` (Slack refused it) or `skipped` (not attempted: its intent row could not be reserved, or the journal failed on the parent's outcome — nothing posted; in the latter case the text says to run `_reconcile` first, the parent's row is pending → unknown), and `⚠ comment_outcome_unknown: … Do not upload again and do not post the comment again: run slack_api("_reconcile") first` when it is `unknown` (`⚠ comment_not_journaled` only when the comment was posted and its outcome row failed).

**Reconciliation (v1.9).** `slack_api("_reconcile")` (optional `params: {"op_ids": […]}`) resolves `unknown` rows by reading Slack and writes the outcome: `ok` with the found `ts` / `scheduled_message_id` / file id, or `error` with `reconciled_absent` (not found once the window — 120 s after the intent — has passed) or `reconciled_unobservable` (`chat.postEphemeral`: never in history). A row younger than the window that is not found yet stays `unknown`, the report says so; so does a row whose read failed, or an upload with no file name to match — the report ends with the instruction (run again later or check by hand, never resend under a new `comm_id`). Matching (history/replies are read with `include_all_metadata`, **every page followed** up to 5 — `next_cursor` / `has_more` / files.list `paging`; an incomplete scan is no proof of absence and leaves the row `unknown`, Codex addendum A2): a message carrying the door's metadata matches only its own `op_id` (never by text); otherwise bot sends — like person sends — by text **and** the voice's identity (`bot_user_id` / `person_user_id`; text alone when the profile has none) **and only for a message posted at or after the intent** (an older identical message is never ours); a blocks-only edit cannot be verified by text and stays `unknown`; uploads are `ok` only when **every** expected file name is matched by a distinct file **created at or after the intent** by the voice's identity (when the profile names it) — an older namesake never counts, one file of two is a partial upload and stays `unknown`, a namesake without `created` stays `unknown`; **a file proves at most one operation**: ids on `ok` upload rows are never reused, and when several `unknown` uploads could claim the same files, the group is proven only if every **name** has at least as many distinct files as slots and a dry-run assignment in intent order satisfies every member — otherwise all of them stay `unknown` («ambiguous … resolve by hand») (Codex addendum A3, three passes). `op_ids: []` reconciles nothing; a non-list `op_ids` is `invalid_arguments`. Output: `reconcile: N unknown → a ok · b error · c still unknown`, one line per op (with `op_ids` and nothing matching: `reconcile: no unknown op among […] — nothing to resolve …`). It never sends. **By hand (v1.9):** rows a read cannot settle — a blocks-only edit, a `content` snippet with no name, a conversation the token cannot read — are resolved by the person's word: `slack_api("_reconcile", {"op_ids": […], "resolve": "ok" | "absent"})`. The plugin's PreToolUse hook asks for approval (it is a decision, not a read: «mark as OK — it is in Slack / ABSENT — it is not in Slack by your word», then one line per op — method, channel, time, outcome, text preview — so the person knows what to look for) and issues a **one-time decision token** bound to `{op_ids, resolve, profile}` in `params.decision`, exactly like a send (a `decision_fallback` profile uses the pre-registered row for that hash, as for sends); the server verifies and consumes it before recording, so a call that never met the hook refuses `no_decision` (`decision_mismatch` / `decision_already_used` / `version_skew` as for sends) and nothing is recorded. It records outcome `ok` with `resolved_by_hand` or `error` with `resolved_by_hand_absent`; the library face refuses it (`no_decision_adapter`). Nothing is sent. The hook denies it in a permission mode where `ask` does not reach a human (`permission_mode_unsafe`), as for a core send.

### How hints work

Hint catalogue lives as a `dict[str, str]` constant in `formatters.py`:

```python
ERROR_HINTS = {
    "channel_not_found": "DM channel IDs are per-viewer; try conversations.open from the correct token side.",
    "not_in_channel":    "The posting voice is not a member of that channel: the bot's voice needs a person to invite it in Slack (/invite; conversations.invite needs channels:manage), your voice needs you to join — then the same call, same voice.",
    "missing_scope":     "the app lacks a scope for this voice: add the needed scope(s) under OAuth & Permissions (user or bot token), reinstall the app, update the token in the environment (as of 2026-10 it changes on reinstall).",  # v1.11
    "cannot_dm_bot":     "Target is a bot account — DMs not supported.",
    "is_archived":       "Channel is archived; unarchive first or pick another.",
    "invalid_blocks":    "Per-block limits exceeded — section text caps at 3000 chars; split into multiple sections or pre-check with blocks.validate.",  # v1.1
    "check_missing":     "do the check, then declare it in provenance.checks.<name> (a short note of what was checked), or for cicero prepare the message through the ledger, whose audit must read pass for this exact text.",  # v1.12
}
```

`format_error(code, detail, fields=...)` does `ERROR_HINTS.get(code)` — appends hint if matched, returns plain `Error: <code>` otherwise. No regex, no pattern matching, just dict lookup. `fields` (v1.11) is `error_fields(resp)` — Slack's own `needed` / `provided` rendered before the hint; a caller's `detail` replaces the hint, never the fields.

**Why this works:** the LLM caller reads `Error: channel_not_found — DM channel IDs are per-viewer; try conversations.open...` and knows the recovery path in one shot — no second round-trip to figure out what to try. Without the hint, the LLM has to know recovery patterns for every Slack error code, or guess.

**Extension discipline:** add a hint when a recovery path proves itself useful 2+ times. One-off errors stay un-hinted. Each hint is one line, imperative, names the specific recovery method.

Hints are advisory, not authoritative — caller can override based on context.

## 11. Out of scope

- **Raw JSON access mode.** Not exposing a `raw=True` parameter — single output format keeps SKILL guidance simple. If raw is genuinely needed, caller can `slack_api` against a method whose shape isn't in §5 (falls into §4.16 JSON fallback).
- **Multi-workspace.** One workspace per profile (v1.4: profile `workspace_id`, `bot_user_id`; `Door.doctor()` checks an `auth.test` against them). A second workspace = a second profile.
- **Streaming / partial responses.** Slack SDK is request/response; no streaming.
- **Localization.** All output English. Slack content is preserved verbatim including non-Latin scripts.
- **Block Kit pretty-printing.** When a message has `blocks`, formatter shows `text` (Slack-rendered fallback). Pretty-printing block trees would balloon output.

## 12. Resolved questions (was: Open questions for owner review)

Locked 2026-04-30 in review with the owner.

1. **Message list cap = 200.** ✅
2. **Topic/purpose — no cap.** ✅ Body-text class, no truncation.
3. **Reactions aggregated as `👍3 ❤️1`.** ✅
4. **Pin list message text — full.** ✅
5. **Search results — preserve Slack-side truncation, document follow-up in SKILL.** ✅
6. **Unknown method — JSON fallback.** ✅
7. **Hint catalogue — start with 5 listed.** ✅ Mechanism: dict lookup in `format_error()`. See §10 "How hints work". Extension when recovery path proves useful 2+ times.
8. **`is_general` — keep when true.** ✅ Acts as a "tread carefully" guardrail signal — `#general` is the all-hands channel; posting there is high-blast-radius. Showing the marker lets Atlas raise approval rigor automatically when about to post (e.g. force draft-then-confirm even if class default is direct send). Cost is one token in the rare info responses where it matters.

## 13. Versioning & change discipline

- This file is the source of truth. Code changes that alter output go via spec change first.
- Semver discipline:
  - **patch** — bug fix, no contract change (e.g. handler crashes on missing field, fix without altering output)
  - **minor** — additive (new shape, new optional field in existing shape, new error hint)
  - **major** — breaking (output format change, removed field, renamed key)
- Changelog at top of file from v1.0+.
- Tests in `tests/test_formatters.py` mirror shape sections — one test class per §4 subsection.

## 14. Status

v1.9 — 2026-10-31 (plugin 0.6.0, slice 2 complete: the six message sends through the core). v1.4 — 2026-10-28 on branch `feat/v2-core` (not installed). v1.3 — 2026-10-22. v1.2 — 2026-09-01, implemented in the v1.2 build (headless AI-SDLC pilot run from the Slack-stack audit). v1.0 locked 2026-04-30 with the owner; v1.1 additions 2026-08-21.


## 15. Provenance, verdict text, `_rights` (v1.4)

**`provenance`** (optional object, every core send; schema in `docs/policy-schema.md` § Provenance): `cls` (`A` person voice · `B-h` bot voice, human-approved · `B-a` / `C1` / `C2` autonomous — refused by the built-in strict policy), `voice`, `comm_id`, `op_id`, `prepared_by`, `target {channel, users, is_mpim}`, `checks {…}`, `sources […]`, `origin` (`live` | `prepared-as-human`), `ttl_s`, `prepared_at`, `scheduled_for`, `file_sha256` (v1.9, uploads — normally filled by the door), `resend`, `decision` (set by the hook — callers never set it). Without provenance a send still asks, with the warning `provenance missing — migration rule A12.2` (classes A/B-h only).

**Prompt forms per method (v1.9).** The sentence's target carries the method: ` · правка сообщения от <dd.mm hh:mm>` / ` · edit of the message from …` (`chat.update`; a `было: …` / `was: …` line follows the text — the prior text, one line ≤ 400 chars, or `было: ⚠ не прочитано (<why>)`; since v1.18 one line stands directly above it, in every such prompt: `prior: {"text":"<the prior text as the door read it, at most 20,000 characters>"}`, with `"truncated":true` after the text where the message is longer, or `prior: {}` where the door did not read the message), ` · видно только <name>` / ` · visible only to …` (`chat.postEphemeral`), ` · /me` (`chat.meMessage`). An upload's "what" is `📎 <name> (<size>)` / `📎 <name> (<n> chars)` / `📎 <n> files`, ` + “<comment>”` or ` + комментарий ниже (<n> симв.)` when there is an `initial_comment` (the text block below is the comment); the technical line adds `sha256 <8 hex>[,…]`. The op row of an edit carries `provenance.prior = {ts, user, bot_id, text, thread_ts?}` or `{error}` — observed, not bound: the approval binds `ts` and the new text, the message may change between the read and the edit; of a composite's child, `provenance.composite: "comment"` and `parent_op_id`.

**Approval prompt** (hook `permissionDecisionReason`, ask; v1.4 after the live check — language from the profile):

```
<sender> → <target>: “<text>” | message below (<n> chars). <voice sentence>. <Resend.>? Send?
<text — full up to 400 chars, else first 400 + "… (<n> chars)">?      ← only when not quoted inline (> 120 chars or multi-line); v1.18: every line of it starts with two spaces
<checks: k=v, …>?                                                     ← only when the context declared checks; v1.18: each key and value on one line
<⚠ no context policy — the built-in strict policy applies>?           ← only under the built-in policy
<ledger: ✅|☑|⚠ …>? <intention: …>?                                     ← v1.6, only with a ledger dir (profile `ledger_dir` / env ATLAS_SLACK_LEDGER_DIR): the audit field and intention of the ledger file behind comm_id
class <cls> · policy <version> <· checks waived>? <· prior json>? <· members read|members differ>? <· comm <comm_id>>? · op <8 hex> <· blocks N>? <· params a,b>?   ← `checks waived`: v1.15, the policy's required_checks_exempt covers every recipient; `prior json`: v1.18, chat.update only, the prompt carries a `prior:` line; `members read` / `members differ`: v1.19, a group DM whose members the door read for this prompt, and whether the declared list matches them by user id
```

`sender` = the bot's or the person's display name; `target` = `#channel`, `DM <name>`, `DM <person>↔<bot>` (the person's bot DM), `group DM <names>`, with ` (in thread)` / ` + also to the channel` (reply_broadcast); a channel id that cannot be resolved stays as `<id> (unresolved)`. Since v1.19: the names of a group DM are its members as Slack returns them for this prompt, without the sender's own id (at most 12; more are counted, `+N (unresolved)`); a group DM that the profile names reads `group DM <the profile's name> = <names>`; where the members cannot be read the target is `group DM <Slack's own name of the chat> (unresolved)`, or `group DM <the profile's name> (unresolved)` for a chat that the profile names. Where the call's `provenance.target.users` do not match the members by user id, notes follow the names and the target ends with `(unresolved)`: `[declared, not in the chat = <names>]`, `[in the chat, not declared = <names>]`, `[declared entries that are no user id, not compared = <n>]` (ru: `[объявлен, но не в чате = …]`, `[в чате, но не объявлен = …]`, `[объявлено записей не по форме id, не сверены = <n>]`). The person of a DM, the viewer of an ephemeral and a member of a group DM that the door cannot name stand as their id with ` (unresolved)`. A name of the profile's own for a chat whose kind the door could not read is followed by ` (kind not read)`. A value of the caller that the door cannot resolve is printed only where it is a string of one token of at most 90 characters that the rule for names below would leave as it is; any other reads `(not an id) (unresolved)`. Inside a name every run of whitespace is one no-break space (U+00A0), an arrow is `->` and a paperclip is `[clip]`, so the separators of the sentence (` → `, `: `) and the endings of the target, which all begin with an ordinary space, stand only where the door wrote them; the same holds for a time that is no number and for the caller's part of an upload's label. Russian: «Atlas → DM Аня↔Atlas: “…”. Голос бота, по твоему запросу. Отправить?». Row, mode, profile, origin and empty checks are in the journal, not in the prompt. The tool input Claude Code shows above it is compact: the caller's provenance keys plus `decision: {t, p, v}`.

Transitional writes keep the 0.4.0 text with ` (transitional — not yet under the v2 core; today's gate semantics)` appended; `conversations.open` keeps its GATE-001 text. Below that sentence the gate writes its own trailer (v1.16): `lang: <ru>` for a non-default profile language (v1.10), then, always last, one line `facts: {json}` for the compact card (`src/atlas_slack/facts.py`). Keys, each present only when it has a value: `names` (id → display label, for the ids in `channel`, `channel_id`, `channels`, `users`, `user`, `user_id`, `user_ids`; at most 100 people — 12 before v1.18 — and 4 channels are looked up), `unresolved` (ids the door looked up and could not name; an id in neither list was not looked up, and the card shows it as it is), `was` (`{topic}` / `{purpose}` / `{name}`: the channel's state before `conversations.setTopic` / `setPurpose` / `rename`, one line, at most 400 characters; an empty string is a fact) or `was_error`, `msg` (`{by?, bot?, text, len?, full?, truncated?}`: the author and one line, at most 200 characters, of the message behind `reactions.add` / `reactions.remove` / `pins.add` / `pins.remove` / `chat.delete`; since v1.18, where that line is a cut, `len` is the length of the whole text in UTF-16 units; for every `chat.delete` of a message with a text, cut or not, `full` is the text as the door read it; `truncated: true` where the message is longer than the 20,000 characters the door reads, and `len` is then the message's length in characters) or `msg_error`. With nothing to say the line is `facts: {}`. The sentence is folded into one line, and the card reads the facts only from the reason's last line, so a param cannot pose as it. Since v1.17 the ask also carries `updatedInput`: the call as it came, with `provenance.decision = {t, p, v}` added (a `decision` that the caller wrote is replaced). The token is bound to the method, the params without `_raw`, the voice and the profile name (`docs/policy-schema.md` § Decisions). It is there for the approval card's mark and for the PermissionRequest hook, which answers the stock dialog that an organization's policy tier raises after the card. The server does not read it. The hook issues no decision for a `decision_fallback` profile, in a permission mode outside `decision_permission_modes`, or when the journal cannot record the row: the ask then has no `updatedInput`, unless the caller wrote a `decision`, which the hook takes out of the call. Every read behind the facts is optional. With `resolve_names: false` the gate makes no Slack call: an id is then named only by the profile's `names` or by the cache, any other id is `unresolved`, and the state and the message are `was_error` and `msg_error`. A rename (`conversations.rename`) drops the channel's cached name, so the next prompt reads it again. Refusals reach Claude as a hook `deny`: `atlas-slack refused — <code>: <message>` — and, since v1.5, land in the call journal as `status=refused, caller=hook, error_code=<code>` whenever the hook has a journal at hand (the server never sees a hook-denied call, so the hook is the only place that can record it; a deny caused by the journal itself being unavailable cannot be recorded).

**Provenance defaults (v1.5).** `cls` omitted → derived from `as_bot` (`A` / `B-h`), so `{"comm_id": "…"}` is the minimal valid provenance. **`slack_api("_comm_id")`** (local pseudo-method like `_rights`, no Slack call) returns a journal-unique `YYYYMMDD-<4 hex>` and notes the comm's first sighting — the id for a ledger draft before anything is sent; `prepared-as-human` requires one (`comm_id_required`). `comm_id` omitted (or no provenance at all) → the door mints `YYYYMMDD-<4 hex>` from OS entropy, unique in this journal, outside the decision binding (the hash has no comm_id on either side), and returns it in the result line; the op row's provenance carries `comm_id_source: door`.

**`slack_api("_rights")`** — text table: header (profile, policy version/state/digest, freeze, capabilities: tokens, journal path, decision adapters, notary, identity source), then rows 0/1/2/4 × classes A, B-h, B-a, C1, C2 with `allow`, `human decision`, `disabled: <why>`, `refuse (<why>)`, then the classified channels of the policy. No Slack call.

**`slack_api("_reconcile")`** (v1.9) — resolves `unknown` journal outcomes by reading Slack (§10b); allowed under `freeze` (it sends nothing), refused on a broken profile. Same report from `python3 -m atlas_slack.gate --reconcile` and `Door.call("_reconcile")`.

---

## Appendix A — Why we needed this

The current `format_response` (commit `2f91d4b`, 2026-04-08) is fallthrough-by-key with one shared list-handler across `(channels, users, members, messages, files, items, reminders, pins)`. One lookup chain `name or text or id` and one 80-char cap for all of them. Code reuse won over semantic clarity.

That chose to treat `text` as a label across all shapes. For channels/users it's true — `text` is description, OK to truncate. For messages it's not — `text` is the body, the entire payload. Six bugs found in 5 minutes of reading (see §B).

The redesign isn't because the original code is bad — it's because the contract was never explicit. Without a contract, a fallthrough is the natural shape; with a contract, dispatch becomes obvious.

## Appendix B — Bugs this contract closes

| # | Bug | Symptom | Closed by |
|---|-----|---------|-----------|
| 1 | 80-char truncation on message body | `Hey all, Thanks for the time and miles last week on the TikTok Worksh...` | §4.2, §6 (no cap on body) |
| 2 | List cap 50 hides long threads | Threads >50 replies show `...and N more` without cursor | §7 (cap 200) + §8 (cursor pass) |
| 3 | `response_metadata.next_cursor` stripped | Pagination requires guesswork | §8 (cursor explicit) |
| 4 | `files.uploadV2` permalink lost | Post-upload share requires second call | §4.8, §4.9 (permalink first) |
| 5 | `conversations.info` shows only `#name (ID)` | Topic, purpose, member count gone | §4.3 |
| 6 | `users.profile.get` for others returns near-empty | Real name, email, title missing | §4.5 |

## Appendix C — Trade-offs accepted

- Output is text not JSON. JSON would be unambiguous for parsers but heavier for LLMs. Text-as-API matches actual usage pattern.
- Per-shape order is fixed. Callers can't reorder. Trade: predictability over flexibility.
- 200/100/50/20 list caps are policy. Will need adjustment as usage patterns surface.
- No streaming. Slack SDK doesn't, neither do we. Non-issue at current scale.
