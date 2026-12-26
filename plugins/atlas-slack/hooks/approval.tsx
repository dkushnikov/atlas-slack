/**
 * atlas-slack approval card — a Claude Code function-hooks module (mod).
 *
 * Why: the stock permission dialog for an MCP tool prints the whole tool input as
 * JSON (method, params, provenance with the decision token) and cuts the hook's
 * human text to three lines, so the person approves a blob (seen live, 2026-10-31).
 *
 * What: on `tool.check` for `slack_api`, when the engine's verdict is `ask` and the
 * call is a core send (chat.postMessage, chat.scheduleMessage, chat.update, chat.postEphemeral,
 * chat.meMessage, files.uploadV2 — slice 2), the mod asks the person itself through
 * `$.ui.ask` (the engine's AskUserQuestion dialog; a mod may not call that tool any
 * other way — "host check"). The *question text* is the whole card — the one part
 * of that dialog a mod controls (option hints and previews added by a `ui.render`
 * rewrite are never drawn; live checks 2026-10-31).
 *
 * The card, per the owner's sketch: where to (name · chat / thread / thread + channel ·
 * now), from whom (voice and mark), intention (from the ledger), the text (≤ 2000) —
 * for an edit «Было / Станет» (the prior text comes from the gate's `было:` line, read by
 * the door, not claimed by the agent), for an upload the file and its comment,
 * for an ephemeral the one viewer —
 * then one line of the door's own checks (icon · name · mark), one line of what the
 * context declared it checked (shown, not judged — A2) and one of what it did not.
 * Marks: ✅ verified · 🟡 declared / skipped / built-in policy · 🔴 missing, not
 * found, mismatch. No comm / op ids: they live in the journal and the result line.
 * Language follows the gate's prompt (profile `language`): ru or en.
 *
 * «Send» → allow: the call runs exactly as the PreToolUse hook rewrote it (the
 * decision token travels inside `e.input`, live-verified 2026-10-31). «No», a
 * dismissed dialog → deny; text typed under «Type something» is an edit request: a
 * deny whose reason carries the words, so the model reworks and asks again. A deny
 * before the call means nothing reaches Slack. Any failure of the mod falls back to
 * the stock dialog (`next(e)` replay), never to an allow. Reads are untouched. A native
 * notification goes out before the dialog.
 *
 * A transitional write (a reaction, a pin, a delete, structure) gets a compact card: the action in
 * words, the place and the people by name, «was / becomes» for a topic, a description or a rename, the
 * message behind a reaction, a pin or a delete, and every remaining param. The names of users and
 * channels come from the gate's `facts:` line (`src/atlas_slack/facts.py`); an id the gate did not look
 * up (a user group, a file) stays as it is. Before, the card showed every id raw (seen 2026-12-16).
 *
 * Under an organization's policy tier (managed settings, a Team or Enterprise sign-in) the
 * engine's built-in sec-default holds the PreToolUse hook's `ask` over this module's `allow`
 * and raises the stock dialog after the card: two questions for one send (seen 2026-12-07).
 * So after «Send» on a core card, and after «Proceed» on a compact card, the module leaves a
 * mark for the decision it approved (`mcp-slack-gate.py --card-approved`), and the plugin's
 * PermissionRequest hook answers that second question for a call that carries the mark. A mark
 * that cannot be left costs nothing but the second question. A call with no decision in it (a
 * `decision_fallback` profile, a permission mode the profile does not list) leaves no mark:
 * there the second question stays.
 *
 * The door line of the compact card is one yellow sign. The decision of a transitional write
 * answers the second question only: no server checks it, and no operation row is journaled.
 * A green binding sign would promise a check that nothing performs.
 */
import type { EngineInterface, Register } from 'claude-code'

const SLACK_API = 'mcp__plugin_atlas-slack_atlas-slack__slack_api'
export const HEADER = 'Slack'
export const TEXT_CAP = 2000       // 43 of 44 production sends fit (2026-10-31); longer → tail + Pane later

export const OK = '✅'
export const WARN = '🟡'
export const BAD = '🔴'

type Lang = 'ru' | 'en'

// The sign that opens an action line: only one with emoji presentation by default (two cells in every
// renderer). The engine counts a sign with text presentation, such as U+1F3F7, as one cell and re-syncs
// the column after it (raw pty bytes, 2026-12-16); a terminal that draws it wide puts the next word on it.
// The wastebasket of the delete lines predates this note.
const L: Record<Lang, Record<string, string>> = {
  ru: {
    yes: 'Отправить', no: 'Нет', ask: 'Отправить?',
    to: 'Кому:    ', from: 'От кого: ', intention: 'Намерение: ', text: 'Текст:',
    chat: 'в чат', thread: 'в тред', threadChannel: 'в тред + в канал', now: 'сейчас',
    edit: '✏️ правка сообщения от {when}', ephemeral: '👁 видно только {user}', meFmt: '/me', upload: '📎 файл',
    was: 'Было:', becomes: 'Станет:', wasUnread: '⚠ не прочитано', file: 'Файл:    ', noComment: '(без комментария)',
    botVoice: '(голос бота)', personVoice: '(твоим голосом, пометка 💙 {bot})',
    more: 'ещё {n} симв. — полный текст в транскрипте выше', noText: '(без текста: {n} blocks)', inThread: '(в тред {ts})',
    door: 'Дверь:  ', addressee: '👤 адресат', unresolved: 'id не распознан', voice: '🎙 голос', bot: 'бот', person: '{sender} + 💙',
    binding: '🔏 привязка', journal: '📓 журнал', policy: '📜 политика', builtin: 'встроенная строгая', cicero: '🎯 Cicero', resend: '🔁 повтор',
    waived: '🧾 проверки', waivedWhy: 'сняты политикой (у адресата нет читателя-человека)',
    declared: 'Контекст проверил:  ', nothing: 'ничего не заявлено', missing: 'Не проверено:       ',
    defaultSender: 'ты', defaultBot: 'бот', defaultBotVoice: 'Голос бота.', defaultPersonVoice: 'Твоим голосом.',
    blocks: 'Blocks ({n}):', blockHidden: '[блок {type} — не отображается на карточке; полный payload в вызове инструмента выше]',
    lblCicero: 'Cicero (голос и контекст)', lblRecipient: 'адресат и регистр', lblVoice: 'голос', lblDisclosure: 'раскрытие участия ассистента',
    lblMark: 'пометка', lblPolicyRow: 'строка политики', lblSources: 'источники',
    notify: 'atlas-slack: нужно решение',
    do: 'Выполнить', doAsk: 'Выполнить?', action: 'Действие: ', byBot: 'от бота', byYou: 'от тебя (твой аккаунт)', where: 'Где:      ', when: 'Когда:    ', message: 'сообщение', user: 'для',
    transitional: '🟡 переходный путь: сервер не проверяет решение, журнала операции нет',
    mReactAdd: '👍 поставить реакцию :{name}:', mReactRemove: '👎 убрать реакцию :{name}:', mDelete: '🗑 удалить сообщение',
    mPinAdd: '📌 закрепить сообщение', mPinRemove: '📌 открепить сообщение',
    mOpen: '💬 открыть личный чат (DM)', mOpenGroup: '💬 открыть групповой чат (group DM)', mReopen: '💬 открыть чат заново',
    openNote: 'Создаёт чат или открывает существующий. Сообщение не отправляется.',
    mUnschedule: '🗑 отменить отложенное сообщение',
    mTopic: '📋 сменить тему канала', mPurpose: '📝 сменить описание канала', mRename: '🔤 переименовать канал',
    mInvite: '➕ пригласить в канал', mKick: '➖ убрать из канала', mJoin: '📥 вступить в канал', mLeave: '📤 выйти из канала',
    mArchive: '📦 отправить канал в архив', mUnarchive: '📦 вернуть канал из архива',
    mCreate: '🆕 создать канал #{name}', private: '(приватный)', mMark: '📖 отметить прочитанным',
    mFileDelete: '🗑 удалить файл', mFilePublic: '🌐 открыть файл по публичной ссылке', mFilePrivate: '🔒 закрыть публичную ссылку на файл',
    publicNote: 'Файл сможет открыть любой, у кого есть ссылка, без входа в Slack.',
    mFilePublish: '📎 завершить загрузку файла', mReminder: '⏰ создать напоминание',
    mBookmarkAdd: '🔖 добавить закладку в канал', mBookmarkEdit: '🔖 изменить закладку канала', mBookmarkRemove: '🔖 удалить закладку канала',
    mGroupMembers: '👥 заменить состав группы', groupNote: 'Заменяет весь состав: в группе останутся только перечисленные.',
    mProfile: '🪪 изменить профиль', mPresence: '🟢 сменить статус присутствия на {presence}',
    mSnooze: '🔕 включить «не беспокоить» на {num_minutes} мин.', mSnoozeEnd: '🔔 снять паузу уведомлений', mDndEnd: '🔔 выключить «не беспокоить»',
    mOther: 'Slack write: {method}',
    withWho: 'С кем:    ', whom: 'Кого:     ', wasLine: 'Было:     ', becomesLine: 'Станет:   ', empty: '(пусто)',
    messageAt: 'сообщение от {when}', msgNoText: '(без текста: вложение или блоки)', msgUnread: 'текст сообщения не прочитан',
    andMore: 'и ещё {n}', paramsHead: 'Параметры:', notAnId: 'не id', notRead: 'не прочитано', notGiven: 'не задано',
    denyNo: 'atlas-slack: отклонено на карточке — ничего не отправлено',
    denyDismissed: 'atlas-slack: диалог одобрения закрыт (Esc) — ничего не отправлено; спроси человека, что делать дальше',
    denyEdit: 'atlas-slack: правка с карточки — «{t}». Ничего не отправлено: перепиши сообщение с учётом правки и вызови отправку снова (новая карточка).',
  },
  en: {
    yes: 'Send', no: 'No', ask: 'Send?',
    to: 'To:      ', from: 'From:    ', intention: 'Intention: ', text: 'Text:',
    chat: 'in chat', thread: 'in thread', threadChannel: 'in thread + channel', now: 'now',
    edit: '✏️ edit of the message from {when}', ephemeral: '👁 visible only to {user}', meFmt: '/me', upload: '📎 file',
    was: 'Was:', becomes: 'Becomes:', wasUnread: '⚠ not read', file: 'File:    ', noComment: '(no comment)',
    botVoice: '(bot voice)', personVoice: '(your voice, marked 💙 {bot})',
    more: '{n} more chars — full text in the transcript above', noText: '(no text: {n} blocks)', inThread: '(thread {ts})',
    door: 'Door:   ', addressee: '👤 recipient', unresolved: 'id unresolved', voice: '🎙 voice', bot: 'bot', person: '{sender} + 💙',
    binding: '🔏 binding', journal: '📓 journal', policy: '📜 policy', builtin: 'built-in strict', cicero: '🎯 Cicero', resend: '🔁 resend',
    waived: '🧾 checks', waivedWhy: 'waived by policy (no human reader)',
    declared: 'Context checked:  ', nothing: 'nothing declared', missing: 'Not checked:      ',
    defaultSender: 'you', defaultBot: 'the bot', defaultBotVoice: 'Bot voice.', defaultPersonVoice: 'In your voice.',
    blocks: 'Blocks ({n}):', blockHidden: '[{type} block — not rendered on the card; full payload in the tool call above]',
    lblCicero: 'Cicero (voice and context)', lblRecipient: 'recipient and register', lblVoice: 'voice', lblDisclosure: 'disclosure of the assistant',
    lblMark: 'mark', lblPolicyRow: 'policy row', lblSources: 'sources',
    notify: 'atlas-slack: decision needed',
    do: 'Proceed', doAsk: 'Proceed?', action: 'Action:  ', byBot: 'by the bot', byYou: 'by you (your account)', where: 'Where:   ', when: 'When:    ', message: 'message', user: 'for',
    transitional: '🟡 transitional path: the server does not check the decision, no operation journal',
    mReactAdd: '👍 add reaction :{name}:', mReactRemove: '👎 remove reaction :{name}:', mDelete: '🗑 delete a message',
    mPinAdd: '📌 pin a message', mPinRemove: '📌 unpin a message',
    mOpen: '💬 open a DM', mOpenGroup: '💬 open a group DM', mReopen: '💬 reopen a conversation',
    openNote: 'Creates the conversation or opens the existing one. No message is sent.',
    mUnschedule: '🗑 cancel a scheduled message',
    mTopic: '📋 set the channel topic', mPurpose: '📝 set the channel description', mRename: '🔤 rename the channel',
    mInvite: '➕ invite to the channel', mKick: '➖ remove from the channel', mJoin: '📥 join the channel', mLeave: '📤 leave the channel',
    mArchive: '📦 archive the channel', mUnarchive: '📦 unarchive the channel',
    mCreate: '🆕 create the channel #{name}', private: '(private)', mMark: '📖 mark as read',
    mFileDelete: '🗑 delete a file', mFilePublic: '🌐 open a file by a public link', mFilePrivate: '🔒 revoke the public link of a file',
    publicNote: 'Anyone with the link can open the file, without signing in to Slack.',
    mFilePublish: '📎 complete a file upload', mReminder: '⏰ add a reminder',
    mBookmarkAdd: '🔖 add a channel bookmark', mBookmarkEdit: '🔖 edit a channel bookmark', mBookmarkRemove: '🔖 remove a channel bookmark',
    mGroupMembers: '👥 replace the members of a user group', groupNote: 'Replaces the whole member list: only the people named here stay.',
    mProfile: '🪪 change the profile', mPresence: '🟢 set presence to {presence}',
    mSnooze: '🔕 turn on Do Not Disturb for {num_minutes} min', mSnoozeEnd: '🔔 end the notification snooze', mDndEnd: '🔔 turn off Do Not Disturb',
    mOther: 'Slack write: {method}',
    withWho: 'With:    ', whom: 'Who:     ', wasLine: 'Was:     ', becomesLine: 'Becomes: ', empty: '(empty)',
    messageAt: 'the message of {when}', msgNoText: '(no text: an attachment or blocks)', msgUnread: 'the message text was not read',
    andMore: 'and {n} more', paramsHead: 'Parameters:', notAnId: 'not an id', notRead: 'not read', notGiven: 'not given',
    denyNo: 'atlas-slack: declined on the card — nothing was sent',
    denyDismissed: 'atlas-slack: the approval dialog was closed (Esc) — nothing was sent; ask the person what to do next',
    denyEdit: 'atlas-slack: edit from the person — «{t}». Nothing was sent: rework the message with this edit and call the send again (a new card).',
  },
}

type SlackInput = {
  method?: string
  as_bot?: boolean
  params?: {
    channel?: string; text?: string; thread_ts?: string; reply_broadcast?: unknown; blocks?: unknown[]; post_at?: unknown
    ts?: unknown; user?: unknown; file?: unknown; content?: unknown; filename?: unknown; title?: unknown
    initial_comment?: unknown; attribution?: unknown; file_uploads?: unknown[]
  }
  provenance?: { comm_id?: string; checks?: Record<string, unknown>; sources?: unknown[]; origin?: string; resend?: boolean; decision?: unknown }
}

/** The gate's prompt without the engine's own prefix, split into its lines. */
const LANG_RE = /^lang: (ru|en)$/
/** The profile language the gate attached to a transitional reason (a `lang:` line of its trailer, above the
 *  `facts:` line; absent = en). */
export function reasonLang(reason: string | undefined): Lang | undefined {
  const m = (reason ?? '').split('\n').map(l => LANG_RE.exec(l.trimEnd())).find(Boolean)
  return m ? (m[1] as Lang) : undefined
}

function gateLines(reason: string | undefined): string[] {
  const raw = (reason ?? '').replace(/^Hook '[^']*' (?:blocked this action|requires approval[^:]*): /, '')
  return raw.split('\n').map(l => l.trimEnd()).filter(l => l.length > 0 && !LANG_RE.test(l))
}

// "<sender> → <target>: “…” | сообщение ниже (N симв.) | message below (N chars) | blocks | 📎 <file> [+ “…” | + комментарий ниже (…)]. <voice sentence> Отправить?|Send?"
const WHAT = '(?:“[\\s\\S]*?”|сообщение ниже \\(\\d+ [^)]*\\)|message below \\(\\d+ [^)]*\\)|комментарий ниже \\(\\d+ [^)]*\\)|comment below \\(\\d+ [^)]*\\)|blocks)'
const SENTENCE = new RegExp(
  '^(.+?) → (.+?): (?:' + WHAT + '|📎 [^\\n]+?(?: \\+ ' + WHAT + ')?)\\.\\s*(.*?)\\s*(Отправить\\?|Send\\?)\\s*$',
)
// `ledger: …` / `intention: …` lines the gate adds when a ledger dir is configured (ledger.py);
// `было: …` / `was: …` — the prior text of a chat.update, read by the door before the prompt.
const LEDGER_RE = /^ledger: (✅|☑|⚠) (.*)$/
const INTENTION_RE = /^intention: (.+)$/
const WAS_RE = /^(?:было|was): (.*)$/

// Content checks a send to others is expected to declare; absent ones are listed as not done. A ledger
// audit (`cicero`) is expected only where the profile has a ledger (the gate then prints a ledger line);
// a host without that workflow is never told it skipped it.
const EXPECTED_CHECKS = ['recipient', 'disclosure']
const CHECK_KEY: Record<string, string> = {
  cicero: 'lblCicero', recipient: 'lblRecipient', voice: 'lblVoice', disclosure: 'lblDisclosure',
  mark: 'lblMark', policy_row: 'lblPolicyRow', sources: 'lblSources',
}
const MARK: Record<string, string> = { '✅': OK, '☑': WARN, '⚠': BAD }

function fmt(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
}

export function buildCard(input: SlackInput, reason: string | undefined): string {
  const lines = gateLines(reason)
  const first = lines[0] ?? ''
  const m = SENTENCE.exec(first)
  const lang: Lang = m?.[4] === 'Отправить?' || (!m && /Отправить\?/.test(first)) ? 'ru' : 'en'
  const t = L[lang]
  const asBot = Boolean(input.as_bot)
  const sender = m?.[1] ?? (asBot ? t.defaultBot : t.defaultSender)
  const botName = /💙 (\S+?)\.?$/.exec(m?.[3] ?? '')?.[1] ?? t.defaultBot!
  const targetRaw = (m?.[2] ?? input.params?.channel ?? '?')
  const unresolved = /\(unresolved\)/.test(targetRaw) || !m
  const target = targetRaw.replace(
    / \(в тред\)| \+ в канал| \(in thread\)| \+ also to the channel| · отложено на .*$| · scheduled for .*$| · правка сообщения от .*$| · edit of the message from .*$| · видно только .*$| · visible only to .*$| · \/me$/g,
    '')

  const method = input.method ?? ''
  const thread = Boolean(input.params?.thread_ts)
  const broadcast = String(input.params?.reply_broadcast ?? '').toLowerCase() === 'true'
  const place = thread ? (broadcast ? t.threadChannel : t.thread) : t.chat
  const editTime = method === 'chat.update' ? (whenText(input.params?.ts, lang) ?? String(input.params?.ts ?? '?')) : ''
  const format = method === 'chat.update' ? fmt(t.edit!, { when: editTime })
    : method === 'chat.postEphemeral' ? fmt(t.ephemeral!, { user: viewerText(targetRaw, lang) ?? String(input.params?.user ?? '?') })
    : method === 'chat.meMessage' ? `${place} · ${t.meFmt}`
    : method === 'files.uploadV2' ? `${t.upload} · ${place}`
    : place
  const when = method === 'chat.scheduleMessage' ? (whenText(input.params?.post_at, lang) ?? String(input.params?.post_at)) : t.now

  const upload = method === 'files.uploadV2'
  const rawText = upload ? input.params?.initial_comment : input.params?.text
  const text = typeof rawText === 'string' ? rawText : ''
  const shown = text.length > TEXT_CAP
    ? text.slice(0, TEXT_CAP).trimEnd() + '\n… ' + fmt(t.more!, { n: text.length - TEXT_CAP })
    : text
  const blocks = Array.isArray(input.params?.blocks) ? input.params!.blocks! : []
  const body = [
    shown.length > 0 ? shown : upload ? t.noComment! : blocks.length ? '' : fmt(t.noText!, { n: 0 }),
    ...(blocks.length ? [fmt(t.blocks!, { n: blocks.length }), ...blocksText(blocks, t)] : []),
  ].filter(l => l.length > 0).join('\n')
  const fileLine = upload ? fileText(input.params ?? {}, targetRaw, m?.[0] ?? first) : null

  const checks = input.provenance?.checks ?? {}
  // Read the gate's trailer from the end: technical line, then intention?, ledger?, ⚠ policy?, checks?;
  // the first line that is none of these is the end of the trailer (message text sits above it).
  let ledgerLine: RegExpExecArray | null = null
  let intention: string | undefined
  let builtin = false
  let was: string | undefined
  let seenLedgerOrBelow = true
  // `class X · policy V · checks waived · …` — the token sits right after the policy on the gate's own last line
  // (required_checks_exempt, 0.8.2); a position, not a substring, so a comm id or a message text cannot forge it
  const tech = (lines[lines.length - 1] ?? '').split(' · ')
  const waived = lines.length > 1 && tech[0]!.startsWith('class ') && tech[1]?.startsWith('policy ') === true
    && tech[2] === 'checks waived'
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!
    if (i === lines.length - 1 && l.startsWith('class ')) continue
    const asLedger: RegExpExecArray | null = !ledgerLine && seenLedgerOrBelow ? LEDGER_RE.exec(l) : null
    if (asLedger) { ledgerLine = asLedger; seenLedgerOrBelow = false; continue }
    const asIntention: RegExpExecArray | null = !ledgerLine && seenLedgerOrBelow && intention === undefined ? INTENTION_RE.exec(l) : null
    if (asIntention) { intention = asIntention[1]; continue }
    if (l.startsWith('⚠') && /полити|policy/.test(l)) { builtin = true; seenLedgerOrBelow = false; continue }
    if (l.startsWith('checks:')) { seenLedgerOrBelow = false; continue }
    // the prior text sits just above checks — one line, read by the door; a second match is message text
    const asWas: RegExpExecArray | null = method === 'chat.update' && was === undefined ? WAS_RE.exec(l) : null
    if (asWas) { was = asWas[1]; seenLedgerOrBelow = false; continue }
    break
  }
  if (!ledgerLine) intention = undefined          // an intention line is only trusted under a ledger line
  // Cicero on the door line comes from the ledger the gate read. The context's own `checks.cicero`
  // claim always stays under «Контекст проверил» — shown, never a ✅.
  const cicero = ledgerLine ? `${t.cicero} ${MARK[ledgerLine[1]!] ?? BAD} ${ledgerLine[2]!.replace(/ · .*$/, '')}` : null

  const door = [
    unresolved ? `${t.addressee} ${BAD} ${t.unresolved}` : `${t.addressee} ${OK}`,
    asBot ? `${t.voice} ${OK} ${t.bot}` : `${t.voice} ${OK} ${fmt(t.person!, { sender })}`,
    `${t.binding} ${OK}`,
    `${t.journal} ${OK}`,
    builtin ? `${t.policy} ${WARN} ${t.builtin}` : `${t.policy} ${OK}`,
    ...(cicero ? [cicero] : []),
    ...(waived ? [`${t.waived} ${WARN} ${t.waivedWhy}`] : []),
    ...(input.provenance?.resend ? [`${t.resend} ${WARN}`] : []),
  ].join(' · ')
  const label = (k: string) => (CHECK_KEY[k] ? t[CHECK_KEY[k]!]! : k)
  const declared = Object.entries(checks).filter(([, v]) => v !== undefined && v !== null && v !== '')
  const done = declared.map(([k, v]) => `${label(k)} — ${String(v)}`)
  const expected = EXPECTED_CHECKS
  const missing = expected.filter(k => !declared.some(([d]) => d === k)).map(label)

  const edit = method === 'chat.update'
  return [
    `${t.to}${target} · ${format} · ${when}`,
    `${t.from}${sender} ${asBot ? t.botVoice : fmt(t.personVoice!, { bot: botName })}`,
    ...(intention ? [`${t.intention}${intention}`] : []),
    ...(fileLine ? [`${t.file}${fileLine}`] : []),
    '',
    ...(edit ? [t.was!, was === undefined ? `${BAD} ${t.wasUnread}` : was.startsWith('⚠') ? `${BAD} ${was.replace(/^⚠\s*/, '')}` : was, '', t.becomes!] : [t.text!]),
    body,
    ...(input.params?.thread_ts && !edit ? [fmt(t.inThread!, { ts: input.params.thread_ts })] : []),
    '',
    `${t.door}${door}`,
    `${t.declared}${done.length ? done.join(' · ') : t.nothing}`,
    ...(missing.length ? [`${t.missing}${BAD} ${missing.join(' · ')}`] : []),
    '',
    t.ask!,
  ].join('\n')
}

type AnyParams = Record<string, unknown>

/** A readable rendering of Block Kit blocks — what the recipient sees instead of `text` (Codex review 2026-10-31).
 *  header / section (+ fields) / context carry their text; divider, image are named; anything else is
 *  flagged as not rendered here, so the person knows what the card does not show. */
export function blocksText(blocks: unknown[], t: Record<string, string>): string[] {
  const txt = (o: unknown): string => (o && typeof o === 'object' && typeof (o as { text?: unknown }).text === 'string')
    ? (o as { text: string }).text : typeof o === 'string' ? o : ''
  const out: string[] = []
  for (const b of blocks) {
    const blk = (b ?? {}) as { type?: string; text?: unknown; fields?: unknown[]; elements?: unknown[]; alt_text?: unknown; title?: unknown }
    switch (blk.type) {
      case 'header': out.push(`# ${txt(blk.text)}`); break
      case 'section': {
        const main = txt(blk.text)
        const fields = Array.isArray(blk.fields) ? blk.fields.map(txt).filter(Boolean) : []
        if (main) out.push(main)
        if (fields.length) out.push(fields.map(f => `• ${f}`).join('\n'))
        if (!main && !fields.length) out.push(fmt(t.blockHidden!, { type: 'section' }))
        break
      }
      case 'context': out.push(Array.isArray(blk.elements) ? blk.elements.map(txt).filter(Boolean).join(' · ') : ''); break
      case 'divider': out.push('———'); break
      case 'image': out.push(`[image: ${txt(blk.alt_text) || txt(blk.title) || '…'}]`); break
      default: out.push(fmt(t.blockHidden!, { type: String(blk.type ?? '?') }))
    }
  }
  return out.filter(l => l.length > 0)
}

// A transitional write the card names in words. `conversations.open` picks its line by what the call
// creates (one person, a group, a reopen). Every other method reads «Slack write: <method>».
const METHOD_KEY: Record<string, string> = {
  'reactions.add': 'mReactAdd', 'reactions.remove': 'mReactRemove', 'chat.delete': 'mDelete',
  'pins.add': 'mPinAdd', 'pins.remove': 'mPinRemove', 'chat.deleteScheduledMessage': 'mUnschedule',
  'conversations.setTopic': 'mTopic', 'conversations.setPurpose': 'mPurpose', 'conversations.rename': 'mRename',
  'conversations.invite': 'mInvite', 'conversations.kick': 'mKick', 'conversations.join': 'mJoin',
  'conversations.leave': 'mLeave', 'conversations.archive': 'mArchive', 'conversations.unarchive': 'mUnarchive',
  'conversations.create': 'mCreate', 'conversations.mark': 'mMark',
  'files.delete': 'mFileDelete', 'files.sharedPublicURL': 'mFilePublic', 'files.revokePublicURL': 'mFilePrivate',
  'files.completeUploadExternal': 'mFilePublish', 'reminders.add': 'mReminder',
  'bookmarks.add': 'mBookmarkAdd', 'bookmarks.edit': 'mBookmarkEdit', 'bookmarks.remove': 'mBookmarkRemove',
  'usergroups.users.update': 'mGroupMembers', 'users.profile.set': 'mProfile', 'users.setPresence': 'mPresence',
  'dnd.setSnooze': 'mSnooze', 'dnd.endSnooze': 'mSnoozeEnd', 'dnd.endDnd': 'mDndEnd',
}
// The people of a call get their own line where they are the point of it; elsewhere they sit in «Where».
const WHO_ROLE: Record<string, 'withWho' | 'whom'> = {
  'conversations.open': 'withWho', 'conversations.invite': 'whom', 'conversations.kick': 'whom',
  'usergroups.users.update': 'whom',
}
// A line under the people that says what the call does beyond its name.
const NOTE_KEY: Record<string, string> = {
  'conversations.open': 'openNote', 'files.sharedPublicURL': 'publicNote', 'usergroups.users.update': 'groupNote',
}
// method → the param with the new value; `facts.was` carries the value it replaces under the same key
const STATE_FIELD: Record<string, string> = {
  'conversations.setTopic': 'topic', 'conversations.setPurpose': 'purpose', 'conversations.rename': 'name',
}
const ID_KEYS = ['channel', 'channel_id', 'channels', 'users', 'user', 'user_id', 'user_ids']   // facts.py ID_KEYS
export const NAMES_SHOWN = 12     // facts.py MAX_USERS: the gate looks up that many people
export const PARAM_CAP = 300      // one remaining param on its line

/** What the gate read for a transitional write (`src/atlas_slack/facts.py`): names for the ids in the
 *  call, the state a structure write replaces, the message a reaction, a pin or a delete points at. */
export type Facts = {
  names?: Record<string, string>
  unresolved?: string[]
  was?: Record<string, string>
  was_error?: string
  msg?: { by?: string; bot?: boolean; text?: string }
  msg_error?: string
}

// One line of the reason. `s` lets `.` cross a line separator that JSON leaves raw inside a string.
const FACTS_RE = /^facts: (\{.*\})$/s
// The shapes of a user and a channel id: what the gate looks up (facts.py `_USER_RE`, `_CHANNEL_RE`).
const ID_RE = /^[UWCDG][A-Z0-9]{2,}$/

/** An own property only: a param named `constructor` or `__proto__` must not read the object's prototype. */
function own<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  return map !== undefined && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
}

// Characters that reorder or hide text and show nothing themselves: the bidi marks, embeddings, overrides
// and isolates, the zero-width space, the word joiner, the byte-order mark. Built from code points, so the
// source holds none of them. The joiners of emoji and of scripts that need them (U+200C, U+200D) stay.
const UNSEEN = new RegExp('[' + [0x200b, 0x200e, 0x200f, 0x2060, 0xfeff].map(c => String.fromCharCode(c)).join('')
  + String.fromCharCode(0x202a) + '-' + String.fromCharCode(0x202e)
  + String.fromCharCode(0x2066) + '-' + String.fromCharCode(0x2069) + ']', 'g')

/** A value on one line of the card: no line break, no control character, no unseen mark. A caller's text
 *  must not start a line that looks like the card's own, move the cursor, or reorder what the person reads. */
function oneLine(s: string): string {
  return s.replace(UNSEEN, '').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** A value that may run over lines: control characters and unseen marks go, and every further line is
 *  indented under the first, so none of them can pose as a labelled line of the card. */
function block(s: string, indent: string): string {
  return s.replace(UNSEEN, '').replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]+/g, ' ')
    .split('\n').map(l => l.trim()).filter(l => l.length > 0).join('\n' + indent)
}

function stringMap(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out: Record<string, string> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'string') out[k] = x
  return out
}

/** The gate's `facts:` line. Only the reason's last line counts: the gate writes its facts there, below
 *  a sentence it folded into one line, so a param cannot put a line of that form in that place. A reason
 *  that ends otherwise (an older gate, a gate error) gives no facts, and the card shows the ids as they
 *  are — a missing name is safe, a forged one is not. */
export function reasonFacts(reason: string | undefined): Facts {
  const lines = (reason ?? '').split('\n').map(l => l.trimEnd()).filter(l => l.length > 0)
  const m = FACTS_RE.exec(lines[lines.length - 1] ?? '')
  if (!m) return {}
  try {
    const o = JSON.parse(m[1]!) as Record<string, unknown> | null
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const msg = o.msg && typeof o.msg === 'object' && !Array.isArray(o.msg) ? (o.msg as Record<string, unknown>) : undefined
    return {
      names: stringMap(o.names),
      unresolved: Array.isArray(o.unresolved) ? o.unresolved.filter((x): x is string => typeof x === 'string') : undefined,
      was: stringMap(o.was),
      was_error: typeof o.was_error === 'string' ? o.was_error : undefined,
      msg: msg ? {
        by: typeof msg.by === 'string' ? msg.by : undefined, bot: msg.bot === true,
        text: typeof msg.text === 'string' ? msg.text : undefined,
      } : undefined,
      msg_error: typeof o.msg_error === 'string' ? o.msg_error : undefined,
    }
  } catch {
    return {}
  }
}

function idList(v: unknown): string[] {
  const raw = typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  return raw.map(oneLine).filter(s => s.length > 0)
}

function isTrue(v: unknown): boolean {
  return v === true || v === 1 || (typeof v === 'string' && ['true', '1'].includes(v.trim().toLowerCase()))
}

/** A Slack message ts as local time; a number that is no Slack ts (before 2000) stays as it is. */
function messageTime(ts: unknown, lang: Lang): string | null {
  const n = typeof ts === 'number' ? ts : typeof ts === 'string' ? Number(ts) : NaN
  return Number.isFinite(n) && n >= 946684800 ? whenText(n, lang) : null
}

export const CORE_METHODS = new Set(['chat.postMessage', 'chat.scheduleMessage', 'chat.update', 'chat.postEphemeral',
  'chat.meMessage', 'files.uploadV2'])

/** The viewer's name the gate resolved (« · видно только <name>» / « · visible only to <name>»). */
function viewerText(targetRaw: string, lang: Lang): string | null {
  const m = (lang === 'ru' ? / · видно только (.+)$/ : / · visible only to (.+)$/).exec(targetRaw)
  return m?.[1] ?? null
}

/** The upload's file as the gate named it («📎 doc.pdf (120.5 KB)»), else from the params. */
function fileText(params: NonNullable<SlackInput['params']>, _targetRaw: string, sentence: string): string {
  const m = /📎 ([^\n]+?)(?: \+ (?:“|сообщение ниже|комментарий ниже|message below|comment below)|\.\s)/.exec(sentence)
  if (m?.[1]) return m[1]
  if (typeof params.file === 'string') return String(params.filename ?? params.title ?? params.file.split('/').pop())
  if (typeof params.content === 'string') return `${String(params.filename ?? params.title ?? 'snippet')} (${params.content.length})`
  if (Array.isArray(params.file_uploads)) return `${params.file_uploads.length} files`
  return '?'
}

function whenText(postAt: unknown, lang: Lang): string | null {
  const n = typeof postAt === 'number' ? postAt : typeof postAt === 'string' ? Number(postAt) : NaN
  if (!Number.isFinite(n) || n <= 0) return null
  try {
    return new Date(n * 1000).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  } catch {
    return new Date(n * 1000).toISOString()
  }
}

/** A compact card for a write outside the door core (today's gate semantics).
 *
 *  What it shows, in this order: the action in words and the voice · where (the channel by name, the
 *  message by its time and author, with one line of its text under it) · the people on their own line
 *  where they are the point of the call · a note where the method does more than its name says · «was /
 *  becomes» for a topic, a description, a rename · when · the text · every param no line above showed ·
 *  the door line.
 *
 *  User and channel ids become names through the gate's `facts:` line. An id the gate looked up and could
 *  not resolve is marked; a token in an id param that is no id is marked too, so a caller's word cannot
 *  read as a name; an id the gate did not look up (a user group, a file, a reason without facts) stays as
 *  it is. No param is hidden: what has no line of its own is listed under «Parameters». Every value from
 *  the call or from the facts is printed on one line, or indented under its label: only the card's own
 *  lines start with a label. The text block is the one exception: it is the message, as on the core card. */
export function buildTransitionalCard(method: string, params: AnyParams, asBot: boolean, reason: string | undefined, langHint?: Lang): string {
  const lines = gateLines(reason).filter(l => !FACTS_RE.test(l))
  const facts = reasonFacts(reason)
  const lang: Lang = langHint ?? 'en'
  const t = L[lang]
  const indent = ' '.repeat(t.where!.length)
  const used = new Set<string>(['_raw'])
  const name = (raw: string): string => {
    const id = oneLine(raw)
    const known = own(facts.names, id)
    if (known !== undefined) return oneLine(known)
    if (!ID_RE.test(id)) return `${id} ${BAD} ${t.notAnId}`
    return facts.unresolved?.includes(id) ? `${id} ${BAD} ${t.unresolved}` : id
  }
  const people = (ids: string[]): string => {
    const shown = ids.slice(0, NAMES_SHOWN).map(name).join(', ')
    return ids.length > NAMES_SHOWN ? `${shown} ${fmt(t.andMore!, { n: ids.length - NAMES_SHOWN })}` : shown
  }

  const users = idList(params.users)
  const key = method === 'conversations.open'
    ? (users.length > 1 ? 'mOpenGroup' : users.length === 1 ? 'mOpen' : 'mReopen')
    : own(METHOD_KEY, method)
  const template = key ? t[key]! : t.mOther!
  const vars: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') vars[k] = oneLine(v)
    else if (typeof v === 'number') vars[k] = v
  }
  vars.method = oneLine(method)
  for (const m of template.matchAll(/\{(\w+)\}/g)) used.add(m[1]!)
  let what = fmt(template, vars)
  if (method === 'conversations.create' && isTrue(params.is_private)) {
    what += ` ${t.private}`
    used.add('is_private')
  }

  const place: string[] = []
  const channel = params.channel ?? params.channel_id
  if (typeof channel === 'string' && channel) {
    place.push(name(channel))
    used.add('channel')
    used.add('channel_id')
  }
  const who = [...users, ...(typeof params.user === 'string' ? idList(params.user) : [])]
  if (users.length) used.add('users')
  if (typeof params.user === 'string') used.add('user')
  const role = own(WHO_ROLE, method)
  if (who.length && !role) place.push(`${t.user} ${people(who)}`)
  const ts = params.timestamp ?? params.ts
  let quote: string | null = null
  if (typeof ts === 'string' || typeof ts === 'number') {
    used.add('timestamp')
    used.add('ts')
    const at = messageTime(ts, lang)
    const by = facts.msg?.by ? oneLine(facts.msg.by) : facts.msg?.bot ? t.bot! : ''
    place.push((at ? fmt(t.messageAt!, { when: at }) : `${t.message} ${oneLine(String(ts))}`) + (by ? ` (${by})` : ''))
    const text = facts.msg?.text ? oneLine(facts.msg.text) : ''
    if (facts.msg) quote = text ? `«${text}»` : t.msgNoText!
    else if (facts.msg_error) quote = `${BAD} ${t.msgUnread}`
  }
  if (typeof params.thread_ts === 'string') {
    place.push(fmt(t.inThread!, { ts: messageTime(params.thread_ts, lang) ?? oneLine(params.thread_ts) }))
    used.add('thread_ts')
  }

  const field = own(STATE_FIELD, method)
  const change: string[] = []
  if (field) {
    used.add(field)
    const show = (v: string): string => {
      const shown = field === 'name' ? oneLine(v) : block(v, indent)
      return shown.length === 0 ? t.empty! : field === 'name' ? `#${shown}` : shown
    }
    const was = own(facts.was, field)
    if (was !== undefined) change.push(`${t.wasLine}${show(oneLine(was))}`)
    else if (facts.was_error) change.push(`${t.wasLine}${BAD} ${t.notRead}`)
    const next = params[field]
    // a call without the new value is not a call that empties it
    change.push(`${t.becomesLine}${typeof next === 'string' ? show(next) : `${BAD} ${t.notGiven}`}`)
  }

  const whenRaw = method === 'chat.scheduleMessage' ? params.post_at : method === 'reminders.add' ? params.time : undefined
  const when = whenRaw === undefined || whenRaw === null ? null
    : (whenText(whenRaw, lang) ?? (typeof whenRaw === 'string' && oneLine(whenRaw) ? oneLine(whenRaw) : null))
  if (when) used.add(method === 'reminders.add' ? 'time' : 'post_at')
  const text = typeof params.text === 'string' ? params.text : typeof params.initial_comment === 'string' ? params.initial_comment : ''
  if (text) used.add(typeof params.text === 'string' ? 'text' : 'initial_comment')
  const shown = text.length > TEXT_CAP ? text.slice(0, TEXT_CAP).trimEnd() + '\n… ' + fmt(t.more!, { n: text.length - TEXT_CAP }) : text

  const rest = Object.entries(params)
    .filter(([k, v]) => !used.has(k) && v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `  ${oneLine(k)}: ${paramText(k, v, name, t)}`)
  const noteKey = own(NOTE_KEY, method)
  const note = noteKey ? t[noteKey]! : null
  // the gate's own sentence stays only where it says more than the action line does (a gate error, a hint)
  const gate = (lines[0] ?? '').replace(/\s*\((transitional|переходн)[^)]*\)\s*$/, '')
  return [
    `${t.action}${what} · ${asBot ? t.byBot : t.byYou}`,
    ...(place.length ? [`${t.where}${place.join(' · ')}`] : []),
    ...(quote ? [`${indent}${quote}`] : []),
    ...(who.length && role ? [`${t[role]}${people(who)}`] : []),
    ...(note ? [`${indent}${note}`] : []),
    ...change,
    ...(when ? [`${t.when}${when}`] : []),
    ...(shown ? ['', t.text!, shown] : []),
    ...(rest.length ? ['', t.paramsHead!, ...rest] : []),
    ...(gate && !key && gate !== fmt(t.mOther!, { method }) ? ['', gate] : []),
    '',
    `${t.door!.trimEnd().padEnd(t.where!.length)}${t.transitional}`,
    '',
    t.doAsk!,
  ].join('\n')
}

/** One param the card has no line for: ids by name, anything else on one line; a cut says how much it left out. */
function paramText(key: string, v: unknown, name: (id: string) => string, t: Record<string, string>): string {
  if (ID_KEYS.includes(key)) {
    const ids = idList(v)
    if (ids.length) return ids.map(name).join(', ')
  }
  const flat = oneLine(typeof v === 'string' ? v : JSON.stringify(v) ?? String(v))
  return flat.length > PARAM_CAP ? flat.slice(0, PARAM_CAP).trimEnd() + '… ' + fmt(t.more!, { n: flat.length - PARAM_CAP }) : flat
}

/** The language of a built card (its last line is the question). */
export function cardLang(card: string): Lang {
  return card.endsWith(L.ru.ask!) || card.endsWith(L.ru.doAsk!) ? 'ru' : 'en'
}

export const MARK_MODE = '--card-approved'

/** The card's word to the door that «Send» or «Proceed» was answered for this decision. Best effort: the
 *  journal refuses a token it does not know; without the mark a policy tier's second question still asks. */
async function leaveCardMark($: EngineInterface, decision: unknown): Promise<void> {
  if (decision === undefined || decision === null) return
  try {
    await $.process.run(['python3', `${$.plugin.root}/hooks/mcp-slack-gate.py`, MARK_MODE],
      { stdin: JSON.stringify({ decision }), timeoutMs: 10000 })
  } catch {
    // no mark: the stock dialog asks a second time where a policy tier holds the hook's ask
  }
}

export const register: Register = on => {
  let lastLang: Lang = 'en'
  on('tool.check', { tool: SLACK_API }, async ($, e, next) => {
    const verdict = await next(e)
    if (verdict.decision !== 'ask') return verdict
    const input = (e.input ?? {}) as SlackInput
    const method = input.method ?? ''
    if (!method || method.startsWith('_')) return verdict
    const core = CORE_METHODS.has(method)
    // A transitional reason has no sentence in the profile's language; its language comes from the gate's `lang:` line
    // (a non-default profile language), else from the core prompt we saw last, else en (the profile default).
    const card = core
      ? buildCard(input, verdict.reason)
      : buildTransitionalCard(method, (input.params ?? {}) as AnyParams, Boolean(input.as_bot), verdict.reason, reasonLang(verdict.reason) ?? lastLang)
    const t = L[cardLang(card)]
    if (core) lastLang = cardLang(card)
    try {
      await $.ui.notify(card.split('\n')[0] ?? 'Slack send', { title: t.notify! })
    } catch {
      // a notification is a courtesy, never a gate
    }
    let answer: string
    try {
      answer = await $.ui.ask(card, { options: [core ? t.yes! : t.do!, t.no!], header: HEADER })
    } catch (err) {
      // Esc / a closed dialog: the engine's own error text is long and machine-shaped (MC session
      // finding 2026-10-31); the model only needs to know that nothing was sent.
      const why = err instanceof Error ? err.message : String(err)
      try { $.ui.log(`atlas-slack: approval dialog dismissed — ${why.slice(0, 200)}`, { to: 'debug' }) } catch { /* a log is a courtesy */ }
      return { decision: 'deny', reason: t.denyDismissed! }
    }
    if (answer === (core ? t.yes : t.do)) {
      // a core send and a transitional write alike: the mark is for the decision the gate put into the call
      await leaveCardMark($, input.provenance?.decision)
      return { decision: 'allow', reason: 'atlas-slack: approved on the card' }
    }
    if (answer === t.no || answer.trim() === '') {
      return { decision: 'deny', reason: t.denyNo! }
    }
    // Anything typed under «Type something» is an edit request: nothing is sent; the model reads it
    // as the tool error, reworks the text and comes back with a fresh card.
    return { decision: 'deny', reason: fmt(t.denyEdit!, { t: answer.trim() }) }
  }).catch(($, e, next) => (next.called ? next(e) : { decision: 'ask', reason: 'atlas-slack card failed — stock dialog' }))
}
