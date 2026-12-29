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
 * now), from whom (voice and mark), intention (from the ledger), the text (as much as `ASK_CAP` leaves) —
 * for an edit «Было / Станет» (the prior text comes from the gate's `prior:` line, or from its `было:` line where the
 * gate writes no `prior:` line; the door read it, the agent does not claim it), for an upload the file and its comment,
 * for an ephemeral the one viewer —
 * then one line of the door's own checks (icon · name · mark; for a target that reads `group DM …` the recipient mark
 * is green only where the gate says on its technical line that it read the members, `TECH_MEMBERS`), one line of what the
 * context declared it checked (shown, not judged — A2) and one of what it did not.
 * Marks: ✅ verified · 🟡 declared / skipped / built-in policy · 🔴 missing, not
 * found, mismatch. No comm / op ids: they live in the journal and the result line.
 * Language follows the gate's prompt (profile `language`): ru or en.
 *
 * «Send» → allow: the call runs exactly as the PreToolUse hook rewrote it (the
 * decision token travels inside `e.input`, live-verified 2026-10-31). «No», a
 * dismissed dialog → deny; text typed under «Type something» is an edit request: a
 * deny whose reason carries the words, so the model reworks and asks again. A deny
 * before the call means nothing reaches Slack. These failures deny the call: even the shortest card over
 * the limit, a print of more than `MAX_PRINT_ROWS` rows, a print call that throws, every throw of
 * `$.ui.ask`. Other caught failures do not deny, among them: a throw of `$.ui.notify` (a courtesy: the card still comes)
 * and a card mark that cannot be left (it costs only the second question under a policy tier). An error
 * that the handler does not catch falls back to the stock dialog (`next(e)` replay), never to an allow.
 * Reads are untouched. A native notification goes out before the dialog.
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
 *
 * Every card fits the engine's limit on one question (`ASK_CAP`) by the module's count. Claude Code 2.1.358
 * refuses a longer question and draws no dialog (seen 2026-12-28: a text of 1,662 characters made a card of
 * 2,244). The dialog counts a question in its own way: it writes a class of characters as `<U+XXXX>`
 * and counts that, so the module measures a card with `askLength`, not with `.length`. The module knows that
 * class as far as it was measured: a character that the dialog rewrites and the module does not know can still
 * make the dialog refuse a card near the limit. Then the deny says that Claude Code refused it (`denyRefused`),
 * and nothing is sent. A card
 * that is shown carries its head lines, its door lines and its question whole, and it claims nothing the
 * module did not do. The module cuts the message text first (a text that is no longer than its own «shown» line
 * stays whole): the card says «показано X из Y знаков» under the part it shows, and that line is never cut. A card that is still too long gets a last guard
 * (`fitQuestion`): it shortens only the lines between the text and the door lines (blocks, the thread
 * line, params). A compact card cuts a long param at `PARAM_CAP` and says how much it left out.
 *
 * What a card cuts, the module prints whole into the transcript first (`printRows`, `$.ui.log`, one call per
 * line), then shows the card: the message text, a line cut at `PARAM_CAP` (a param of either card, the JSON
 * of a block the card has no words for, the fields of a block or an attachment that its words do not carry, a path
 * or another field of a file of `file_uploads`), the text of a snippet that the card cuts at `SNIPPET_CAP` or
 * `SNIPPET_ROWS`, the whole card where the last guard shortened it, and four things that the head of a card cuts
 * (`above`): the people of a call past `NAMES_SHOWN`, the prior text of an edit past `WAS_CAP`, the message behind a
 * delete past `QUOTE_CAP`, and the path of an upload past `PARAM_CAP`. The message behind a reaction or a pin is not
 * printed: the card says how much of it it shows. A core card renders the `blocks` and the `attachments` of the call in words (`blocksText`,
 * `attachmentsText`). It shows what an upload holds: the path of the file as the call names it on disk, the text of a
 * snippet (`snippetLines`: its head on the card, the whole text printed first where the card cuts it) and each file of
 * `file_uploads` (`uploadsText`). Every param of the call that no line of the card shows stands under «Parameters»
 * (`paramLine`), as on the compact card. What a card still does not show is in KNOWN_ISSUES.md, CARD-004. Where the module cannot keep
 * its print, it shows no card and denies the call with a reason that names the cause: even the shortest card
 * runs over the limit, the print needs more than `MAX_PRINT_ROWS` rows, or a `$.ui.log` call of the print
 * threw. (Under 2.1.358 `$.ui.log` returns even where a hook on `ui.log` fails, so such a failure does not
 * reach the module.)
 *
 * `$.ui.ask` throws for more than one cause: an Esc, a question the engine refused, a session with no
 * question tool. The deny reason names the cause that the start of the engine's reason shows
 * (`askFailure`), never a cause it did not check.
 */
import type { EngineInterface, Register } from 'claude-code'

const SLACK_API = 'mcp__plugin_atlas-slack_atlas-slack__slack_api'
export const HEADER = 'Slack'
/** The longest question the engine's question dialog (AskUserQuestion) takes, as the dialog counts it.
 *  Claude Code 2.1.358 refuses a longer one with an InputValidationError and draws no dialog: 2,000 is drawn,
 *  2,001 is refused (lab, 2026-12-28). 2.1.341 had no such rule. Every card that this module hands to `$.ui.ask`
 *  counts at most this by the module's count of the dialog's rule (`askLength`). Two kinds of number stand in the
 *  module's texts, each in its own unit. The length of a card against this limit: the module's count of the
 *  dialog's rule (`askLength`). The characters of a text or a param («показано X из Y знаков»,
 *  «не показано N знаков», «ещё N симв.»): JavaScript `.length`, where a character outside the BMP, as most emoji
 *  are, is two. */
export const ASK_CAP = 2000
/** The most of a message text that a card shows, in `.length` (the unit of «показано X»). An upper bound only: on
 *  a real card the question limit (`ASK_CAP`, shared with the head and the door lines) cuts the text sooner. */
export const TEXT_CAP = 2000
/** The longest part of one text line in one `$.ui.log` call of the full text printed above a cut card, by the
 *  module's count (`askLength`). The terminal draws the first 2,000 characters of one call (a remote surface
 *  10,000), so a part stays below that. */
export const LOG_PART = 1900
/** The most rows that the module prints above a card, its head rows included. The classic (non-fullscreen)
 *  renderer of 2.1.358 drew only the last 200 rows of a 300-row print before the card (lab, 2026-12-28): the first
 *  rows were on screen nowhere. A print that needs more rows gets no card: the module denies the call. */
export const MAX_PRINT_ROWS = 150

export const OK = '✅'
export const WARN = '🟡'
export const BAD = '🔴'

type Lang = 'ru' | 'en'

// The sign that opens an action line: only one with emoji presentation by default (two cells in every
// renderer). The engine counts a sign with text presentation, such as U+1F3F7, as one cell and re-syncs
// the column after it (raw pty bytes, 2026-12-16); a terminal that draws it wide puts the next word on it.
// The wastebasket of the delete lines predates this note.
// One string holds a character that the measure counts as rewritten: the pencil of `edit` (U+270F with the selector
// U+FE0F). Without the selector the pencil has text presentation, so it stays. The dialog drew it as the emoji, not
// as `<U+FE0F>` (lab, 2026-12-28); `askLength` still counts its selector as 8, which costs an edit card 7 characters
// of the text's room.
const L: Record<Lang, Record<string, string>> = {
  ru: {
    yes: 'Отправить', no: 'Нет', ask: 'Отправить?',
    to: 'Кому:    ', from: 'От кого: ', intention: 'Намерение: ', text: 'Текст:',
    chat: 'в чат', thread: 'в тред', threadChannel: 'в тред + в канал', now: 'сейчас',
    edit: '✏️ правка сообщения от {when}', ephemeral: '👁 видно только {user}', meFmt: '/me', upload: '📎 файл',
    was: 'Было:', becomes: 'Станет:', wasUnread: '⚠ не прочитано', file: 'Файл:    ', noComment: '(без комментария)',
    botVoice: '(голос бота)', personVoice: '(твоим голосом, пометка 💙 {bot})',
    more: 'ещё {n} симв. — полный текст в транскрипте выше', noText: '(без текста: {n} blocks)', inThread: '(в тред {ts})',
    shownOf: 'показано {x} из {y} знаков — полный текст в транскрипте выше',
    cardCut: 'карточка сокращена до предела Claude Code: не показано {n} знаков — полная карточка в транскрипте выше',
    fullHead: 'полный текст сообщения, {y} знаков; на карточке ниже показано {x}',
    fullCardHead: 'полная карточка, {y} знаков по счёту плагина; Claude Code показывает не больше {cap}, карточка ниже сокращена',
    fullParamHead: 'полное значение {key}, {y} знаков; на карточке ниже показано {x}',
    shownOnly: 'показано {x} из {y} знаков',
    shownOfFirst: 'показано {x} из первых {y} знаков, которые прочитала дверь, — они в транскрипте выше; сообщение длиннее',
    fullPriorHead: 'прежний текст сообщения, {y} знаков; на карточке ниже показано {x}',
    fullPriorHeadFirst: 'прежний текст сообщения: первые {y} знаков, которые прочитала дверь (сообщение длиннее); на карточке ниже показано {x}',
    fullQuoteHead: 'сообщение целиком, {y} знаков; на карточке ниже показано {x}',
    fullQuoteHeadFirst: 'сообщение: первые {y} знаков, которые прочитала дверь (сообщение длиннее); на карточке ниже показано {x}',
    fullPeopleHead: 'все люди вызова, {y}; на карточке ниже названо {x}',
    door: 'Дверь:  ', addressee: '👤 адресат', unresolved: 'id не распознан', voice: '🎙 голос', bot: 'бот', person: '{sender} + 💙',
    membersUnread: 'состав не прочитан', declaredDiffer: 'объявленные люди не совпали с составом по id', namedUnread: 'названо без чтения состава',
    namedByProfile: 'названо профилем, вид чата не прочитан',
    onDisk: 'на диске: ', snippet: 'Текст сниппета ({n} знаков):', files: 'Файлы ({n}):', fileSnippet: 'сниппет, {n} знаков',
    fileRest: 'ещё в файле (JSON): {rest}', partPath: 'путь файла', longKey: '{key}… (вместе с именем)',
    binding: '🔏 привязка', journal: '📓 журнал', policy: '📜 политика', builtin: 'встроенная строгая', cicero: '🎯 Cicero', resend: '🔁 повтор',
    waived: '🧾 проверки', waivedWhy: 'сняты политикой (у адресата нет читателя-человека)',
    declared: 'Контекст проверил:  ', nothing: 'ничего не заявлено', missing: 'Не проверено:       ',
    defaultSender: 'ты', defaultBot: 'бот', defaultBotVoice: 'Голос бота.', defaultPersonVoice: 'Твоим голосом.',
    blocks: 'Blocks ({n}):', attachments: 'Attachments ({n}):',
    blockJson: '[блок {type}, JSON] {json}', blockRest: 'ещё в блоке (JSON): {rest}', attRest: 'ещё во вложении (JSON): {rest}',
    listRaw: '{key} (не список, как пришло): {raw}', button: 'кнопка', restKey: '{key}: прочие поля',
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
    andMore: 'и ещё {n} — все {total} в транскрипте выше', paramsHead: 'Параметры:', notAnId: 'не id', notRead: 'не прочитано', notGiven: 'не задано',
    denyNo: 'atlas-slack: отклонено на карточке — ничего не отправлено',
    denyDismissed: 'atlas-slack: диалог одобрения закрыт (Esc) — ничего не отправлено; спроси человека, что делать дальше',
    denyRefused: 'atlas-slack: Claude Code отказался показать карточку одобрения ({why}) — ничего не отправлено. Не сокращай и не дели текст из-за этого отказа: карточку строит плагин, а не ты. Не делай этот вызов снова, пока человек не скажет: передай ему эту причину.',
    denyNoTool: 'atlas-slack: Claude Code ответил, что в этой сессии нет инструмента вопросов (AskUserQuestion), поэтому карточку одобрения показать нельзя — ничего не отправлено. Так было в запуске без терминала. Скажи это человеку: отправка работает из сессии во вкладке терминала.',
    denyNoAnswer: 'atlas-slack: карточка одобрения не получила ответа ({why}) — ничего не отправлено; спроси человека, что делать дальше',
    denyFixed: 'atlas-slack: самая короткая карточка, какую может собрать модуль, — {n} знаков по его счёту при пределе Claude Code в {cap}: шапка, текст или строка «показано X из Y», строка о сокращении карточки (если ей есть что сокращать), строки двери и вопрос. Поэтому карточки нет — ничего не отправлено. Не сокращай текст сообщения, blocks или attachments: в этом числе текст уже занимает не больше одной строки «показано X из Y», а blocks и attachments в него не входят. Если длинные твои собственные заявленные проверки (provenance.checks), сократи их и вызови отправку снова. Если длинное что-то другое (строка intention: в файле ledger, имя адресата или файла, новая тема, описание или название, люди вызова, цитата сообщения, прежний текст правки), скажи это человеку и ничего не меняй.',
    denyRows: 'atlas-slack: над карточкой пришлось бы напечатать {parts} — всего {n} строк при пределе {max}, поэтому карточки нет — ничего не отправлено. Скажи это человеку и сделай то, что он выберет.',
    partText: 'текст сообщения', partParam: 'значение параметра {key}', partCard: 'всю карточку', partRows: '{what} ({n} строк)',
    partPrior: 'прежний текст сообщения', partQuote: 'сообщение, на которое указывает вызов', partPeople: 'список людей вызова',
    denyPrint: 'atlas-slack: то, что карточка сокращает, не удалось напечатать над карточкой, поэтому карточки нет — ничего не отправлено; спроси человека, что делать дальше',
    denyRowsHeld: 'Этот текст уже стоит в Slack: вызов его не укоротит, и эта дверь не покажет для него карточку.',
    quote: '«{why}»', noReason: 'Claude Code не назвал причину',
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
    shownOf: 'shown {x} of {y} characters — full text in the transcript above',
    cardCut: 'card shortened to the Claude Code limit: {n} characters not shown — the full card is in the transcript above',
    fullHead: 'the full message text, {y} characters; the card below shows {x}',
    fullCardHead: 'the full card, {y} characters by the plugin\'s count; Claude Code shows at most {cap}, so the card below is shortened',
    fullParamHead: 'the full value of {key}, {y} characters; the card below shows {x}',
    shownOnly: 'shown {x} of {y} characters',
    shownOfFirst: 'shown {x} of the first {y} characters, which the door read — they are in the transcript above; the message is longer',
    fullPriorHead: 'the prior text of the message, {y} characters; the card below shows {x}',
    fullPriorHeadFirst: 'the prior text of the message: the first {y} characters, which the door read (the message is longer); the card below shows {x}',
    fullQuoteHead: 'the whole message, {y} characters; the card below shows {x}',
    fullQuoteHeadFirst: 'the message: the first {y} characters, which the door read (the message is longer); the card below shows {x}',
    fullPeopleHead: 'all the people of the call, {y}; the card below names {x}',
    door: 'Door:   ', addressee: '👤 recipient', unresolved: 'id unresolved', voice: '🎙 voice', bot: 'bot', person: '{sender} + 💙',
    membersUnread: 'members not read', declaredDiffer: 'the declared people do not match the members by id', namedUnread: 'named without a read of the members',
    namedByProfile: 'named by the profile, kind of chat not read',
    onDisk: 'on disk: ', snippet: 'Snippet text ({n} characters):', files: 'Files ({n}):', fileSnippet: 'snippet, {n} characters',
    fileRest: 'also in the file (JSON): {rest}', partPath: 'the path of the file', longKey: '{key}… (with its name)',
    binding: '🔏 binding', journal: '📓 journal', policy: '📜 policy', builtin: 'built-in strict', cicero: '🎯 Cicero', resend: '🔁 resend',
    waived: '🧾 checks', waivedWhy: 'waived by policy (no human reader)',
    declared: 'Context checked:  ', nothing: 'nothing declared', missing: 'Not checked:      ',
    defaultSender: 'you', defaultBot: 'the bot', defaultBotVoice: 'Bot voice.', defaultPersonVoice: 'In your voice.',
    blocks: 'Blocks ({n}):', attachments: 'Attachments ({n}):',
    blockJson: '[{type} block, JSON] {json}', blockRest: 'also in the block (JSON): {rest}', attRest: 'also in the attachment (JSON): {rest}',
    listRaw: '{key} (not a list, as it came): {raw}', button: 'button', restKey: '{key}: other fields',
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
    andMore: 'and {n} more — all {total} are in the transcript above', paramsHead: 'Parameters:', notAnId: 'not an id', notRead: 'not read', notGiven: 'not given',
    denyNo: 'atlas-slack: declined on the card — nothing was sent',
    denyDismissed: 'atlas-slack: the approval dialog was closed (Esc) — nothing was sent; ask the person what to do next',
    denyRefused: 'atlas-slack: Claude Code refused to show the approval card ({why}) — nothing was sent. Do not shorten or split the text because of this refusal: the plugin builds the card, not you. Do not make this call again until the person says so: tell the person this reason.',
    denyNoTool: 'atlas-slack: Claude Code says this session has no question tool (AskUserQuestion), so no approval card can be shown — nothing was sent. Seen in a run without a terminal. Tell the person so: the send works from a session in a terminal tab.',
    denyNoAnswer: 'atlas-slack: the approval card got no answer ({why}) — nothing was sent; ask the person what to do next',
    denyFixed: 'atlas-slack: the shortest card the module can build is {n} characters by its count against the Claude Code limit of {cap}: the head, the text or its «shown X of Y» line, the line that says the card is shortened (where it has lines to shorten), the door lines and the question. So there is no card — nothing was sent. Do not shorten the message text, the blocks or the attachments: in that number the text already takes no more than its one line «shown X of Y», and the blocks and the attachments are not in it. If your own declared checks (provenance.checks) are long, shorten them and call the send again. If anything else is long (the intention: line of the ledger file, a recipient or a file name, a new topic, description or name, the people of the call, a quoted message, the prior text of an edit), tell the person and change nothing.',
    denyRows: 'atlas-slack: the module would have to print {parts} above the card — {n} rows in all, against a limit of {max} — so there is no card and nothing was sent. Tell the person and do what the person chooses.',
    partText: 'the message text', partParam: 'the value of the param {key}', partCard: 'the whole card', partRows: '{what} ({n} rows)',
    partPrior: 'the prior text of the message', partQuote: 'the message that the call points at', partPeople: 'the list of the people of the call',
    denyPrint: 'atlas-slack: what the card cuts could not be printed above the card, so there is no card — nothing was sent; ask the person what to do next',
    denyRowsHeld: 'That text stands in Slack already: no change to the call makes it shorter, and this door shows no card for it.',
    quote: '"{why}"', noReason: 'Claude Code named no reason',
    denyEdit: 'atlas-slack: edit from the person — «{t}». Nothing was sent: rework the message with this edit and call the send again (a new card).',
  },
}

type SlackInput = {
  method?: string
  as_bot?: boolean
  params?: {
    channel?: string; text?: string; thread_ts?: string; reply_broadcast?: unknown; blocks?: unknown; post_at?: unknown
    attachments?: unknown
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
// The payload may be empty: the door read a message with no text (`gateLines` drops the space after the colon).
const WAS_RE = /^(?:было|was):(?: (.*))?$/
// `prior: {json}` — the whole prior text of a chat.update, on the line directly above the gate's `was:` line
// (gate.py `prior_line`). `s` lets `.` cross a line separator inside a JSON string (this gate escapes them). The module
// reads the line only where the technical line carries `TECH_PRIOR` in its place: a gate that writes the line
// writes it for every edit, so the line above `was:` is then the gate's own and never a line of the message text.
const PRIOR_RE = /^prior: (\{.*\})$/s
const TECH_PRIOR = 'prior json'
// `members read` or `members differ` in the next place of the technical line (gate.py TECH_MEMBERS, TECH_MEMBERS_DIFFER):
// the people of a group DM in the sentence are its members, as the gate read them from Slack for this prompt, and
// `members differ` says that, by user id, the call's own list of people is not those members (an entry that is no user
// id cannot be compared, and counts). A place, as for TECH_PRIOR. Without the token the card does not take the people
// of a target that reads `group DM …` as read by the door: a gate of before the token named them from the call's own
// list. The card knows a group DM only by those words of the gate. Beside a gate of before the token, a chat that the
// profile names itself stands under that name alone, and is marked as any named channel is (this gate writes
// `KIND_UNREAD` after such a name where it could not read what kind of chat it is: below).
const TECH_MEMBERS = 'members read'
const TECH_MEMBERS_DIFFER = 'members differ'
const GROUP_DM = /^group DM /
// The gate's words after a name of the profile's own for a chat whose kind it could not read (names.py KIND_UNREAD):
// the chat may be a group DM, and nobody read its members. The words stand at the end of the target, with ordinary
// spaces; a name cannot hold them, because the gate writes no ordinary space inside a name.
const KIND_UNREAD = / \(kind not read\)$/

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

/** Something that a card cut and the module prints whole: its key, its whole value, and how many characters
 *  (`.length`) of that value the card shows. A line cut at `PARAM_CAP`, with its value as the card's line writes it:
 *  a param (of a compact card; of a core card under «Parameters», where a name past `KEY_SHOWN` is part of the
 *  value), the JSON of a block the card has no words for (`blocks[2]`), the fields of a block or an attachment that
 *  its words do not carry (`blocks[2]: other fields`), a path or the other fields of a file of `file_uploads`. Or the
 *  text of a snippet as it came, with its line breaks, where the card shows only its head (`content`,
 *  `file_uploads[1].content`). */
export type CutParam = { key: string; value: string; shown: number }

/** Something that the head of a card cuts and the module prints whole above the card: the people of a call past
 *  `NAMES_SHOWN`, the prior text of an edit past `WAS_CAP`, the message behind a delete past `QUOTE_CAP`, the path of
 *  an upload past `PARAM_CAP`. `what`
 *  names it in the deny of a print that is too long; `rows` are the rows of the print, its head row first. `held`
 *  marks a text that stands in Slack already (the prior text, the message of a delete): no change to the call makes
 *  its print shorter, and the deny of a print that is too long says so. The last guard never cuts a head line, so
 *  this print stands beside the whole card's print, not inside it. */
export type AbovePrint = { what: string; rows: string[]; held?: boolean }

/** A card as the module asks it, and what it cuts.
 *  - `card`: the question; `''` where `over` is set. `lang`: the card's language.
 *  - `text`, `shown`: the message text, and how many of its characters (`.length`) the card shows.
 *  - `full`: the card with nothing cut in its text and its middle lines, only where the last guard shortened it.
 *  - `params`: the lines that the card cut at `PARAM_CAP`, only where some were cut.
 *  - `above`: what the head of the card cuts, only where it cut something.
 *  - `over`: set where even the shortest card the module can build runs over `ASK_CAP`; its value is that card's
 *    length by the module's count (`askLength`). That card is the head, the text or its «shown X of Y» line, the
 *    note that the card is shortened (where it has lines to shorten), the door lines and the question. Then there
 *    is no card: the module denies the call. */
export type CardPlan = { card: string; lang: Lang; text: string; shown: number; full?: string; params?: CutParam[]
  above?: AbovePrint[]; over?: number }

/** The plan of a card from its parts: the head (down to the text's label), the message text (or the words for no
 *  text), the lines that the last guard may shorten (blocks, the thread line, params), and the door lines with the
 *  question. `fullMiddle` is the middle with nothing cut, for `full`. The text gets the room, in the module's count,
 *  that the other lines leave of `ASK_CAP`. */
function planParts(head: string[], text: string, noText: string, middle: string[], door: string[], lang: Lang,
  fullMiddle: string[] = middle): CardPlan {
  const t = L[lang]
  const fitted = text.length > 0
    ? fitText(text, ASK_CAP - joinedLength(head) - joinedLength([...middle, ...door]) - 2, t)
    : { body: noText, shown: 0 }
  // the shown text and its «shown X of Y» line belong to the top: the last guard never cuts them
  const top = [...head, ...(fitted.body ? [fitted.body] : [])]
  const fit = fitQuestion(top, middle, door, t)
  if (fit.over !== undefined) return { card: '', lang, text, shown: fitted.shown, over: fit.over }
  if (!fit.cut) return { card: fit.card, lang, text, shown: fitted.shown }
  const whole = text.length > 0 ? text : noText
  return { card: fit.card, lang, text, shown: fitted.shown, full: [...head, ...(whole ? [whole] : []), ...fullMiddle, ...door].join('\n') }
}

// The characters that the question dialog of Claude Code 2.1.358 rewrites as `<U+XXXX>` before it counts a question.
// The module takes two things as the class: these code-point ranges, and every code point with no character assigned
// (`UNASSIGNED`). Measured one by one on the real engine with a lab plugin, 2026-12-28, each between two letters:
// 22 named characters (U+00AD, U+034F, U+0600, U+061C, U+115F, U+180E, U+200B to U+200E, U+202E, U+2028, U+2029,
// U+2060, U+2066, U+3164, U+FE00, U+FE0F, U+FEFF, U+FFA0, U+FFF9, U+E0061) and 9 unassigned code points (U+0378,
// U+2065, U+FDD0, U+FFFE, U+1FFFE, U+E1000, U+FFFFE, U+10FFFE, U+10FFFF; the last two cost 8, `REWRITE_COST_SIX_DIGITS`).
// U+1107F is a member by another lab cell. The rest of the ranges is read
// from lists in the engine's binary, not seen. So the module knows the class as far as it was measured: a character
// that the dialog rewrites and the module does not know can still make the dialog refuse a card near the limit. The
// deny then says that Claude Code refused the card (`denyRefused`), and nothing is sent.
// The module counts more than the dialog in two places, and each costs the card 7 characters of room. The dialog keeps
// a character of the class inside an emoji sequence (a heart with its selector, a keycap, a family joined by U+200D, a
// tag flag; the module's own pencil U+270F U+FE0F was drawn raw too), and it adds nothing for a `<U+` that is not a
// whole literal form. The module does no emoji detection and counts both. A card that it never cuts can then get no
// card (the shortest-card deny) where the dialog would still have shown it.
// The source holds none of the characters. The ranges rise and do not overlap: `inClass` stops at the first range
// above the character, and then asks whether it is unassigned.
export const REWRITTEN: ReadonlyArray<readonly [number, number]> = [
  [0x00ad, 0x00ad], [0x034f, 0x034f], [0x0600, 0x0605], [0x061c, 0x061c], [0x06dd, 0x06dd], [0x070f, 0x070f],
  [0x0890, 0x0891], [0x08e2, 0x08e2], [0x115f, 0x1160], [0x17b4, 0x17b5], [0x180b, 0x180f], [0x200b, 0x200f],
  [0x2028, 0x202e], [0x2060, 0x206f], [0x3164, 0x3164], [0xfe00, 0xfe0f], [0xfeff, 0xfeff], [0xffa0, 0xffa0],
  [0xfff0, 0xfffb], [0x1107f, 0x1107f], [0x110bd, 0x110bd], [0x110cd, 0x110cd], [0x13430, 0x1343f], [0x16fe4, 0x16fe4],
  [0x1bca0, 0x1bca3], [0x1d173, 0x1d17a], [0xe0000, 0xe0fff],
]
// `BMP_ANSWER` keeps answers drawn from this list, so the list cannot change after the module loads.
for (const range of REWRITTEN) Object.freeze(range)
Object.freeze(REWRITTEN)
/** What the dialog adds to `.length` for one rewritten character, and for one literal text of the rewritten form. */
const REWRITE_COST = 7
/** What the dialog adds for a rewritten character from U+100000 up: its form has six hex digits, ten characters for
 *  two units (`<U+10FFFF>`). Measured for U+10FFFE and U+10FFFF; U+FFFFE, with five digits, adds `REWRITE_COST`. */
const REWRITE_COST_SIX_DIGITS = 8

/** A code point with no character assigned (general category Cn, the noncharacters among them), as the JavaScript
 *  engine that runs the module knows it. A lone surrogate half is Cs, not Cn. */
const UNASSIGNED = /^\p{Cn}$/u

/** Whether a code point is in the class: in a range, or unassigned. */
function inClass(c: number): boolean {
  if (c < 0x00ad) return false
  for (let k = 0; k < REWRITTEN.length; k++) {  // in rising order: a character below a range is in none of the later ones
    const r = REWRITTEN[k]!
    if (c < r[0]) break
    if (c <= r[1]) return true
  }
  return c >= 0x0378 && UNASSIGNED.test(String.fromCodePoint(c))   // nothing below U+0378 is unassigned
}

/** The answer of `inClass` for each code point of the BMP, kept as the module meets it (0 not asked yet, 1 no, 2 yes).
 *  A card is measured many times, most of its characters lie in the BMP, and the test runner of Claude Code runs the
 *  module far slower than plain Bun: without this, one test of 2,200 cards ran past its 5 s. */
const BMP_ANSWER = new Uint8Array(0x10000)

function rewritten(c: number): boolean {
  if (c < 0x00ad) return false
  if (c > 0xffff) return inClass(c)
  let v = BMP_ANSWER[c]!
  if (v === 0) {
    v = inClass(c) ? 2 : 1
    BMP_ANSWER[c] = v
  }
  return v === 2
}

/** True where `s` holds, at `i`, the start of a literal text of the rewritten form: `<U+` or `<u+`. The dialog
 *  rewrites the `<` of a whole literal form (measured: `<U+2028>`, `<u+2028>`, `<U+1F600>`). It adds nothing for
 *  `<U+` alone, `<U+20>` or `<U+2028` with no closing sign; the module counts every `<U+` and `<u+`, which costs room
 *  only. */
function tokenAt(s: string, i: number): boolean {
  return s.charCodeAt(i) === 0x3c && (s.charCodeAt(i + 1) | 0x20) === 0x75 && s.charCodeAt(i + 2) === 0x2b
}

/** The length of a question as the module counts the dialog of Claude Code 2.1.358. The dialog writes a character
 *  of the class (`REWRITTEN` and every unassigned code point) as `<U+XXXX>`: eight characters for one UTF-16 unit,
 *  nine for two units with five hex digits, ten with six (only U+10FFFE and U+10FFFF, both measured). So each adds
 *  `REWRITE_COST`, and one from U+100000 up adds `REWRITE_COST_SIX_DIGITS`. A literal text of that form adds
 *  `REWRITE_COST`: the dialog rewrites its `<`
 *  (every `<U+` and `<u+` is counted here, `tokenAt`). Every other character counts as its `.length`, a lone surrogate
 *  half and a private-use character among them. A card that is 2,000 by `.length` and holds one character of the
 *  class between letters is refused; a soft hyphen inside a word was seen drawn as `<U+00AD>`. */
export function askLength(s: string): number {
  let extra = 0
  for (let i = 0; i < s.length; i++) {
    const u = s.charCodeAt(i)
    if (u < 0x00ad) {                                // the common case: one unit, in no range, never unassigned
      if (u === 0x3c && tokenAt(s, i)) extra += REWRITE_COST
      continue
    }
    const c = s.codePointAt(i)!
    if (rewritten(c)) extra += c >= 0x100000 ? REWRITE_COST_SIX_DIGITS : REWRITE_COST
    if (c > 0xffff) i++
  }
  return s.length + extra
}

/** The longest head of `s` that the module counts as at most `room` (`room` may be below zero: then `''`). It never
 *  ends inside a surrogate pair. Each character costs what `askLength` gives it. A `<` that starts a literal `<U+` or
 *  `<u+` costs its `REWRITE_COST` at once, so a head is never counted for less than `askLength` gives. */
export function headFit(s: string, room: number): string {
  let used = 0
  let i = 0
  while (i < s.length) {
    const u = s.charCodeAt(i)
    let units = 1
    let cost = 1
    if (u < 0x00ad) {
      if (u === 0x3c && tokenAt(s, i)) cost += REWRITE_COST
    } else {
      const c = s.codePointAt(i)!
      if (c > 0xffff) { units = 2; cost = 2 }
      if (rewritten(c)) cost += c >= 0x100000 ? REWRITE_COST_SIX_DIGITS : REWRITE_COST
    }
    if (used + cost > room) break
    used += cost
    i += units
  }
  return s.slice(0, i)
}

/** The joined length of some card lines by the module's count (`[]` is 0). */
function joinedLength(lines: readonly string[]): number {
  return lines.length ? askLength(lines.join('\n')) : 0
}

/** The joined `.length` of some card lines (`[]` is 0): the unit of the counts that a card shows. */
function rawLength(lines: readonly string[]): number {
  return lines.length ? lines.join('\n').length : 0
}

/** The first `n` characters of `s`, never ending on the first half of a surrogate pair. */
function headOf(s: string, n: number): string {
  const head = s.slice(0, Math.max(0, n))
  const last = head.charCodeAt(head.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? head.slice(0, -1) : head
}

/** The message text as a card shows it in `room` characters of the module's count. The text stays whole when the
 *  module counts it within `room` and its `.length` is within `TEXT_CAP`. Otherwise the card shows the text's head
 *  and, under it, a line that says how many of the text's characters (`.length`) it shows («показано X из Y
 *  знаков»). `room` may be less than that line, or below zero: then the card shows the line alone, unless the text
 *  itself counts no more than that line: then the text stays whole, so the shortest card holds the shorter of the two.
 *  The last guard (`fitQuestion`) never cuts the text part: it shortens the lines after it, or there is no card. */
export function fitText(text: string, room: number, t: Record<string, string>): { body: string; shown: number } {
  if (text.length <= TEXT_CAP && askLength(text) <= room) return { body: text, shown: text.length }
  const line = (x: number) => '… ' + fmt(t.shownOf!, { x, y: text.length })
  // a text no longer than its own «shown 0 of Y» line: the cut could only make the card longer
  if (text.length <= TEXT_CAP && askLength(text) <= askLength(line(0))) return { body: text, shown: text.length }
  // the line with X = Y is the longest the line can be: X never exceeds Y. X and Y are `.length` of the text;
  // the room is the module's count, and `TEXT_CAP` bounds the head in `.length`
  const head = headOf(headFit(text, room - askLength(line(text.length)) - 1), TEXT_CAP).trimEnd()
  return { body: head ? `${head}\n${line(head.length)}` : line(0), shown: head.length }
}

/** The last guard on a card's length. A card can run over `ASK_CAP` with its text cut to its «shown» line alone:
 *  long blocks, a long thread line, long params. Then the card keeps `top` (the head, the shown text and its
 *  «shown X of Y» line) and `bottom` (the door lines and the question) whole. Of `middle` it keeps the lines in
 *  order while they fit, then the head of the first line that does not fit. One line after them says how many
 *  characters (`.length`) it left out. Every comparison with `ASK_CAP` is in the module's count (`askLength`).
 *  Where even the shortest card (`top`, that line with the whole middle left out, `bottom`; with no middle: `top`
 *  and `bottom`) runs over `ASK_CAP`, there is no card: `over` is its length by the module's count. */
export function fitQuestion(top: readonly string[], middle: readonly string[], bottom: readonly string[], t: Record<string, string>):
  { card: string; cut: boolean; over?: undefined } | { card?: undefined; cut?: undefined; over: number } {
  const whole = [...top, ...middle, ...bottom].join('\n')
  const counted = askLength(whole)
  if (counted <= ASK_CAP) return { card: whole, cut: false }
  if (middle.length === 0) return { over: counted }
  const note = (n: number) => '… ' + fmt(t.cardCut!, { n })
  // The shortest card the module can build: every middle line left out, and the note that says so. Its note is
  // the longest a note of this card can be (the count of characters left out never exceeds the whole middle).
  // The note counts in `.length`; the room is the module's count.
  const shortest = joinedLength([...top, note(rawLength(middle)), ...bottom])
  if (shortest > ASK_CAP) return { over: shortest }
  let room = ASK_CAP - shortest
  const kept: string[] = []
  for (const l of middle) {
    const cost = askLength(l) + 1
    if (cost <= room) { kept.push(l); room -= cost; continue }
    const part = headFit(l, room - 1)
    if (part.length > 0) kept.push(part)
    break
  }
  const left = rawLength(middle) - rawLength(kept)
  return { card: [...top, ...kept, note(left), ...bottom].join('\n'), cut: true }
}

export function buildCard(input: SlackInput, reason: string | undefined): string {
  return planCard(input, reason).card
}

export function planCard(input: SlackInput, reason: string | undefined): CardPlan {
  const lines = gateLines(reason)
  const first = lines[0] ?? ''
  const m = SENTENCE.exec(first)
  const lang: Lang = m?.[4] === 'Отправить?' || (!m && /Отправить\?/.test(first)) ? 'ru' : 'en'
  const t = L[lang]
  const asBot = Boolean(input.as_bot)
  const sender = m?.[1] ?? (asBot ? t.defaultBot : t.defaultSender)
  // The bot's name after the mark in the gate's own voice sentence: the last thing before the question, or before
  // the gate's «Resend.» sentence. The pattern is held to that end, because the part of the sentence that the card
  // takes for the voice can begin inside the message text (a quoted text with `”.` in it): a mark in the text is not
  // the gate's. The gate writes no ordinary space inside a name, so a name of several words is read whole; a name
  // with ordinary spaces from a gate of before that is not read, and the card says «the bot».
  const botName = /💙 ([^ \n]+?)\.(?: (?:Resend|Повторная отправка)\.)?$/.exec(m?.[3] ?? '')?.[1] ?? t.defaultBot!
  // without the gate's sentence the values come from the call: one line each, whatever they hold
  const targetRaw = m?.[2] ?? oneLine(plain(input.params?.channel ?? '?'))
  const unresolved = /\(unresolved\)/.test(targetRaw) || !m
  const target = targetRaw.replace(
    / \(в тред\)| \+ в канал| \(in thread\)| \+ also to the channel| · отложено на .*$| · scheduled for .*$| · правка сообщения от .*$| · edit of the message from .*$| · видно только .*$| · visible only to .*$| · \/me$/g,
    '')

  const method = typeof input.method === 'string' ? input.method : ''
  const thread = Boolean(input.params?.thread_ts)
  // `true` and `1` are a broadcast for the gate (gate.py), so they are one here. Where the two still read a value
  // differently (spaces around it), the card names the wider place.
  const broadcast = isTrue(input.params?.reply_broadcast)
  const place = thread ? (broadcast ? t.threadChannel : t.thread) : t.chat
  const editTime = method === 'chat.update' ? (whenText(input.params?.ts, lang) ?? oneLine(plain(input.params?.ts ?? '?'))) : ''
  const format = method === 'chat.update' ? fmt(t.edit!, { when: editTime })
    : method === 'chat.postEphemeral' ? fmt(t.ephemeral!, { user: viewerText(targetRaw, lang) ?? oneLine(plain(input.params?.user ?? '?')) })
    : method === 'chat.meMessage' ? `${place} · ${t.meFmt}`
    : method === 'files.uploadV2' ? `${t.upload} · ${place}`
    : place
  const when = method === 'chat.scheduleMessage' ? (whenText(input.params?.post_at, lang) ?? oneLine(plain(input.params?.post_at))) : t.now

  const upload = method === 'files.uploadV2'
  const rawText = upload ? input.params?.initial_comment : input.params?.text
  const text = typeof rawText === 'string' ? rawText : ''
  // The blocks and the attachments of the call, in words. `rich(cap, cut)` gives their lines with every JSON line
  // cut at `cap`: the card takes them cut at `PARAM_CAP`, the print of the whole card takes them whole.
  const cutLines: CutParam[] = []
  const rich = (cap: number, cut?: CutParam[]): string[] => [
    ...listLines('blocks', input.params?.blocks, t, cap, cut),
    ...listLines('attachments', input.params?.attachments, t, cap, cut),
  ]
  const richLines = rich(PARAM_CAP, cutLines)
  const noText = upload ? t.noComment! : richLines.length ? '' : fmt(t.noText!, { n: 0 })
  // the gate's label stands after the target: a name before it that holds a paperclip is not the label
  const afterTarget = m ? first.slice(m[1]!.length + ' → '.length + m[2]!.length) : first
  const fileLine = upload ? (oneLine(fileText(input.params ?? {}, targetRaw, afterTarget)) || '?') : null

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
  const techOwn = lines.length > 1 && tech[0]!.startsWith('class ') && tech[1]?.startsWith('policy ') === true
  const waived = techOwn && tech[2] === 'checks waived'
  // `prior json` right after the policy (and the waiver): this gate writes a `prior:` line above every `was:` line.
  // A position too, for the same reason: every caller-supplied value of the line (a comm id, a param key) sits after it.
  const priorWritten = techOwn && tech[waived ? 3 : 2] === TECH_PRIOR
  const membersToken = techOwn ? tech[2 + (waived ? 1 : 0) + (priorWritten ? 1 : 0)] : undefined
  const membersDiffer = membersToken === TECH_MEMBERS_DIFFER
  const membersRead = membersDiffer || membersToken === TECH_MEMBERS
  let prior: PriorFact | undefined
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
    if (asWas) {
      was = asWas[1] ?? ''
      seenLedgerOrBelow = false
      if (priorWritten && i > 0) prior = priorFact(lines[i - 1]!)
      continue
    }
    break
  }
  if (!ledgerLine) intention = undefined          // an intention line is only trusted under a ledger line
  // Cicero on the door line comes from the ledger the gate read. The context's own `checks.cicero`
  // claim always stays under «Контекст проверил» — shown, never a ✅.
  const cicero = ledgerLine ? `${t.cicero} ${MARK[ledgerLine[1]!] ?? BAD} ${ledgerLine[2]!.replace(/ · .*$/, '')}` : null

  // The recipient mark. Red where the gate marked a part of the target as unresolved, and where by user id the
  // call's own list of people is not the members of the group DM. A target that reads `group DM …` with no word of
  // the gate that it read the members is not green: red where the gate marked it (the read failed), yellow where
  // it did not (a gate of before the token). A name of the profile's own for a chat whose kind the gate could not
  // read is yellow too: the door checked nothing about that chat.
  const groupDm = GROUP_DM.test(target)
  const addressee = membersDiffer ? `${t.addressee} ${BAD} ${t.declaredDiffer}`
    : unresolved ? `${t.addressee} ${BAD} ${groupDm && !membersRead ? t.membersUnread : t.unresolved}`
    : groupDm && !membersRead ? `${t.addressee} ${WARN} ${t.namedUnread}`
    : KIND_UNREAD.test(target) ? `${t.addressee} ${WARN} ${t.namedByProfile}`
    : `${t.addressee} ${OK}`
  const door = [
    addressee,
    asBot ? `${t.voice} ${OK} ${t.bot}` : `${t.voice} ${OK} ${fmt(t.person!, { sender })}`,
    `${t.binding} ${OK}`,
    `${t.journal} ${OK}`,
    builtin ? `${t.policy} ${WARN} ${t.builtin}` : `${t.policy} ${OK}`,
    ...(cicero ? [cicero] : []),
    ...(waived ? [`${t.waived} ${WARN} ${t.waivedWhy}`] : []),
    ...(input.provenance?.resend ? [`${t.resend} ${WARN}`] : []),
  ].join(' · ')
  // an own key only: a check named `constructor` or `__proto__` must not read the table's prototype
  const label = (k: string): string => {
    const known = own(CHECK_KEY, k)
    return known !== undefined ? t[known]! : k
  }
  const declared = Object.entries(checks).filter(([, v]) => v !== undefined && v !== null && v !== '')
  // a declared check is the caller's text: on one line, so it cannot start a line beside the door line
  const done = declared.map(([k, v]) => `${oneLine(label(k))} — ${oneLine(plain(v))}`)
  const expected = EXPECTED_CHECKS
  const missing = expected.filter(k => !declared.some(([d]) => d === k)).map(label)

  const edit = method === 'chat.update'
  // The prior text of an edit, on one line. Where the gate handed over the whole text (`prior`), the card takes it
  // from there and never from the `was:` line, which the gate cuts by a count of its own. A text longer than
  // `WAS_CAP` on its line shows its head and says how much of the text that is, and the module prints the whole text
  // above the card. A prior that the door read is never taken for «not read», whatever sign it starts with; without
  // the gate's `prior:` line the `⚠` of the `was:` line still says so. A message with no text reads «(empty)».
  const above: AbovePrint[] = []
  // The file of an upload as the call names it on disk, under the name that the gate's label gives it: the label
  // shows the name the file is sent under (`filename`, `title`), which need not be the file's own.
  let pathLine: string[] = []
  if (upload && typeof input.params?.file === 'string' && oneLine(input.params.file)) {
    const cutPath: CutParam[] = []
    pathLine = [' '.repeat(t.file!.length) + t.onDisk + cutFlat('file', oneLine(input.params.file), t, PARAM_CAP, cutPath)]
    if (cutPath.length) above.push({ what: t.partPath!, rows: fullParamLog(cutPath[0]!, lang) })
  }
  let wasLines: string[] = []
  if (edit) {
    const flat = was !== undefined && prior ? oneLine(prior.text) : ''
    if (prior && (flat.length > WAS_CAP || prior.truncated)) {
      const shown = headOf(flat, WAS_CAP).trimEnd()
      const y = prior.text.length
      wasLines = [shown, '… ' + fmt(prior.truncated ? t.shownOfFirst! : t.shownOf!, { x: shown.length, y })]
      above.push({ what: t.partPrior!, held: true, rows: [
        fmt(prior.truncated ? t.fullPriorHeadFirst! : t.fullPriorHead!, { y, x: shown.length }), ...logLines(prior.text)] })
    } else if (prior) {
      // the whole text on one line, by the module's own fold: the gate folds in another way, and its `was:` line
      // can be a cut of a text that fits here (a text with marks that show nothing)
      wasLines = [flat === '' ? t.empty! : flat]
    } else {
      wasLines = [was === undefined ? `${BAD} ${t.wasUnread}`
        : was.startsWith('⚠') ? `${BAD} ${was.replace(/^⚠\s*/, '')}`
        : was === '' ? t.empty! : was]
    }
  }
  // The card in four parts: the head down to the text's label, the text, the lines the last guard may shorten,
  // and the door lines with the question. The text gets the room that the other three leave of the limit.
  const head = [
    // where the door line says that the declared people differ, the gate's own mark at the end of the target is left out
    `${t.to}${membersDiffer ? target.replace(/ \(unresolved\)$/, '') : target} · ${format} · ${when}`,
    `${t.from}${sender} ${asBot ? t.botVoice : fmt(t.personVoice!, { bot: botName })}`,
    ...(intention ? [`${t.intention}${intention}`] : []),
    ...(fileLine ? [`${t.file}${fileLine}`, ...pathLine] : []),
    '',
    ...(edit ? [t.was!, ...wasLines, '', t.becomes!] : [t.text!]),
  ]
  const doorLines = [
    '',
    `${t.door}${door}`,
    `${t.declared}${done.length ? done.join(' · ') : t.nothing}`,
    ...(missing.length ? [`${t.missing}${BAD} ${missing.join(' · ')}`] : []),
    '',
    t.ask!,
  ]
  const threadLine = input.params?.thread_ts && !edit ? [fmt(t.inThread!, { ts: oneLine(plain(input.params.thread_ts)) })] : []
  // What an upload holds beside its one file: the text of a snippet, and each file of `file_uploads`.
  const all: AnyParams = isObj(input.params) ? input.params : {}
  const holds = (cap: number, cut?: CutParam[]): string[] => !upload ? [] : [
    ...(typeof all.content === 'string' ? [fmt(t.snippet!, { n: all.content.length }), ...snippetLines('content', all.content, t, cap, cut)] : []),
    ...(Array.isArray(all.file_uploads) ? uploadsText(all.file_uploads, t, cap, cut) : []),
  ]
  // Every param of the call that no line above shows, under «Parameters», as the compact card lists them. A param
  // counts as shown only where this card has a line or a word for its value: `channel` and the `user` of an ephemeral
  // on the first line (a name or the value itself), `post_at` on a scheduled send, `ts` on an edit, `thread_ts` off an
  // edit, `reply_broadcast` where the first line says «thread + channel».
  // Where the gate would not print a value of the call in its sentence (`(not an id)`: a channel or a viewer that is
  // no single token), the first line does not show that value, so it is a param like any other.
  const unprinted = targetRaw.includes('(not an id)')
  const shownKeys = new Set<string>(['_raw'])
  // `blocks` and `attachments` count as shown where the card has lines for them. An empty list has none, and on an
  // edit it is not nothing: it stands under «Parameters».
  for (const key of ['blocks', 'attachments'] as const) if (listLines(key, all[key], t, PARAM_CAP).length > 0) shownKeys.add(key)
  // the first line stands for a channel that is a string; any other value has no place there
  if (!unprinted && typeof all.channel === 'string') shownKeys.add('channel')
  if (typeof rawText === 'string') shownKeys.add(upload ? 'initial_comment' : 'text')
  if (input.params?.thread_ts && !edit) shownKeys.add('thread_ts')
  if (thread && broadcast && !edit && method !== 'chat.postEphemeral') shownKeys.add('reply_broadcast')
  if (method === 'chat.scheduleMessage') shownKeys.add('post_at')
  if (edit) shownKeys.add('ts')
  if (method === 'chat.postEphemeral' && !unprinted && typeof all.user === 'string') shownKeys.add('user')
  if (upload) {
    if (pathLine.length) shownKeys.add('file')
    if (typeof all.content === 'string') shownKeys.add('content')
    if (Array.isArray(all.file_uploads)) shownKeys.add('file_uploads')
  }
  const restParams = Object.entries(all).filter(([k, v]) => !shownKeys.has(k) && v !== undefined && v !== null && v !== '')
  const paramLines = (cap: number, cut?: CutParam[]): string[] => restParams.length === 0 ? [] : [
    '', t.paramsHead!, ...restParams.map(([k, v]) => '  ' + paramLine(k, v, t, cap, cut)),
  ]
  const middle = [...richLines, ...threadLine, ...holds(PARAM_CAP, cutLines), ...paramLines(PARAM_CAP, cutLines)]
  const fullMiddle = cutLines.length
    ? [...rich(Number.POSITIVE_INFINITY), ...threadLine, ...holds(Number.POSITIVE_INFINITY), ...paramLines(Number.POSITIVE_INFINITY)]
    : middle
  return withCuts(planParts(head, text, noText, middle, doorLines, lang, fullMiddle), cutLines, above)
}

/** A value of the call as text, whatever JSON it is: a string as it is, anything else as its JSON. It calls no
 *  method of the value (`String()` of an object whose `toString` is no function throws). */
function plain(v: unknown): string {
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return ''
  }
}

/** A plan with what the card cut beside the text: the lines cut at `PARAM_CAP`, and what the head cut. */
function withCuts(plan: CardPlan, params: CutParam[], above: AbovePrint[]): CardPlan {
  return { ...plan, ...(params.length ? { params } : {}), ...(above.length ? { above } : {}) }
}

/** The whole prior text of an edit, as the gate hands it over on its `prior:` line: the text as the door read it,
 *  and whether the door read only its first characters (`prior.py` reads at most 20,000). */
type PriorFact = { text: string; truncated: boolean }

function priorFact(line: string): PriorFact | undefined {
  const m = PRIOR_RE.exec(line)
  if (!m) return undefined
  try {
    const o = JSON.parse(m[1]!) as Record<string, unknown> | null
    if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.text !== 'string') return undefined
    return { text: o.text, truncated: o.truncated === true }
  } catch {
    return undefined
  }
}

type AnyParams = Record<string, unknown>
type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The path of a field inside its block or its attachment: `accessory.url`, `elements[2].text`. */
const sub = (path: string, k: string): string => (path ? `${path}.${k}` : k)

/** The fields of one block or one attachment that its words on the card do not carry: `path=json` for each. The
 *  card writes them on one line under the words, so no field of the call is missing from the card and the print. */
type Rest = string[]

/** Adds lines to a list one by one: a spread into `push` passes every line as an argument of one call, and a
 *  list of the call's own size (a text of very many lines) can be more than the engine takes. */
function add(out: string[], more: readonly string[]): void {
  for (const l of more) out.push(l)
}

function restPush(rest: Rest, path: string, v: unknown): void {
  rest.push(`${path}=${JSON.stringify(v) ?? String(v)}`)
}

/** Every field of `o` that is not in `known` goes to `rest`. */
function leftover(o: Obj, known: readonly string[], path: string, rest: Rest): void {
  for (const k of Object.keys(o)) {
    if (known.includes(k) || o[k] === undefined || o[k] === null) continue
    restPush(rest, sub(path, k), o[k])
  }
}

/** A field that the card reads as one string: a string, a number or a boolean. Any other value goes to `rest`. */
function str(o: Obj, k: string, path: string, rest: Rest): string {
  const v = o[k]
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v !== undefined && v !== null) restPush(rest, sub(path, k), v)
  return ''
}

/** A text of a block or an attachment that may run over lines: `\r\n` and `\r` become a line break, every other
 *  control character a space. So such a text cannot move the cursor, and each of its lines is a line of the card. */
function lined(s: string): string {
  return s.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ' ')
}

/** The text of a Block Kit text object (`plain_text`, `mrkdwn`), or of a plain string; `path` is the value's own
 *  path. Its `type`, `emoji` and `verbatim` say how Slack draws the text: the card does not show them. */
function textOf(v: unknown, path: string, rest: Rest): string {
  if (typeof v === 'string') return lined(v)
  if (isObj(v) && typeof v.text === 'string') {
    leftover(v, ['type', 'text', 'emoji', 'verbatim'], path, rest)
    return lined(v.text)
  }
  if (v !== undefined && v !== null) restPush(rest, path, v)
  return ''
}

/** An image in words: its alt text and its title, then its address. */
function imageText(o: Obj, path: string, rest: Rest): string {
  const name = [oneLine(str(o, 'alt_text', path, rest)), oneLine(textOf(o.title, sub(path, 'title'), rest))].filter(Boolean).join(' · ')
  const url = oneLine(str(o, 'image_url', path, rest))
  leftover(o, ['type', 'block_id', 'alt_text', 'title', 'image_url'], path, rest)
  return `[image: ${name || '…'}${url ? ` → ${url}` : ''}]`
}

/** One element of a block in words; `path` is its own path inside the block. A text is its text. An image is its alt
 *  text and its address. A button is its label, where a click leads (`url`) and what it sends to the app (`value`,
 *  `action_id`), with its style. An element of any other type is named by its type, and all its fields go to `rest`. */
function elementText(el: unknown, path: string, rest: Rest, t: Record<string, string>): string {
  if (typeof el === 'string') return lined(el)
  if (!isObj(el)) {
    if (el !== undefined && el !== null) restPush(rest, path, el)
    return ''
  }
  switch (el.type) {
    case 'plain_text': case 'mrkdwn': return textOf(el, path, rest)
    case 'image': return imageText(el, path, rest)
    case 'button': {
      const label = oneLine(textOf(el.text, sub(path, 'text'), rest))
      const url = oneLine(str(el, 'url', path, rest))
      const more = ['value', 'action_id', 'style'].map(k => [k, oneLine(str(el, k, path, rest))] as const).filter(([, v]) => v.length > 0)
      leftover(el, ['type', 'text', 'url', 'value', 'action_id', 'style'], path, rest)
      return `[${t.button} «${label}»${url ? ` → ${url}` : ''}${more.map(([k, v]) => ` · ${k}=${v}`).join('')}]`
    }
    default: {
      // a type that is no word goes to `rest` with the other fields: `[?]` alone would lose it
      const type = typeof el.type === 'string' ? oneLine(el.type) : ''
      leftover(el, type ? ['type'] : [], path, rest)
      return `[${type || '?'}]`
    }
  }
}

/** A rich-text style as marks around the text: code, bold, italic, strike. Any other style goes to `rest`. */
function styled(text: string, style: unknown, path: string, rest: Rest): string {
  if (style === undefined || style === null) return text
  if (!isObj(style)) {
    restPush(rest, path, style)
    return text
  }
  leftover(style, ['bold', 'italic', 'strike', 'code'], path, rest)
  let s = text
  if (style.code === true) s = '`' + s + '`'
  if (style.bold === true) s = `*${s}*`
  if (style.italic === true) s = `_${s}_`
  if (style.strike === true) s = `~${s}~`
  return s
}

/** The inline elements of one rich-text part as one text: words with their style marks, a link with its address,
 *  a mention by its id, an emoji by its name. An element of another type goes to `rest`. */
function richInline(els: unknown, path: string, rest: Rest): string {
  if (!Array.isArray(els)) {
    if (els !== undefined && els !== null) restPush(rest, path, els)
    return ''
  }
  return els.map((e, i) => {
    const at = `${path}[${i}]`
    if (!isObj(e)) {
      restPush(rest, at, e)
      return ''
    }
    const style = (s: string): string => styled(s, e.style, sub(at, 'style'), rest)
    switch (e.type) {
      case 'text':
        leftover(e, ['type', 'text', 'style'], at, rest)
        return style(lined(str(e, 'text', at, rest)))
      case 'link': {
        const url = oneLine(str(e, 'url', at, rest))
        const label = lined(str(e, 'text', at, rest))
        leftover(e, ['type', 'url', 'text', 'style'], at, rest)
        return style(label && label !== url ? `${label} (${url})` : url)
      }
      case 'emoji':
        leftover(e, ['type', 'name', 'unicode'], at, rest)
        return `:${oneLine(str(e, 'name', at, rest))}:`
      case 'user':
        leftover(e, ['type', 'user_id', 'style'], at, rest)
        return style(`@${oneLine(str(e, 'user_id', at, rest))}`)
      case 'usergroup':
        leftover(e, ['type', 'usergroup_id', 'style'], at, rest)
        return style(`@${oneLine(str(e, 'usergroup_id', at, rest))}`)
      case 'channel':
        leftover(e, ['type', 'channel_id', 'style'], at, rest)
        return style(`#${oneLine(str(e, 'channel_id', at, rest))}`)
      case 'broadcast':
        leftover(e, ['type', 'range', 'style'], at, rest)
        return style(`@${oneLine(str(e, 'range', at, rest))}`)
      default:
        restPush(rest, at, e)
        return ''
    }
  }).join('')
}

/** A `rich_text` block as lines: a section as its text, a list with a bullet or a number for each item, a quote
 *  with `> ` before each line, preformatted text between code fences. The `border` of a part is how Slack draws it:
 *  the card does not show it. A part of another type goes to `rest`. */
function richTextLines(blk: Obj, rest: Rest): string[] {
  const out: string[] = []
  if (!Array.isArray(blk.elements)) {
    if (blk.elements !== undefined && blk.elements !== null) restPush(rest, 'elements', blk.elements)
    return out
  }
  blk.elements.forEach((el, i) => {
    const at = `elements[${i}]`
    if (!isObj(el)) {
      restPush(rest, at, el)
      return
    }
    const inner = sub(at, 'elements')
    switch (el.type) {
      case 'rich_text_section':
        leftover(el, ['type', 'elements'], at, rest)
        out.push(richInline(el.elements, inner, rest))
        break
      case 'rich_text_list': {
        const known = ['type', 'elements', 'border']
        const ordered = el.style === 'ordered'
        if (ordered || el.style === 'bullet') known.push('style')
        const depth = typeof el.indent === 'number' && el.indent >= 0 && el.indent <= 8 ? el.indent : 0
        if (typeof el.indent === 'number' && depth === el.indent) known.push('indent')
        const offset = typeof el.offset === 'number' && Number.isInteger(el.offset) && el.offset >= 0 ? el.offset : 0
        if (ordered && typeof el.offset === 'number' && offset === el.offset) known.push('offset')
        leftover(el, known, at, rest)
        const items = Array.isArray(el.elements) ? el.elements : []
        if (!Array.isArray(el.elements) && el.elements !== undefined && el.elements !== null) restPush(rest, inner, el.elements)
        items.forEach((item, j) => {
          const it = `${inner}[${j}]`
          let body = ''
          if (isObj(item) && item.type === 'rich_text_section') {
            leftover(item, ['type', 'elements'], it, rest)
            body = richInline(item.elements, sub(it, 'elements'), rest)
          } else restPush(rest, it, item)
          out.push(`${'  '.repeat(depth)}${ordered ? `${offset + j + 1}.` : '•'} ${body}`)
        })
        break
      }
      case 'rich_text_quote':
        leftover(el, ['type', 'elements', 'border'], at, rest)
        out.push(richInline(el.elements, inner, rest).split('\n').map(l => `> ${l}`).join('\n'))
        break
      case 'rich_text_preformatted': {
        const known = ['type', 'elements', 'border']
        if (typeof el.language === 'string') known.push('language')
        leftover(el, known, at, rest)
        out.push('```' + (typeof el.language === 'string' ? oneLine(el.language) : '') + '\n' + richInline(el.elements, inner, rest) + '\n```')
        break
      }
      default:
        restPush(rest, at, el)
    }
  })
  return out
}

/** One block in words, or `[]` where the card has no words for its type. `rest` gets every field of the block that
 *  the words do not carry. A block's `block_id` is its name for the app: the card does not show it. */
function blockWords(blk: Obj, rest: Rest, t: Record<string, string>): string[] {
  const out: string[] = []
  const elements = (): unknown[] => {
    if (Array.isArray(blk.elements)) return blk.elements
    if (blk.elements !== undefined && blk.elements !== null) restPush(rest, 'elements', blk.elements)
    return []
  }
  switch (blk.type) {
    case 'header': {
      leftover(blk, ['type', 'block_id', 'text'], '', rest)
      const title = textOf(blk.text, 'text', rest)
      if (title) out.push(`# ${title}`)
      break
    }
    case 'section': {
      leftover(blk, ['type', 'block_id', 'text', 'fields', 'accessory'], '', rest)
      const main = textOf(blk.text, 'text', rest)
      if (main) out.push(main)
      if (Array.isArray(blk.fields)) {
        const fields = blk.fields.map((f, i) => textOf(f, `fields[${i}]`, rest)).filter(Boolean)
        if (fields.length) out.push(fields.map(f => `• ${f}`).join('\n'))
      } else if (blk.fields !== undefined && blk.fields !== null) restPush(rest, 'fields', blk.fields)
      // what stands beside the section's text: a button with where it leads, an image, a menu
      const beside = elementText(blk.accessory, 'accessory', rest, t)
      if (beside) out.push(`↳ ${beside}`)
      break
    }
    case 'context': {
      leftover(blk, ['type', 'block_id', 'elements'], '', rest)
      const parts = elements().map((el, i) => elementText(el, `elements[${i}]`, rest, t)).filter(Boolean)
      if (parts.length) out.push(parts.join(' · '))
      break
    }
    case 'divider':
      leftover(blk, ['type', 'block_id'], '', rest)
      out.push('———')
      break
    case 'image':
      out.push(imageText(blk, '', rest))
      break
    case 'actions':
      leftover(blk, ['type', 'block_id', 'elements'], '', rest)
      elements().forEach((el, i) => {
        const line = elementText(el, `elements[${i}]`, rest, t)
        if (line) out.push(line)
      })
      break
    case 'rich_text':
      leftover(blk, ['type', 'block_id', 'elements'], '', rest)
      add(out, richTextLines(blk, rest))
      break
    case 'markdown': {
      leftover(blk, ['type', 'block_id', 'text'], '', rest)
      const body = lined(str(blk, 'text', '', rest))
      if (body) out.push(body)
      break
    }
    case 'video': {
      leftover(blk, ['type', 'block_id', 'title', 'video_url', 'description'], '', rest)
      const title = oneLine(textOf(blk.title, 'title', rest))
      const url = oneLine(str(blk, 'video_url', '', rest))
      const about = textOf(blk.description, 'description', rest)
      if (title || url) out.push(`[video: ${title || '…'}${url ? ` → ${url}` : ''}]`)
      if (about) out.push(about)
      break
    }
    default:
      return []
  }
  return out.filter(l => l.length > 0)
}

/** A value on one line of the card, at most `cap` characters (`.length`). A cut says how much it left out, and the
 *  cut line goes into `cut` under `key`, so that the module prints its whole value above the card. */
function cutFlat(key: string, flat: string, t: Record<string, string>, cap: number, cut?: CutParam[]): string {
  if (flat.length <= cap) return flat
  const head = headOf(flat, cap).trimEnd()
  cut?.push({ key, value: flat, shown: head.length })
  return head + '… ' + fmt(t.more!, { n: flat.length - head.length })
}

/** The `blocks` or the `attachments` of a call as card lines: a head line with their number, then each in words.
 *  Slack takes either as a list or as a JSON string of a list, so a string that holds a list is read as that list.
 *  A value that is no list is shown on one line as it came. `[]` where the call has none. */
function listLines(key: 'blocks' | 'attachments', v: unknown, t: Record<string, string>, cap: number, cut?: CutParam[]): string[] {
  let list: unknown = v
  if (typeof v === 'string') {
    try { list = JSON.parse(v) } catch { /* no JSON: shown as it came */ }
  }
  if (Array.isArray(list)) {
    if (list.length === 0) return []
    return key === 'blocks'
      ? [fmt(t.blocks!, { n: list.length }), ...blocksText(list, t, cap, cut)]
      : [fmt(t.attachments!, { n: list.length }), ...attachmentsText(list, t, cap, cut)]
  }
  if (v === undefined || v === null) return []
  const raw = oneLine(typeof v === 'string' ? v : JSON.stringify(v) ?? String(v))
  return raw ? [fmt(t.listRaw!, { key, raw: cutFlat(key, raw, t, cap, cut) })] : []
}

/** A readable rendering of Block Kit blocks — what the recipient sees instead of `text` (Codex review 2026-10-31).
 *
 *  In words: `header`, `section` (its text, its fields and what stands beside it: `accessory`), `context` (texts and
 *  images), `divider`, `image`, `actions` (one line for each element), `rich_text` (sections, lists, quotes,
 *  preformatted text), `markdown`, `video`. Under the words of a block one line names every field of the block that
 *  the words do not carry, as `path=json`. A block of any other type, and a block whose words came out empty, is one
 *  line with its JSON. So every field of a block is on the card, in words or as JSON, with these exceptions. Fields
 *  that say how Slack draws or names a thing: the `type` of a block, an element, a text object or a rich-text part
 *  that the card puts in words; a block's `block_id`; the `emoji` and `verbatim` of a text object; the `border` of a
 *  rich-text part; the `unicode` of a rich-text emoji (its name is shown). Fields that hold nothing: a value of
 *  `null`, an empty string, an empty list; a rich-text style that is not `true`. A value that the card writes on one
 *  line (a label, an address, a button's `value`) is folded into one line, without control characters and without
 *  the marks that reorder or hide text (`oneLine`).
 *
 *  A JSON line is at most `cap` characters; a longer one is cut, says how much it left out, and goes into `cut`, so
 *  that the module prints its whole value above the card. `path` names the list in those keys (`blocks`, or
 *  `attachments[0].blocks` for the blocks of an attachment). */
export function blocksText(blocks: unknown[], t: Record<string, string>, cap: number = Number.POSITIVE_INFINITY,
  cut?: CutParam[], path = 'blocks'): string[] {
  const out: string[] = []
  blocks.forEach((b, i) => {
    const key = `${path}[${i}]`
    const rest: Rest = []
    const words = isObj(b) ? blockWords(b, rest, t) : []
    if (words.length === 0) {
      const type = isObj(b) && typeof b.type === 'string' && oneLine(b.type) ? oneLine(b.type) : '?'
      out.push(fmt(t.blockJson!, { type, json: cutFlat(key, oneLine(JSON.stringify(b) ?? String(b)), t, cap, cut) }))
      return
    }
    add(out, words)
    if (rest.length) out.push(fmt(t.blockRest!, { rest: cutFlat(fmt(t.restKey!, { key }), oneLine(rest.join('; ')), t, cap, cut) }))
  })
  return out
}

/** The `attachments` of a message send in words, numbered. Of each attachment: its `pretext`, its author with the
 *  author's link, its title with the title's link, its text, its fields, the addresses of its image and its thumb,
 *  its footer, and its own blocks (`blocksText`). One more line names every other field of the attachment as
 *  `path=json` (its `fallback`, its `color`, its `ts`, legacy `actions`, …), cut at `cap` as a block's JSON line is.
 *  The `short` flag of a field says how Slack lays the field out: the card does not show it. Every line after the
 *  first one of an attachment is indented under its number. */
export function attachmentsText(atts: unknown[], t: Record<string, string>, cap: number = Number.POSITIVE_INFINITY,
  cut?: CutParam[]): string[] {
  const out: string[] = []
  atts.forEach((a, i) => {
    const key = `attachments[${i}]`
    const lines: string[] = []
    const rest: Rest = []
    if (isObj(a)) {
      const one = (k: string): string => oneLine(str(a, k, '', rest))
      const pair = (x: string, y: string): void => { if (x || y) lines.push([x, y].filter(Boolean).join(' — ')) }
      const pretext = lined(str(a, 'pretext', '', rest))
      if (pretext) lines.push(pretext)
      pair(one('author_name'), one('author_link'))
      pair(one('title'), one('title_link'))
      const text = lined(str(a, 'text', '', rest))
      if (text) lines.push(text)
      if (Array.isArray(a.fields)) {
        a.fields.forEach((f, j) => {
          const at = `fields[${j}]`
          if (!isObj(f)) {
            restPush(rest, at, f)
            return
          }
          const title = oneLine(str(f, 'title', at, rest))
          const value = lined(str(f, 'value', at, rest))
          leftover(f, ['title', 'value', 'short'], at, rest)
          if (title || value) lines.push(`• ${title}${title && value ? ': ' : ''}${value}`)
        })
      } else if (a.fields !== undefined && a.fields !== null) restPush(rest, 'fields', a.fields)
      const image = one('image_url')
      if (image) lines.push(`[image → ${image}]`)
      const thumb = one('thumb_url')
      if (thumb) lines.push(`[thumb → ${thumb}]`)
      const footer = one('footer')
      if (footer) lines.push(footer)
      if (Array.isArray(a.blocks)) {
        if (a.blocks.length) {
          lines.push(fmt(t.blocks!, { n: a.blocks.length }))
          add(lines, blocksText(a.blocks, t, cap, cut, `${key}.blocks`))
        }
      } else if (a.blocks !== undefined && a.blocks !== null) restPush(rest, 'blocks', a.blocks)
      leftover(a, ['pretext', 'author_name', 'author_link', 'title', 'title_link', 'text', 'fields', 'image_url', 'thumb_url',
        'footer', 'blocks'], '', rest)
      if (rest.length) lines.push(fmt(t.attRest!, { rest: cutFlat(fmt(t.restKey!, { key }), oneLine(rest.join('; ')), t, cap, cut) }))
    } else {
      // not an object: as it came, so that the card still names it
      lines.push(cutFlat(key, oneLine(JSON.stringify(a) ?? String(a)), t, cap, cut))
    }
    if (lines.length === 0) lines.push('{}')
    const mark = `${i + 1}) `
    const pad = ' '.repeat(mark.length)
    add(out, lines.join('\n').split('\n').map((l, k) => (k === 0 ? mark : pad) + l))
  })
  return out
}

// A line break of any kind in a text of the call.
const BREAK = /\r\n|[\n\r\u0085\u2028\u2029]/g
const LAST_BREAK = /^(?:\r\n|[\n\r\u0085\u2028\u2029])$/
/** The most of a snippet's text that a card shows: characters (`.length`) and lines. */
export const SNIPPET_CAP = 400
export const SNIPPET_ROWS = 8
/** The longest name of a param that stands whole before its value, in the head row of its print and in a deny reason. */
const KEY_SHOWN = 40

/** The text of a snippet (`content` of an upload) as card lines, each behind `indent`: a line of the text never
 *  starts where the card's own lines start. Tabs become spaces, every other control character a space; the marks
 *  that reorder or hide text go. With a finite `cap` the card shows the head of the text, at most `SNIPPET_CAP`
 *  characters and `SNIPPET_ROWS` lines, and one line that says how much of the text that is; the text goes into
 *  `cut` under `key`, so that the module prints it whole above the card. With no cap: every line. */
function snippetLines(key: string, content: string, t: Record<string, string>, cap: number, cut?: CutParam[], indent = '  '): string[] {
  const draw = (text: string): string[] => {
    const rows = text.split(BREAK)
    if (rows.length > 1 && rows[rows.length - 1] === '') rows.pop()        // a text that ends with a line break
    return rows.map(l => indent + l.replace(UNSEEN, '').replace(/\t/g, '    ').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').trimEnd())
  }
  if (!Number.isFinite(cap)) return content.length ? draw(content) : []
  let head = headOf(content, SNIPPET_CAP)
  let rows = 0
  for (const m of head.matchAll(BREAK)) {
    rows++
    if (rows === SNIPPET_ROWS) { head = head.slice(0, m.index ?? head.length); break }
  }
  // the whole text, or the whole text but the one line break that ends it: nothing of it is left out
  if (head.length === content.length || LAST_BREAK.test(content.slice(head.length))) return content.length ? draw(content) : []
  cut?.push({ key, value: content, shown: head.length })
  return [...(head.length ? draw(head) : []), `${indent}… ${fmt(t.shownOf!, { x: head.length, y: content.length })}`]
}

/** The files of an upload (`file_uploads`) as card lines, numbered: a head line with their number, then each file.
 *  A file is its path as the call names it, or a snippet with its text (`snippetLines`). One more line names every
 *  other field of the entry as `path=json` (`filename`, `title`, …), as a block's line does. An entry that is no
 *  object is its JSON. A line of one value is at most `cap` characters; a longer one is cut and goes into `cut`. */
function uploadsText(list: unknown[], t: Record<string, string>, cap: number, cut?: CutParam[]): string[] {
  const out: string[] = [fmt(t.files!, { n: list.length })]
  list.forEach((item, i) => {
    const key = `file_uploads[${i}]`
    const lines: string[] = []
    if (isObj(item)) {
      const rest: Rest = []
      const known: string[] = []
      if (typeof item.file === 'string') {
        known.push('file')
        lines.push(cutFlat(`${key}.file`, oneLine(item.file), t, cap, cut))
      }
      if (typeof item.content === 'string') {
        known.push('content')
        lines.push(fmt(t.fileSnippet!, { n: item.content.length }))
        add(lines, snippetLines(`${key}.content`, item.content, t, cap, cut))
      }
      leftover(item, known, '', rest)
      if (rest.length) lines.push(fmt(t.fileRest!, { rest: cutFlat(fmt(t.restKey!, { key }), oneLine(rest.join('; ')), t, cap, cut) }))
    } else {
      lines.push(cutFlat(key, oneLine(JSON.stringify(item) ?? String(item)), t, cap, cut))
    }
    if (lines.length === 0) lines.push('{}')
    const mark = `${i + 1}) `
    const pad = ' '.repeat(mark.length)
    add(out, lines.map((l, k) => (k === 0 ? mark : pad) + l))
  })
  return out
}

/** A value of the call as text, for a line that holds it whole or not at all: a string as it is, anything else as its
 *  JSON. `plain` gives an empty text for a value that cannot be written (a nesting too deep to walk: seen for 100,000
 *  levels). For a param that would be a line with nothing after its name, so this throws instead: the handler's catch
 *  hands the call to the stock dialog, and no card shows nothing in the place of a value that it could not write. (A
 *  value that is written and holds only spaces or marks that `oneLine` takes out still leaves its line empty.) */
function written(v: unknown): string {
  if (typeof v === 'string') return v
  const json = JSON.stringify(v)
  if (json === undefined) throw new Error('atlas-slack: a value of the call cannot be written as text')
  return json
}

/** One param of a core send that the card has no line for, as `name: value` on one line. The value is at most `cap`
 *  characters (`.length`); a cut says how much of the value it left out, and the value goes into `cut` under the
 *  param's name, so that the module prints it whole above the card. A name is the caller's text too: one longer than
 *  `KEY_SHOWN` is cut together with its value, as one text of at most `cap` characters, and the print's head row
 *  says that its count holds the name (`longKey`). */
function paramLine(key: string, v: unknown, t: Record<string, string>, cap: number, cut?: CutParam[]): string {
  const name = oneLine(key)
  const value = oneLine(written(v))
  if (name.length <= KEY_SHOWN) return `${name}: ${cutFlat(name, value, t, cap, cut)}`
  return cutFlat(fmt(t.longKey!, { key: headOf(name, KEY_SHOWN) }), `${name}: ${value}`, t, cap, cut)
}

/** The message behind a reaction, a pin or a delete, as the card quotes it under «Where»: one line of at most
 *  `QUOTE_CAP` characters. Where the gate handed over the whole text (`full`: a delete) and its one line is longer,
 *  the card shows the head and says how much of the text that is, and the module prints the whole text above the
 *  card (`above`). Where the gate gave only the length of the text (`len`: a reaction, a pin), the card says how
 *  much it shows and the module prints nothing: such a call leaves the message as it is. */
function quoteLines(msg: NonNullable<Facts['msg']>, indent: string, t: Record<string, string>, above: AbovePrint[]): string[] {
  if (typeof msg.full === 'string') {
    const flat = oneLine(msg.full)
    if (flat.length > QUOTE_CAP || msg.truncated) {
      const shown = headOf(flat, QUOTE_CAP).trimEnd()
      const y = msg.full.length
      above.push({ what: t.partQuote!, held: true, rows: [
        fmt(msg.truncated ? t.fullQuoteHeadFirst! : t.fullQuoteHead!, { y, x: shown.length }), ...logLines(msg.full)] })
      return [`${indent}«${shown}»`, `${indent}… ${fmt(msg.truncated ? t.shownOfFirst! : t.shownOf!, { x: shown.length, y })}`]
    }
    return [`${indent}${flat ? `«${flat}»` : t.msgNoText}`]
  }
  const text = msg.text ? oneLine(msg.text) : ''
  if (!text) return [`${indent}${t.msgNoText}`]
  if (typeof msg.len === 'number') {
    // the gate's preview ends with its own «…» where it is a cut
    const shown = text.replace(/…$/, '').trimEnd()
    if (msg.len > shown.length) return [`${indent}«${shown}»`, `${indent}… ${fmt(t.shownOnly!, { x: shown.length, y: msg.len })}`]
  }
  return [`${indent}«${text}»`]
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
// The people that a card names on its own line. The gate looks up more (facts.py MAX_USERS); the module prints
// every name of a longer list above the card, `NAMES_ROW` on a row.
export const NAMES_SHOWN = 12
export const NAMES_ROW = 10
/** Where the module holds the whole prior text of an edit (the gate's `prior:` line): the most of it that the card
 *  shows on its «Was» line, in `.length` of the text on one line. Without that line the card shows the gate's own
 *  `was:` line, which the gate cuts at 400 characters by its own count (gate.py TEXT_BLOCK, in code points). */
export const WAS_CAP = 400
/** Where the module holds the whole message behind a delete (`msg.full`): the most of it that the card quotes, in
 *  `.length` of the text on one line. Otherwise the card quotes the gate's preview, which the gate cuts at 200
 *  characters by its own count (facts.py PREVIEW_MAX, in code points: up to 400 in `.length`). */
export const QUOTE_CAP = 200
// One remaining param on its line, in `.length`: a cap of its own, not the question limit. The card as a whole is
// still measured in the module's count (`fitQuestion`).
export const PARAM_CAP = 300

/** What the gate read for a transitional write (`src/atlas_slack/facts.py`): names for the ids in the
 *  call, the state a structure write replaces, the message a reaction, a pin or a delete points at. */
export type Facts = {
  names?: Record<string, string>
  unresolved?: string[]
  was?: Record<string, string>
  was_error?: string
  msg?: { by?: string; bot?: boolean; text?: string; len?: number; full?: string; truncated?: boolean }
  msg_error?: string
}

// One line of the reason. `s` lets `.` cross a line separator that JSON leaves raw inside a string: a gate of before
// the escapes of `facts.json_line` writes one so.
const FACTS_RE = /^facts: (\{.*\})$/s
// The shapes of a user and a channel id: what the gate looks up (facts.py `_USER_RE`, `_CHANNEL_RE`).
const ID_RE = /^[UWCDG][A-Z0-9]{2,}$/

/** An own property only: a param named `constructor` or `__proto__` must not read the object's prototype. */
function own<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  return map !== undefined && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
}

// Characters that reorder or hide text and show nothing themselves, as a closed list, the same one that the gate
// takes out of a name (names.py `_UNSEEN`): the zero-width space, the bidi marks (U+061C, U+200E, U+200F), the
// embeddings, overrides and isolates, the word joiner and the invisible operators (U+2060 to U+2064), the deprecated
// format characters (U+206A to U+206F), the byte-order mark. Built from code points, so the source holds none of
// them. The joiners of emoji and of scripts that need them (U+200C, U+200D) stay, and so does a mark outside the list.
const UNSEEN = new RegExp('[' + [0x061c, 0x200b, 0x200e, 0x200f, 0xfeff].map(c => String.fromCharCode(c)).join('')
  + String.fromCharCode(0x2060) + '-' + String.fromCharCode(0x2064)
  + String.fromCharCode(0x202a) + '-' + String.fromCharCode(0x202e)
  + String.fromCharCode(0x2066) + '-' + String.fromCharCode(0x206f) + ']', 'g')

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
        // where the preview is a cut: the length of the whole text; for a delete the whole text, as the door read it
        len: typeof msg.len === 'number' && Number.isFinite(msg.len) ? msg.len : undefined,
        full: typeof msg.full === 'string' ? msg.full : undefined,
        truncated: msg.truncated === true ? true : undefined,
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

/** The upload's file as the gate named it («📎 doc.pdf (120.5 KB)»), else from the params. `sentence` is the gate's
 *  sentence from the end of the target on. The label ends at the gate's own ` + ` before a comment or at its `. `,
 *  each with an ordinary space: a gate that writes the caller's part of the label through `names.safe` leaves no
 *  ordinary space inside it, so a file name with a full stop in it is read whole. */
function fileText(params: NonNullable<SlackInput['params']>, _targetRaw: string, sentence: string): string {
  const m = /📎 ([^\n]+?)(?: \+ (?:“|сообщение ниже|комментарий ниже|message below|comment below)|\. )/.exec(sentence)
  if (m?.[1]) return m[1]
  if (typeof params.file === 'string') return plain(params.filename ?? params.title ?? params.file.split('/').pop())
  if (typeof params.content === 'string') return `${plain(params.filename ?? params.title ?? 'snippet')} (${params.content.length})`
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
 *  Two of these lines are cuts that say so. Of more than `NAMES_SHOWN` people the card names the first ones and
 *  counts the rest; the module prints every name above the card. The line of the message's text holds at most
 *  `QUOTE_CAP` characters and says how much of the text that is; for a delete the module prints the whole message
 *  above the card (`quoteLines`).
 *
 *  User and channel ids become names through the gate's `facts:` line. An id the gate looked up and could
 *  not resolve is marked; a token in an id param that is no id is marked too, so a caller's word cannot
 *  read as a name; an id the gate did not look up (a user group, a file, a reason without facts) stays as
 *  it is. No param is hidden: what has no line of its own is listed under «Parameters». Every value from
 *  the call or from the facts is printed on one line, or indented under its label: only the card's own
 *  lines start with a label. The text block is the one exception: it is the message, as on the core card. */
export function buildTransitionalCard(method: string, params: AnyParams, asBot: boolean, reason: string | undefined, langHint?: Lang): string {
  return planTransitionalCard(method, params, asBot, reason, langHint).card
}

export function planTransitionalCard(method: string, params: AnyParams, asBot: boolean, reason: string | undefined, langHint?: Lang): CardPlan {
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
    return ids.length > NAMES_SHOWN ? `${shown} ${fmt(t.andMore!, { n: ids.length - NAMES_SHOWN, total: ids.length })}` : shown
  }
  const above: AbovePrint[] = []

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
  // The place is `channel`, else `channel_id`. Only the key that this line took counts as shown: where the call
  // holds both, the other one stands under «Parameters».
  const channelKey = params.channel !== undefined && params.channel !== null ? 'channel' : 'channel_id'
  const channel = params[channelKey]
  if (typeof channel === 'string' && channel) {
    place.push(name(channel))
    used.add(channelKey)
  }
  const who = [...users, ...(typeof params.user === 'string' ? idList(params.user) : [])]
  if (users.length) used.add('users')
  if (typeof params.user === 'string') used.add('user')
  const role = own(WHO_ROLE, method)
  if (who.length > NAMES_SHOWN) {
    // the card names `NAMES_SHOWN` of them and points to this print: every name, `NAMES_ROW` on a row
    const all = who.map(name)
    const rows: string[] = []
    for (let k = 0; k < all.length; k += NAMES_ROW) add(rows, logLines(all.slice(k, k + NAMES_ROW).join(', ')))
    above.push({ what: t.partPeople!, rows: [fmt(t.fullPeopleHead!, { y: who.length, x: NAMES_SHOWN }), ...rows] })
  }
  if (who.length && !role) place.push(`${t.user} ${people(who)}`)
  // The message that the call points at. A delete names it by `ts`, as the gate reads it (facts.py MESSAGE_TS); any
  // other method by `timestamp`, else by `ts`. Only the key that this line took counts as shown: where the call holds
  // the other one too, it stands under «Parameters».
  const tsKey = method === 'chat.delete' ? 'ts' : params.timestamp !== undefined && params.timestamp !== null ? 'timestamp' : 'ts'
  const ts = params[tsKey]
  let quote: string[] = []
  if (typeof ts === 'string' || typeof ts === 'number') {
    used.add(tsKey)
    const at = messageTime(ts, lang)
    const by = facts.msg?.by ? oneLine(facts.msg.by) : facts.msg?.bot ? t.bot! : ''
    place.push((at ? fmt(t.messageAt!, { when: at }) : `${t.message} ${oneLine(String(ts))}`) + (by ? ` (${by})` : ''))
    if (facts.msg) quote = quoteLines(facts.msg, indent, t, above)
    else if (facts.msg_error) quote = [`${indent}${BAD} ${t.msgUnread}`]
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

  const restParams = Object.entries(params).filter(([k, v]) => !used.has(k) && v !== undefined && v !== null && v !== '')
  const cutParams: CutParam[] = []
  const rest = restParams.map(([k, v]) => `  ${oneLine(k)}: ${paramText(k, v, name, t, PARAM_CAP, cutParams)}`)
  const restWhole = restParams.map(([k, v]) => `  ${oneLine(k)}: ${paramText(k, v, name, t, Number.POSITIVE_INFINITY)}`)
  const noteKey = own(NOTE_KEY, method)
  const note = noteKey ? t[noteKey]! : null
  // the gate's own sentence stays only where it says more than the action line does (a gate error, a hint)
  const gate = (lines[0] ?? '').replace(/\s*\((transitional|переходн)[^)]*\)\s*$/, '')
  // As on the core card: the text gets the room that the lines above and below it leave of the question's limit.
  const head = [
    `${t.action}${what} · ${asBot ? t.byBot : t.byYou}`,
    ...(place.length ? [`${t.where}${place.join(' · ')}`] : []),
    ...quote,
    ...(who.length && role ? [`${t[role]}${people(who)}`] : []),
    ...(note ? [`${indent}${note}`] : []),
    ...change,
    ...(when ? [`${t.when}${when}`] : []),
    ...(text ? ['', t.text!] : []),
  ]
  const doorLines = ['', `${t.door!.trimEnd().padEnd(t.where!.length)}${t.transitional}`, '', t.doAsk!]
  const gateLine = gate && !key && gate !== fmt(t.mOther!, { method }) ? ['', gate] : []
  const middle = [...(rest.length ? ['', t.paramsHead!, ...rest] : []), ...gateLine]
  const fullMiddle = [...(restWhole.length ? ['', t.paramsHead!, ...restWhole] : []), ...gateLine]
  const planned = planParts(head, text, '', middle, doorLines, lang, fullMiddle)
  return withCuts(planned, cutParams, above)
}

/** One param the card has no line for: ids by name, anything else on one line, at most `cap` characters (`.length`). A cut
 *  says how much it left out, and the cut param goes into `cut`, so that the module prints its whole value above
 *  the card. */
function paramText(key: string, v: unknown, name: (id: string) => string, t: Record<string, string>, cap: number,
  cut?: CutParam[]): string {
  if (ID_KEYS.includes(key)) {
    const ids = idList(v)
    if (ids.length) return ids.map(name).join(', ')
  }
  return cutFlat(oneLine(key), oneLine(typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)), t, cap, cut)
}

/** The language of a built card (its last line is the question). */
export function cardLang(card: string): Lang {
  return card.endsWith(L.ru.ask!) || card.endsWith(L.ru.doAsk!) ? 'ru' : 'en'
}

/** The lines that the module prints into the transcript above a card that does not show its text whole: a head
 *  line, then the text, one `$.ui.log` call for each of its lines. The terminal of 2.1.358 does not break a
 *  `$.ui.log` text at a line break: it draws one glyph (U+FFFD) in its place and keeps one row (lab, 2026-12-28).
 *  So each line of the text is a call of its own. A line longer than `LOG_PART` goes out in parts of at most
 *  `LOG_PART`, in the module's count.
 *  Control characters become spaces, so the text cannot move the terminal's cursor. The engine draws each call
 *  under the plugin's name («∷ atlas-slack: …»), so the head line does not name the plugin again. */
export function fullTextLog(text: string, shown: number, lang: Lang): string[] {
  return [fmt(L[lang].fullHead!, { y: text.length, x: shown }), ...logLines(text)]
}

/** The lines printed above a card that the last guard shortened: a head line, then the whole card (its text and
 *  every param whole), one call for each of its lines, as `fullTextLog` prints a text. The card's note («the full
 *  card is in the transcript above») points here. The head line sets the card's length beside the limit, so it
 *  gives the length by the module's count (`askLength`). */
export function fullCardLog(full: string, lang: Lang): string[] {
  return [fmt(L[lang].fullCardHead!, { y: askLength(full), cap: ASK_CAP }), ...logLines(full)]
}

/** The lines printed above a card for one thing that it cut (`CutParam`: a line cut at `PARAM_CAP`, or the text of a
 *  snippet): a head line with the key, then the whole value as `logLines` divides it: a new row at a line feed or a
 *  carriage return, and a line longer than `LOG_PART` (in the module's count) in several rows. A snippet whose lines
 *  are divided by U+2028, U+2029 or U+0085 is one line here, while the card divides it at each break of `BREAK`.
 *  This is the print of the value by itself: where the last guard shortened the card, `fullCardLog` prints the whole
 *  card, and a snippet stands in it as the card divides it. The card's «… N more chars — full text in the
 *  transcript above» and a snippet's «shown X of Y characters» point here. */
export function fullParamLog(p: CutParam, lang: Lang): string[] {
  return [fmt(L[lang].fullParamHead!, { key: p.key, y: p.value.length, x: p.shown }), ...logLines(p.value)]
}

/** Every row that the module prints above a card that leaves something out. First what the head of the card cut
 *  (`above`: the people past `NAMES_SHOWN`, the prior text of an edit, the message behind a delete, the path of an
 *  upload). Then, where the last guard shortened the card: the whole card. Otherwise: the whole text where the card
 *  cut it, then the whole value of each thing in `params` (a line cut at `PARAM_CAP`, the text of a snippet). `[]`
 *  where the card shows everything. */
export function printRows(plan: CardPlan): string[] {
  return printParts(plan).flatMap(p => p.rows)
}

/** The same print in its parts, each named for the deny reason of a print that is too long: what the head cut,
 *  then the whole card, or the message text and each cut line. */
export function printParts(plan: CardPlan): { what: string; rows: string[] }[] {
  const t = L[plan.lang]
  const above = plan.above ?? []
  if (plan.full !== undefined) return [...above, { what: t.partCard!, rows: fullCardLog(plan.full, plan.lang) }]
  return [
    ...above,
    ...(plan.shown < plan.text.length ? [{ what: t.partText!, rows: fullTextLog(plan.text, plan.shown, plan.lang) }] : []),
    ...(plan.params ?? []).map(p => ({ what: fmt(t.partParam!, { key: p.key }), rows: fullParamLog(p, plan.lang) })),
  ]
}

const REPLACEMENT = String.fromCharCode(0xfffd)

/** `s` with each unpaired half of a surrogate pair replaced by U+FFFD. */
function wellFormed(s: string): string {
  let out = ''
  let from = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0xd800 || c > 0xdfff) continue
    if (c <= 0xdbff) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) { i++; continue }
    }
    out += s.slice(from, i) + REPLACEMENT
    from = i + 1
  }
  return from === 0 ? s : out + s.slice(from)
}

/** The rows of a printed text: one for each line, a line longer than `LOG_PART` (in the module's count) in parts.
 *  Every part holds at least one character, so the loop always ends; no part ends on the first half of a surrogate
 *  pair. */
function logLines(text: string): string[] {
  const out: string[] = []
  const clean = wellFormed(text).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ' ')
  for (const line of clean.split('\n')) {
    let rest = line
    do {
      // by the module's count: whether `$.ui.log` rewrites the same characters was not measured, and a part fits either way
      let part = headFit(rest, LOG_PART)
      if (part.length === 0) part = rest.slice(0, (rest.codePointAt(0) ?? 0) > 0xffff ? 2 : 1)
      out.push(part)
      rest = rest.slice(part.length)
    } while (rest.length > 0)
  }
  return out
}

/** Why `$.ui.ask` gave no answer, read from the start of the engine's reason (each seen in the lab, 2026-12-28):
 *  `refused` — the engine refused the question (`InputValidationError`) and showed nothing; `no-tool` — the engine
 *  says the session has no `AskUserQuestion` tool; `dismissed` — the person closed the dialog (Esc); `other` — any
 *  other reason: the module does not know the cause. The class reads only the start of the reason, so a reason that
 *  echoes a card's text cannot change it. */
export type AskFailure = 'refused' | 'no-tool' | 'dismissed' | 'other'

export function askFailure(err: unknown): { kind: AskFailure; why: string } {
  let message = ''
  try { message = err instanceof Error ? err.message : String(err ?? '') } catch { /* a value with no text of its own */ }
  // the engine's reason on one line: no `<tool_use_error>` tags, no plugin name before `$.`, no `$.ui.ask: no answer (…)`
  let reason = oneLine(message.replace(/<\/?tool_use_error>/g, '')).replace(/^[\w.-]+: (?=\$\.)/, '')
  const wrapped = /^\$\.ui\.ask: no answer \((.*)$/.exec(reason)
  if (wrapped) reason = wrapped[1]!.replace(/\)$/, '')
  const kind: AskFailure = /^InputValidationError\b/.test(reason) ? 'refused'
    : /^(?:\$\.tool\.call: )?no tool named "AskUserQuestion"/.test(reason) ? 'no-tool'
    : /^(?:The user doesn't want to proceed|the dialog was dismissed)/.test(reason) ? 'dismissed'
    : 'other'
  const why = reason.replace(/^InputValidationError(?::|$)/, '').trim()
  return { kind, why: why.length > 200 ? headOf(why, 199).trimEnd() + '…' : why }
}

/** The deny reason for a card that got no answer: each cause in its own words, «nothing was sent» in each. An empty
 *  reason of the engine is said as such, not quoted. */
export function askFailureReason(kind: AskFailure, why: string, t: Record<string, string>): string {
  const quoted = why ? fmt(t.quote!, { why }) : t.noReason!
  return kind === 'refused' ? fmt(t.denyRefused!, { why: quoted })
    : kind === 'no-tool' ? t.denyNoTool!
    : kind === 'dismissed' ? t.denyDismissed!
    : fmt(t.denyNoAnswer!, { why: quoted })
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
    const method = typeof input.method === 'string' ? input.method : ''
    if (!method || method.startsWith('_')) return verdict
    const core = CORE_METHODS.has(method)
    // A transitional reason has no sentence in the profile's language; its language comes from the gate's `lang:` line
    // (a non-default profile language), else from the core prompt we saw last, else en (the profile default).
    const plan = core
      ? planCard(input, verdict.reason)
      : planTransitionalCard(method, (input.params ?? {}) as AnyParams, Boolean(input.as_bot), verdict.reason, reasonLang(verdict.reason) ?? lastLang)
    const card = plan.card
    const lang = plan.lang
    const t = L[lang]
    if (core) lastLang = lang
    const debug = (line: string) => { try { $.ui.log(line, { to: 'debug' }) } catch { /* a log is a courtesy */ } }
    // A card that is shown carries its head, its door lines and its question whole, and claims nothing the module did
    // not do. Where the module cannot keep that, it shows no card and names the cause.
    if (plan.over !== undefined) {
      debug(`atlas-slack: approval card not shown (shortest card ${plan.over} > ${ASK_CAP})`)
      return { decision: 'deny', reason: fmt(t.denyFixed!, { n: plan.over, cap: ASK_CAP }) }
    }
    // What the card cuts goes into the transcript first, and the card says it is there: what its head cut (the people,
    // the prior text, the message of a delete), then the whole card, or the text and the lines cut at `PARAM_CAP`.
    const parts = printParts(plan)
    const rows = parts.flatMap(p => p.rows)
    if (rows.length > MAX_PRINT_ROWS) {
      debug(`atlas-slack: approval card not shown (print ${rows.length} rows > ${MAX_PRINT_ROWS})`)
      // what is too long, by name; the person chooses what to do (an edit cannot be split, a part is a new send)
      const named = parts.map(p => fmt(t.partRows!, { what: p.what, n: p.rows.length })).join(', ')
      // a text that stands in Slack and is too long by itself: the model is told that no change to the call helps
      const held = (plan.above ?? []).some(a => a.held === true && a.rows.length > MAX_PRINT_ROWS)
      return { decision: 'deny', reason: fmt(t.denyRows!, { parts: named, n: rows.length, max: MAX_PRINT_ROWS }) + (held ? ' ' + t.denyRowsHeld : '') }
    }
    for (let i = 0; i < rows.length; i++) {
      try {
        $.ui.log(rows[i]!)
      } catch (err) {
        // the card would point to a text that is not there: no card
        debug(`atlas-slack: approval card not shown (print failed at row ${i + 1} of ${rows.length}) — ${askFailure(err).why}`)
        return { decision: 'deny', reason: t.denyPrint! }
      }
    }
    try {
      await $.ui.notify(card.split('\n')[0] ?? 'Slack send', { title: t.notify! })
    } catch {
      // a notification is a courtesy, never a gate
    }
    let answer: string
    try {
      answer = await $.ui.ask(card, { options: [core ? t.yes! : t.do!, t.no!], header: HEADER })
    } catch (err) {
      // The engine's error text is long and machine-shaped (MC session finding 2026-10-31), and one text of
      // the module once named four causes (2026-12-28). The reason names the cause the engine's words show.
      const { kind, why } = askFailure(err)
      debug(`atlas-slack: approval card got no answer (${kind}) — ${why}`)
      return { decision: 'deny', reason: askFailureReason(kind, why, t) }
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
