# Atlas Slack — Claude Code plugin

Slack for one person and their agent, with a decision per operation: one gateway tool for the Slack Web API, two voices (yours with a mark, the bot's), a policy engine, a write-ahead journal and reconciliation. The user-facing description is in `README.md`; this file is for working on the code.

## Quick reference

- **Type:** plugin (MCP server + two PreToolUse hooks + a PermissionRequest hook + a Claude Code mod + two skills: `atlas-slack`, `atlas-slack-setup`)
- **Marketplace:** `atlas-slack` (`.claude-plugin/marketplace.json`) → plugin `plugins/atlas-slack`
- **MCP tools:** 2 — `slack_api` (gateway for every Web API method, plus the local pseudo-methods `_rights`, `_comm_id`, `_reconcile`) and `slack_download` (file bytes)
- **Stack:** Python 3.12+, FastMCP, slack_sdk, PyYAML · the mod in TypeScript (`hooks/approval.tsx`, bun tests)
- **Transport:** stdio
- **Version:** `pyproject.toml` = `plugins/atlas-slack/.claude-plugin/plugin.json` = `src/atlas_slack/__init__.py` (`tests/test_version.py`); history in `CHANGELOG.md`

## Architecture

Two tokens, two voices:

- `SLACK_USER_TOKEN` (`xoxp-`) — reads (search, history, profiles, DMs) and sends **in the person's voice**: the message carries a `💙 Sent via <bot>` context block so the recipient sees the agent took part (the label is the profile's `attribution_label`, 0.8.0).
- `SLACK_BOT_TOKEN` (`xoxb-`) — sends **in the bot's voice** (the bot is the author on record), reactions, pins. With `cc_person: true` in the profile a bot-voice message send to others ends with `cc <@person>` — the mention subscribes the person to the thread (0.8.0); never in the person's own DM; a thread reply only while the person does not follow the thread (`follow.py`, 0.8.1), an edit keeps what the original had.

The attributed bot id comes from the profile (`bot_user_id`) — there is no workspace literal in code.

The door (`src/atlas_slack/`): `policy.py` (effect registry, sender classes, invariants, verdicts) → `provenance.py` → `decision.py` (one-time token bound to the exact operation) → `journal.py` (SQLite write-ahead) → transport. Faces: `gateway.py` (MCP), `door.py` (library `Door` for jobs), `gate.py` (the hook's verdict + CLI). `identity.py` checks the tokens against the profile at the first write. `follow.py` answers whether the person already follows a thread (the cc on a bot-voice thread reply, 0.8.1). `names.py` gives the approval prompt its names: a channel, a person, and for a core send into a group DM the members that Slack returns for that prompt (`target`; the call's own list of people is only compared with them); every name it writes into the prompt's sentence holds no ordinary space, so no name can hold a mark at which the card splits that sentence (`safe`). `facts.py` reads the facts for the compact card of a transitional write: names for the user and channel ids in the call, the topic, description or name a write replaces, the message behind a reaction, a pin or a delete (reads only, best effort; the gate hands them to the card on the reason's last line, `facts: {json}`). `reconcile.py` resolves `unknown` outcomes by reading Slack. `shaping.py` / `formatters.py` are the transport layer (attribution, auto-split, output contract). Contracts: `docs/output-contract.md` (what the tools return), `docs/policy-schema.md` (profile, policy, provenance, decisions, journal).

## Development

```bash
# Run the server locally
python3 -m atlas_slack

# Tests (level 1 — no Slack, no secrets)
python3 -m pytest -q tests/
# From a worktree: the package is editable-installed from the main checkout — without PYTHONPATH
# the tests import the installed copy, not yours
PYTHONPATH=<worktree>/src python3 -m pytest -q <worktree>/tests

# The approval mod's tests (bun, via Claude Code)
claude plugin test plugins/atlas-slack

# Plugin manifest and layout
claude plugin validate plugins/atlas-slack
claude --plugin-dir plugins/atlas-slack plugin details atlas-slack   # → Skills (2) · Hooks (2: PreToolUse, PermissionRequest) · MCP servers (1)

# Private-token scan (also in CI and in the pre-push hook)
python3 tests/test_no_private_tokens.py            # tracked files
git config core.hooksPath .githooks                # once per clone: pre-push scans the outgoing commit messages too
```

A marketplace added from a local path loads the source in place: a hook or skill edit is live at the next session start. **The hooks import `src/` directly** (`.mcp.json` sets `PYTHONPATH`; the gate hook prefers the checkout's `src/` when run from a source tree), so every hook invocation runs the checkout's code the moment it changes — develop in a worktree and merge atomically. The MCP server keeps its in-memory code until the session restarts; `/reload-plugins` is not enough (`version_skew` then refuses the send, by design).

This repository is public: no personal names, home paths, private project references or workspace ids in files or commit messages (`tests/test_no_private_tokens.py` enforces it; names and ids are kept as salted hashes in `tests/private-token-hashes.txt`). Test fixtures use synthetic people and ids. The scan covers **tracked** files: `git add` a new file before trusting a green run — an untracked module with a name in its docstring passed three scans and failed the fourth, once staged (2026-11-05).

## Plugin layout

`plugins/atlas-slack/.claude-plugin/plugin.json` — the single manifest, hooks inline · `hooks/mcp-slack-gate.py` and `hooks/bash-slack-gate.py` (the two PreToolUse gates) · `hooks/hooks.json` → `modules: [./approval.tsx]` — the function-hooks module (Claude Code mod, 2.1.314+): `tool.check` on `slack_api` turns the stock JSON permission dialog for a core send into one `$.ui.ask` card (to · format · when / from / the file of an upload and its path on disk / text / blocks and attachments in words / the text of a snippet and the files of an upload / every other param under «Parameters» / the door line / checks declared / not checked · Send/No; the recipient mark of a group DM is green only where the gate's technical line says `members read`) plus a native notification; a transitional write gets a compact card (`buildTransitionalCard`: the action in words, names from the gate's `facts:` line, «was / becomes», every remaining param); what a card cuts is printed into the transcript above it first (`printParts`: the text, a line cut at 300 characters, the text of a snippet, the whole card, the people past 12, the prior text of an edit, the message behind a delete); these failures deny the call: even the shortest card over 2,000 characters by the module's count, a print of more than 150 rows, a print call that throws, every throw of `$.ui.ask`; other caught failures do not deny, among them: a throw of `$.ui.notify` (a courtesy) and a card mark that cannot be left (it costs only the second question under a policy tier); an error that the handler does not catch falls back to the stock dialog; after «Send» on a core card and after «Proceed» on a compact card it leaves the card's mark for the decision in the call (`mcp-slack-gate.py --card-approved`), which the PermissionRequest hook of the same script answers on under an organization's policy tier · `.mcp.json` · `skills/atlas-slack/SKILL.md`.

Two loaders read plugins differently: a marketplace install reads `plugins/atlas-slack/.claude-plugin/plugin.json`; `--plugin-dir` reads the same file but ignores a root-level one. After any layout change check both commands above, and after install `claude plugin details atlas-slack@atlas-slack` → Skills (2) · Hooks (2).

## Token and profile setup

Tokens live in the **shell environment** (`~/.zshenv` or equivalent), never in `settings.json`: `${VAR}` in `.mcp.json` resolves from the shell environment only. The profile (`~/.config/atlas-slack/<name>.yaml`, written by `python3 -m atlas_slack init`) holds ids and token variable *names*, no secrets; `ATLAS_SLACK_PROFILE=<name>` selects it and must reach both the hook and the MCP server (a project's `.claude/settings.json` → `env`, or the shell). `python3 -m atlas_slack doctor` checks both tokens against the profile and prints the rights table. Schema: `docs/policy-schema.md`.

## Safety

Two PreToolUse hooks ship inside the plugin:

- **`mcp-slack-gate.py`** — matcher `mcp__plugin_atlas-slack.*`: a thin adapter over `atlas_slack.gate`. Reads → allow; a core send → ask with a one-time decision token in `updatedInput` (the prompt of an edit carries the prior text as the door read it on a `prior:` line above its `was:` line, for the card; in the prompt of a core send each line of the message text below the sentence is indented, and each value of the caller on one of the gate's own lines stands on one line, so the lines that start at the first column are the gate's own; the people of a group DM in the sentence are its members as Slack returns them, and the technical line says so with `members read` or `members differ`); a transitional write → ask, with the card's facts on the reason's last line (`facts.py`) and a one-time decision token in `updatedInput`, bound to the method, the params, the voice and the profile; refusals → deny with the reason. In a transitional ask a `provenance.decision` is always the hook's own: it replaces the caller's, or takes it out where it issues none. A core ask carries the hook's own token too, except under a `decision_fallback` profile: there the hook rewrites nothing, and no hook answers for the call. A call the hook allows, and its own error asks, go on as the caller wrote them. A call whose `as_bot` is not a JSON boolean → deny `invalid_arguments`, reads included: the hook reads the flag by truth value, the server's schema parses the string `"no"` as `false`. Claude Code 2.1.341 turns the string `"false"` into a boolean before the hook and hands `"no"` and `0` on as they are. If the package cannot be imported (`slack_sdk`, `yaml` must be importable by plain `python3`), the hook **asks on every call, reads included** — it never silently allows. Hook and server must resolve the same profile (`profile_mismatch` otherwise).
- **`bash-slack-gate.py`** — matcher `Bash`: blocks raw `curl slack.com/api/*` and keychain reads of Slack tokens, pointing at `slack_api`; allows binary uploads to `files.slack.com`. It also refuses a shell command that sets the card's mark (a belt: it reads the command text).

One PermissionRequest hook, the same script with `--permission-request` (matcher `mcp__plugin_atlas-slack.*`). Under an organization's policy tier (managed settings, a Team or Enterprise sign-in) Claude Code's built-in `sec-default` holds the PreToolUse `ask` over the card's `allow` and raises the stock dialog after the card. The hook answers `allow` for that second question only when the card left its mark for the call's decision (`--card-approved`, run by the card after «Send» or «Proceed») and the token still covers the call; it prints nothing otherwise, and the stock dialog asks. A core send's decision is consumed by the server at the send. A transitional write's decision is consumed by this answer, because the server does not check it: there the decision serves the second question only, and the gate is still the hook's `ask` and the card. A `decision_fallback` profile gets no answer: there the second question stays. A transitional write in a permission mode outside the profile's `decision_permission_modes` gets no decision and so no answer; a core send in such a mode is denied (`permission_mode_unsafe`). What the engine does with the hook's `ask` in `bypassPermissions` and `dontAsk` was not observed (`CHANGELOG.md`, 0.8.4 and Unreleased).

The trust posture is tamper-evident, not tamper-proof: the decision secret and the journal are readable by the same OS user.

## Current state — 0.8.4

The six message sends run through the core: `chat.postMessage`, `scheduleMessage`, `update`, `postEphemeral`, `meMessage`, `files.uploadV2` (`policy.CORE_METHODS`). Everything else is on the labelled *transitional* path (compact card, today's gate semantics, no journal op, no decision that the server checks): reactions, pins, delete, deleteScheduledMessage, structure (`conversations.*`, usergroups), and the row-1 writes that are not message sends. Identity is checked at the first write per token (0.7.0). The library face executes reads and core sends only; `needs-human` there refuses (`no_decision_adapter`). A context policy may require checks per sender class for core sends to others (`required_checks`, 0.7.3 — refusal `check_missing` with `needed`/`provided`, beside the deny lists; `cicero` is also satisfied by the ledger's plain ✅; a send whose every recipient is on `required_checks_exempt` — bot DMs and bot user ids, 0.8.2 — skips them, marked `checks waived` on the prompt's technical line); `init --policy-path PATH [--pin | --no-pin]` attaches a policy to an existing profile offline; `init --set KEY=VALUE` writes the three mark settings (`attribution_label`, `cc_person`, `cc_label`, 0.8.0) the same way, and `doctor` prints the resulting `marks:` line. Unknown future method names still fall to the transitional heuristic (`KNOWN_ISSUES.md` GATE-003); the effect registry grows as names appear (slack_sdk 3.46 added 16 rows, 3.47 added 15 — the admin API refused, reads included).

Tests: `python3 -m pytest -q tests/` — level 1 (fake transports, no secrets) plus 8 e2e tests gated by `SLACK_E2E=1`. The version history with what each release changed: `CHANGELOG.md`.
