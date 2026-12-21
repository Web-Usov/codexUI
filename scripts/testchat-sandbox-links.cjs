const { chromium, expect } = require('@playwright/test')
const { mkdirSync, writeFileSync } = require('node:fs')
const { resolve } = require('node:path')
const base = 'http://127.0.0.1:4173'
const root = '/tmp/codexui-sandbox-link-test/TestChat'
const out = resolve('output/playwright')
const marker = `TESTCHAT_SANDBOX_${Date.now()}`
mkdirSync(root, { recursive: true }); mkdirSync(out, { recursive: true })
const paths = { script: `${root}/Uhome-PC.ps1`, spaces: `${root}/отчёт (итог).txt`, encoded: `${root}/file #1?.txt` }
for (const path of Object.values(paths)) writeFileSync(path, `Synthetic download for ${marker}\n`)
writeFileSync(`${root}/preview.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=', 'base64'))
const cases = [
  { label: 'Скачать Uhome-PC.ps1', path: paths.script, markdown: `[Скачать Uhome-PC.ps1](sandbox:${paths.script})` },
  { label: 'Файл с пробелами', path: paths.spaces, markdown: `1. [Файл с пробелами](sandbox:${paths.spaces})` },
  { label: 'Encoded filename', path: paths.encoded, markdown: `**[Encoded filename](sandbox:${root}/file%20%231%3F.txt)**` },
  { label: 'Backticked label', path: paths.script, markdown: '[`Backticked label`](sandbox:' + paths.script + ')'  },
  { label: 'Absolute path', path: paths.script, markdown: `[Absolute path](${paths.script})` },
  { label: 'File URL', path: paths.script, markdown: `[File URL](file://${paths.script})` },
]
const answer = [marker, ...cases.map(row => row.markdown), `Bare: sandbox:${paths.script}`, `[HTTPS](https://example.com/docs)`, `[Child chat](codex://threads/testchat-child)`, `![Preview](sandbox:${root}/preview.png)`].join('\n\n')
const report = { marker, base, mode: 'real TestChat frontend; synthetic RPC/model; real local file/image HTTP endpoints', cases: [], requests: [], errors: [], timings: [] }
async function main() {
  const browser = await chromium.launch({ headless: true, ...(process.env.DOCS_CHROMIUM_EXECUTABLE ? { executablePath: process.env.DOCS_CHROMIUM_EXECUTABLE } : {}) })
  report.browser = browser.version()
  try {
    for (const theme of ['light', 'dark']) {
      let socket, accepted = false
      const stamp = Math.floor(Date.now()/1000)
      const thread = { id: 'testchat-sandbox-links', name: 'TestChat · sandbox file links', cwd: root, createdAt: stamp, updatedAt: stamp, source: 'appServer', modelProvider: 'openai', status: { type: 'idle' }, turns: [] }
      const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: theme, serviceWorkers: 'block' })
      await context.addInitScript(theme => { localStorage.setItem('codex-web-local.dark-mode.v1', theme); localStorage.setItem('codex-web-local.ui-language.v1', 'en') }, theme)
      await context.routeWebSocket('**/codex-api/ws', ws => { socket = ws; ws.send(JSON.stringify({ method: 'ready', params: { ok: true } })) })
      const notify = (method, params) => socket?.send(JSON.stringify({ method, params, atIso: new Date().toISOString() }))
      await context.route('**/codex-api/**', async route => {
        const path = new URL(route.request().url()).pathname
        let payload = { data: [] }
        if (path === '/codex-api/rpc') {
          const { method, params } = route.request().postDataJSON(); report.requests.push({ theme, method })
          let result = { data: [] }
          if (method === 'thread/list') result = { data: [thread], nextCursor: null }
          else if (method === 'thread/read' || method === 'thread/resume') result = { thread, model: 'gpt-5.4', modelProvider: 'openai', reasoningEffort: 'medium' }
          else if (method === 'config/read') result = { config: { model: 'gpt-5.4', model_provider: 'openai', model_reasoning_effort: 'medium' } }
          else if (method === 'model/list') result = { data: [{ id: 'gpt-5.4', model: 'gpt-5.4', defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'medium' }] }] }
          else if (method === 'account/rateLimits/read') result = { rateLimits: null }
          else if (method === 'thread/goal/get') result = { goal: null }
          else if (method === 'turn/start') {
            if (accepted || !JSON.stringify(params.input).includes(marker)) throw new Error('Invalid/duplicate TestChat submission')
            accepted = true
            const user = { type: 'userMessage', id: 'testchat-user', content: params.input }
            const item = { type: 'agentMessage', id: 'testchat-answer', text: answer, phase: 'final_answer' }
            thread.turns = [{ id: 'testchat-turn', status: 'completed', error: null, items: [user, item] }]; thread.updatedAt++
            result = { turn: { id: 'testchat-turn', status: 'inProgress', items: [] } }
            setTimeout(() => { notify('item/completed', { threadId: thread.id, turnId: 'testchat-turn', item }); notify('turn/completed', { threadId: thread.id, turn: thread.turns[0] }) }, 150)
          }
          payload = { result }
        } else if (path === '/codex-api/free-mode/status') payload = { enabled: false, hasCodexAuth: true, keyCount: 0, models: [], currentModel: 'gpt-5.4' }
        else if (path === '/codex-api/workspace-roots-state') payload = { data: { order: [root], active: root, labels: {}, projectOrder: [root] } }
        else if (path === '/codex-api/thread-queue-state') payload = { data: {} }
        else if (path === '/codex-api/thread-titles') payload = { data: { titles: {}, order: [] } }
        else if (path === '/codex-api/thread-pins') payload = { data: { threadIds: [] } }
        else if (path === '/codex-api/preferences/first-launch-plugins-card') payload = { data: { dismissed: true } }
        else if (path === '/codex-api/preferences/technical-model') payload = { data: { models: {} } }
        await route.fulfill({ json: payload, headers: { ETag: '"testchat"' } })
      })
      const page = await context.newPage(); page.on('pageerror', e => report.errors.push(String(e)))
      await page.goto(`${base}/#/thread/${thread.id}`)
      const input = page.locator('.thread-composer-input'); await expect(input).toBeVisible()
      const started = Date.now(); await input.fill('Render this representative Markdown unchanged for the link regression check:\n\n' + answer); await page.locator('.thread-composer-submit').click()
      const row = page.locator('article.message-body[data-role="assistant"]').filter({ hasText: marker }).last()
      await expect(row).toBeVisible(); await expect(row.getByRole('link', { name: cases[0].label, exact: true })).toBeVisible()
      report.timings.push({ theme, submissionToRenderedMs: Date.now()-started })
      for (const item of cases) {
        const link = row.getByRole('link', { name: item.label, exact: true })
        const href = `/codex-local-browse${encodeURI(item.path).replace(/[?#]/g, encodeURIComponent)}`
        const result = { theme, label: item.label, hrefOk: (await link.getAttribute('href')) === href, titleOk: (await link.getAttribute('title')) === item.path, textOk: (await link.textContent()) === item.label }
        report.cases.push(result); expect(result).toMatchObject({ hrefOk: true, titleOk: true, textOk: true })
        const response = await context.request.get(`${base}${href}`); expect(response.status()).toBe(200); expect(await response.text()).toContain(marker)
      }
      await expect(row.getByRole('link', { name: 'sandbox:' + paths.script, exact: true })).toHaveAttribute('href', '/codex-local-browse' + paths.script)
      await expect(row.getByRole('link', { name: 'HTTPS', exact: true })).toHaveAttribute('href', 'https://example.com/docs')
      await expect(row.getByRole('link', { name: 'Child chat', exact: true })).toHaveAttribute('href', `${base}/#/thread/testchat-child`)
      const image = row.getByRole('img', { name: 'Preview', exact: true }); await expect(image).toBeVisible()
      await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
      await page.waitForTimeout(2500)
      await page.screenshot({ path: resolve(out, `testchat-sandbox-links-${theme}-cjs.png`), fullPage: true })
      // Old stored messages must also be repaired by the renderer after refresh.
      await page.reload(); await expect(page.locator('article.message-body[data-role="assistant"]').getByRole('link', { name: cases[0].label, exact: true })).toBeVisible()
      expect(accepted).toBe(true)
      await context.close()
    }
    expect(report.errors).toEqual([]); report.result='PASS'
    console.log(`PASS: ${report.cases.length} hrefOk/titleOk/textOk checks, real file fetches, image, send and reload`)
  } finally { await browser.close(); writeFileSync(resolve(out,'testchat-sandbox-links-report.json'), JSON.stringify(report,null,2)) }
}
main().catch(e => { console.error(e); process.exitCode=1 })
