import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { WorkspaceProjects } from './workspaceProjects'
import { afterEach, expect, it, vi } from 'vitest'
import { TelegramThreadBridge } from './telegramThreadBridge'

type Button = { text: string; callback_data: string }
type Menu = { text: string; reply_markup: { inline_keyboard: Button[][] }; message_id?: number }

function setup(paths: string[] = ['/existing']) {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture')
  vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', '42,43')
  vi.stubEnv('TELEGRAM_DEFAULT_CWD', '/default')
  const rpc = vi.fn(async (method: string, _params: unknown): Promise<unknown> => {
    if (method === 'thread/list') return { data: [
      { id: 'other', name: 'Other', cwd: '/project' },
      { id: 'saved', name: 'My thread', cwd: '/home/example' },
    ] }
    if (method === 'thread/start') return { thread: { id: 'created' } }
    return {}
  })
  let receive!: (updates: unknown[]) => void
  let processed: (() => void) | undefined
  const send = vi.fn((_menu: Menu) => {})
  const edit = vi.fn((_menu: Menu) => {})
  const answer = vi.fn((_text: string) => {})
  const getFile = vi.fn()
  const transcribeVoice = vi.fn(async () => 'Тест 42')
  let lastId = 100
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/getUpdates')) return new Promise<Response>(resolve => {
      receive = updates => resolve(Response.json({ ok: true, result: updates }))
      processed?.()
      processed = undefined
    })
    if (url.endsWith('/files/test')) return new Response('fixture file')
    const body = JSON.parse(String(init.body))
    if (url.endsWith('/getFile')) {
      getFile(body.file_id)
      return Response.json({ ok: true, result: { file_path: 'files/test' } })
    }
    if (url.endsWith('/sendMessage')) {
      send(body)
      return Response.json({ ok: true, result: { message_id: ++lastId } })
    }
    if (url.endsWith('/editMessageText')) edit(body)
    if (url.endsWith('/answerCallbackQuery')) answer(body.text)
    return Response.json({ ok: true })
  })
  const roots = { projectOrder: [] as string[], order: paths, labels: {} as Record<string, string>, remoteProjects: [] }
  const register = vi.fn(async (path: string) => { roots.order.unshift(path) })
  const projects = new WorkspaceProjects(async () => roots, register, rpc)
  const bridge = new TelegramThreadBridge({ rpc, onNotification: () => () => {} }, { transcribeVoice, projects })
  bridge.start()
  const flush = async (update: unknown) => {
    // Wait for the next poll, including any asynchronous attachment writes.
    const done = new Promise<void>(resolve => { processed = resolve })
    receive([update])
    if (bridge.getStatus().active) await done
    else await new Promise(resolve => setImmediate(resolve))
  }
  const message = (content: object, sender = 42, lang = 'ru') => flush({
    message: { from: { id: sender, language_code: lang }, chat: { id: 77 }, message_id: 7, ...content },
  })
  const click = (data: string, sender = 42, id = 101, chatId = 77) => flush({
    callback_query: { id: 'cb', data, from: { id: sender, language_code: 'ru' }, message: { message_id: id, chat: { id: chatId } } },
  })
  const buttons = (menu = send.mock.calls[0][0]) => menu.reply_markup.inline_keyboard.flat()
  const latest = () => edit.mock.calls.at(-1)?.[0] ?? send.mock.calls.at(-1)![0]
  const select = (name: string) => buttons(latest()).find(button => button.text === name)!.callback_data
  const tap = (name: string) => click(select(name))
  return { bridge, message, click, send, edit, answer, rpc, buttons, getFile, transcribeVoice, latest, select, tap, roots, register }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('waits for explicit confirmation before creating a thread, then sends the first prompt once', async () => {
  const s = setup()
  await s.message({ text: 'Синий 42' })
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().mappedChats).toBe(0)
  const buttons = s.buttons()
  expect(buttons.map(b => b.text)).toEqual(['Создать новый чат', 'Выбрать существующий', 'Отмена'])
  const create = buttons[0].callback_data
  await s.click(create)
  expect(s.latest().text).toContain('/default')
  expect(s.rpc).not.toHaveBeenCalled()
  const folder = s.select('Папка по умолчанию')
  await s.click(create)
  await s.click(folder)
  await s.click(folder)
  await s.message({ text: 'Ещё' })
  expect(s.rpc.mock.calls).toEqual([
    ['thread/start', { cwd: '/default' }],
    ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Синий 42' }] }],
    ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Ещё' }] }],
  ])
  expect(s.answer).toHaveBeenCalledTimes(4)
})

it('lists recent threads only on request and submits to the selected thread without creating one', async () => {
  const s = setup()
  await s.message({ text: 'Первая строка\nВторая' })
  const list = s.buttons()[1].callback_data
  await s.click(list)
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list'])
  const menu = s.buttons(s.edit.mock.calls[0][0])
  const select = menu.find(b => b.text === 'example/My thread')!.callback_data
  expect(select).not.toContain('saved')
  await s.click(select)
  await s.click(select)
  expect(s.rpc.mock.calls.slice(1)).toEqual([
    ['turn/start', { threadId: 'saved', input: [{ type: 'text', text: 'Первая строка\nВторая' }] }],
  ])
  expect(s.bridge.getStatus().mappedChats).toBe(1)
})

it('requires the same author, chat, bot message and a displayed option', async () => {
  const s = setup()
  await s.message({ text: 'Private' })
  const create = s.buttons()[0].callback_data
  await s.click(create, 43)
  await s.click(create, 42, 102)
  await s.click(create, 42, 101, 78)
  await s.click(create, 50)
  await s.click(create.replace(/new$/, '0'))
  await s.click('thread:old')
  await s.message({ text: '/newthread' })
  await s.message({ text: '/thread unrelated' })
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().mappedChats).toBe(0)
  await s.click(create)
  await s.tap('Папка по умолчанию')
  expect(s.rpc).toHaveBeenCalledTimes(2)
})

it('allows cancelling, keeps later prompts separate and rejects old buttons', async () => {
  const s = setup()
  await s.message({ text: 'First' }, 42, 'en-US')
  expect(s.buttons()[0].text).toBe('Create a new thread')
  const [create, , cancel] = s.buttons()
  await s.click(cancel.callback_data)
  expect(s.edit.mock.calls[0][0].reply_markup.inline_keyboard).toEqual([])
  await s.message({ text: 'Replacement' })
  await s.click(create.callback_data, 42, 102)
  expect(s.rpc).not.toHaveBeenCalled()
  await s.message({ text: 'Do not overwrite' })
  expect(s.send.mock.calls.at(-1)?.[0].text).toContain('не отправлено')
  await s.click(s.buttons(s.send.mock.calls[1][0])[0].callback_data, 42, 102)
  await s.click(s.select('Папка по умолчанию'), 42, 102)
  expect(s.rpc.mock.calls[1][1]).toEqual({ threadId: 'created', input: [{ type: 'text', text: 'Replacement' }] })
})

it.each(['timeout', 'revoked', 'changed bot', 'rebound', 'stopped'])('rejects invalidated menus after %s', async mode => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const s = setup()
  await s.message({ voice: { file_id: 'note' } })
  const create = s.buttons()[0].callback_data
  if (mode === 'timeout') vi.advanceTimersByTime(600001)
  if (mode === 'revoked') {
    s.bridge.configureAllowedUserIds([43])
    s.bridge.configureAllowedUserIds([42])
  }
  if (mode === 'changed bot') s.bridge.configureToken('changed')
  if (mode === 'rebound') s.bridge.connectThread('different', 77)
  if (mode === 'stopped') s.bridge.stop()
  await s.click(create)
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.getFile).not.toHaveBeenCalled()
  expect(s.transcribeVoice).not.toHaveBeenCalled()
})

it('defers voice download and dictation until a selection and does both only once', async () => {
  const s = setup()
  await s.message({ voice: { file_id: 'note' }, caption: 'Caption' })
  await s.message({ text: '/threads' })
  expect(s.getFile).not.toHaveBeenCalled()
  const dest = s.buttons(s.edit.mock.calls[0][0])[1].callback_data
  await s.click(dest)
  await s.click(dest)
  expect(s.getFile.mock.calls).toEqual([['note']])
  expect(s.transcribeVoice).toHaveBeenCalledOnce()
  expect(s.rpc.mock.calls[1]).toEqual(['turn/start', {
    threadId: 'saved', input: [{ type: 'text', text: 'Caption\n\nТест 42' }],
  }])
})

it('never creates an empty new thread for a rejected file or downloads it before choosing', async () => {
  const s = setup()
  await s.message({ document: { file_id: 'doc', file_size: 21_000_000 } })
  expect(s.send).toHaveBeenCalledOnce()
  await s.click(s.buttons()[0].callback_data)
  await s.tap('Папка по умолчанию')
  expect(s.send.mock.calls[1][0].text).toContain('20 МБ')
  expect(s.getFile).not.toHaveBeenCalled()
  expect(s.rpc).not.toHaveBeenCalled()
})

it.each([true, false])('delivers the original upload on selection (photo=%s)', async photo => {
  const s = setup()
  await s.message(photo ? { photo: [{ file_id: 'photo' }] } : {
    document: { file_id: 'file', file_name: 'test.txt' }, caption: '/newthread',
  })
  expect(s.getFile).not.toHaveBeenCalled()
  await s.click(s.buttons()[1].callback_data)
  expect(s.getFile).not.toHaveBeenCalled()
  await s.click(s.buttons(s.edit.mock.calls[0][0])[1].callback_data)
  expect(s.getFile.mock.calls).toEqual([[photo ? 'photo' : 'file']])
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'turn/start'])
  const params = s.rpc.mock.calls[1][1] as { threadId: string; input: { text?: string }[]; attachments: { path: string }[] }
  const path = params.attachments[0].path
  try {
    expect(await readFile(path, 'utf8')).toBe('fixture file')
    expect(params.threadId).toBe('saved')
    expect(params.input[0].text?.split('## My request for Codex:\n\n')[1]).toBe(photo ? '\n' : '/newthread\n')
    expect(params.input[1]).toEqual(photo ? { type: 'localImage', path } : undefined)
  } finally {
    await rm(dirname(path), { recursive: true })
  }
})

it('does not deliver to either thread when a rebind races with thread creation', async () => {
  const s = setup()
  await s.message({ text: 'Do not redirect' })
  s.rpc.mockImplementationOnce(async () => {
    s.bridge.connectThread('different', 77)
    return { thread: { id: 'created' } }
  })
  await s.click(s.buttons()[0].callback_data)
  await s.tap('Папка по умолчанию')
  expect(s.rpc).toHaveBeenCalledOnce()
  await s.message({ text: 'Next' })
  expect(s.rpc.mock.calls[1][1]).toEqual({ threadId: 'different', input: [{ type: 'text', text: 'Next' }] })
})

it('allows retrying a failed list, with an explicit choice even if the list is empty', async () => {
  const s = setup()
  s.rpc.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: [] })
  await s.message({ text: 'Please help' })
  const [create, list] = s.buttons()
  await s.click(list.callback_data)
  expect(s.send.mock.calls[1][0].text).toContain('Попробуйте')
  await s.click(list.callback_data)
  expect(s.buttons(s.edit.mock.calls[0][0]).map(b => b.text)).toEqual(['Создать новый чат', 'Отмена'])
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'thread/list'])
  await s.click(create.callback_data)
  expect(s.rpc).toHaveBeenCalledTimes(2)
  await s.tap('Создать новый чат')
  await s.tap('Папка по умолчанию')
  expect(s.rpc.mock.calls.at(-1)?.[0]).toBe('turn/start')
})

it('does not retry a timed out send on a repeated button tap', async () => {
  const s = setup()
  await s.message({ text: 'One try' })
  await s.click(s.buttons()[1].callback_data)
  const target = s.buttons(s.edit.mock.calls[0][0])[0].callback_data
  s.rpc.mockRejectedValueOnce(new Error('timeout'))
  await s.click(target)
  await s.click(target)
  expect(s.rpc.mock.calls.map(([method]) => method)).toEqual(['thread/list', 'turn/start'])
  expect(s.edit.mock.calls.at(-1)?.[0].text).toContain('Не удалось подтвердить')
})

it('opens a saved WebUI project via /newthread, switching only on selection without an empty turn', async () => {
  const s = setup(['/unrelated', tmpdir()])
  s.roots.projectOrder = [tmpdir()]
  s.roots.labels[tmpdir()] = 'Shared'
  await s.message({ text: '/thread previous' })
  await s.message({ text: '/newthread' }, 42, 'en')
  const pick = s.buttons(s.latest())[2]
  expect(pick.text).toBe('📁 Shared')
  expect(pick.callback_data).not.toContain(tmpdir())
  expect(s.rpc).not.toHaveBeenCalled()
  await s.click(pick.callback_data, 43, 102)
  await s.click(pick.callback_data, 42, 102)
  await s.click(pick.callback_data, 42, 102)
  expect(s.rpc.mock.calls).toEqual([['thread/start', { cwd: tmpdir() }]])
  expect(s.latest().text).toContain('New thread connected')
  await s.message({ text: 'Actual prompt' })
  expect(s.rpc.mock.calls[1]).toEqual(['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Actual prompt' }] }])
})

it('creates a project only after confirmation and sends the original message once without the name', async () => {
  const base = await mkdtemp(join(tmpdir(), 'telegram-project-'))
  const cwd = join(base, 'Новый проект')
  try {
    const s = setup([join(base, 'other')])
    await s.message({ text: 'Синий 42' })
    await s.tap('Создать новый чат')
    await s.tap('➕ Создать проект')
    expect(s.latest().text).toContain(base)
    await s.message({ text: 'Other sender' }, 43)
    await s.message({ text: '../other' })
    expect(s.send.mock.calls.at(-1)?.[0].text).toContain('без пути')
    await s.message({ text: 'other' })
    const obsolete = s.select('Создать проект и чат')
    await mkdir(join(base, 'other'))
    await s.click(obsolete)
    expect(s.latest().text).toContain('уже есть')
    await s.message({ text: 'Новый проект' })
    expect(s.latest().text).toContain(cwd)
    const confirm = s.select('Создать проект и чат')
    await s.click(obsolete)
    await s.click(confirm, 43)
    expect(s.rpc).not.toHaveBeenCalled()
    expect(s.register).not.toHaveBeenCalled()
    await expect(stat(cwd)).rejects.toMatchObject({ code: 'ENOENT' })
    await s.click(confirm)
    await s.click(confirm)
    expect(s.register).toHaveBeenCalledTimes(1)
    expect(s.register.mock.calls[0][0]).toBe(cwd)
    expect((await stat(cwd)).isDirectory()).toBe(true)
    expect(s.rpc.mock.calls).toEqual([
      ['thread/start', { cwd }],
      ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Синий 42' }] }],
    ])
  } finally { await rm(base, { recursive: true, force: true }) }
})

it('preserves the current thread on cancel and never forwards a stale reply to the folder prompt', async () => {
  const s = setup()
  await s.message({ text: '/thread old' })
  await s.message({ text: '/newthread' })
  s.rpc.mockResolvedValueOnce({ thread: { cwd: join(tmpdir(), 'old') } })
  await s.click(s.select('➕ Создать проект'), 42, 102)
  const text = s.latest().text
  expect(text).toContain(tmpdir())
  await s.message({ text: 'Unconfirmed' })
  await s.click(s.select('Отмена'), 42, 102)
  await s.message({ text: 'Late', reply_to_message: { from: { is_bot: true }, message_id: 102, text } })
  await s.message({ text: 'Next' })
  expect(s.rpc.mock.calls).toEqual([
    ['thread/read', { threadId: 'old', includeTurns: false }],
    ['turn/start', { threadId: 'old', input: [{ type: 'text', text: 'Next' }] }],
  ])
  expect(s.register).not.toHaveBeenCalled()
})

it('rejects stale pages and removed projects and never falls back to the default', async () => {
  const s = setup([...Array.from({ length: 7 }, (_, i) => '/saved/' + i), tmpdir()])
  await s.message({ text: '/newthread' })
  const next = s.select('→')
  await s.click(next)
  const saved = s.buttons(s.latest())[2].callback_data
  await s.tap('←')
  await s.click(saved)
  await s.tap('→')
  s.roots.order.pop()
  await s.click(s.buttons(s.latest())[2].callback_data)
  expect(s.latest().text).toContain('Не удалось открыть проект')
  expect(s.rpc).not.toHaveBeenCalled()
  expect(s.bridge.getStatus().mappedChats).toBe(0)
})

it('finds implicit project folders on demand and delays dictation until a project is chosen', async () => {
  const s = setup([])
  await s.message({ voice: { file_id: 'note' } })
  expect(s.rpc).not.toHaveBeenCalled()
  s.rpc.mockResolvedValueOnce({ data: [{ cwd: '/home/Documents/Codex/2026-12-16/chat' }], nextCursor: 'more' })
  await s.tap('Создать новый чат')
  expect(s.latest().text).not.toContain('chat')
  expect(s.rpc).toHaveBeenCalledTimes(1)
  s.rpc.mockResolvedValueOnce({ data: [{ cwd: tmpdir() }, { cwd: tmpdir() }] })
  await s.tap('Ещё проекты')
  expect(s.getFile).not.toHaveBeenCalled()
  expect(s.buttons(s.latest()).filter(b => b.text.startsWith('📁'))).toHaveLength(1)
  await s.click(s.buttons(s.latest())[2].callback_data)
  expect(s.rpc.mock.calls.slice(-2)).toEqual([
    ['thread/start', { cwd: tmpdir() }],
    ['turn/start', { threadId: 'created', input: [{ type: 'text', text: 'Тест 42' }] }],
  ])
  expect(s.transcribeVoice).toHaveBeenCalledOnce()
  expect(s.register).not.toHaveBeenCalled()
})

it('allows changing the parent just like the WebUI and ignores expired confirmations', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'telegram-folder-'))
  try {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const s = setup([join(tmpdir(), 'existing')])
    await s.message({ text: '/newthread' }, 42, 'en')
    await s.tap('➕ Create a project')
    await s.message({ text: 'Example' })
    const first = s.select('Create project and thread')
    await s.tap('Change folder')
    await s.message({ text: 'not-an-absolute-path' })
    expect(s.send.mock.calls.at(-1)?.[0].text).toContain('absolute path')
    await s.message({ text: parent })
    expect(s.latest().text).toContain(join(parent, 'Example'))
    await s.click(first)
    const confirm = s.select('Create project and thread')
    vi.advanceTimersByTime(600001)
    await s.click(confirm)
    expect(s.rpc).not.toHaveBeenCalled()
    expect(s.register).not.toHaveBeenCalled()
    await expect(stat(join(parent, 'Example'))).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(parent, { recursive: true, force: true }) }
})
