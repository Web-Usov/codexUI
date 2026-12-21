// Documentation illustrations: real frontend, intercepted synthetic backend.
const { chromium, expect } = require('@playwright/test')
const { mkdirSync, writeFileSync, copyFileSync } = require('node:fs')
const { resolve } = require('node:path')
const base = 'http://127.0.0.1:4173'
const out = resolve('output/playwright/docs')
const update = process.argv.includes('--update-docs')
const stamp = 1797811200
const skills = [
  { name: 'project-review', description: 'Review a focused change and report evidence against its commit.', path: '/workspace/atlas/.agents/skills/project-review/SKILL.md', scope: 'repo', enabled: true },
  { name: 'browser-check', description: 'Inspect the visible interface in light and dark themes.', path: '/workspace/atlas/.agents/skills/browser-check/SKILL.md', scope: 'repo', enabled: true },
  { name: 'release-notes', description: 'Explain product changes, compatibility and validation scope.', path: '/workspace/atlas/.agents/skills/release-notes/SKILL.md', scope: 'repo', enabled: true },
]
const thread = {
  id: 'docs-chat', name: 'A clearer project workspace', preview: 'Prepare a small documentation update.',
  cwd: '/workspace/atlas', modelProvider: 'openai', createdAt: stamp, updatedAt: stamp + 120,
  status: { type: 'idle' }, source: 'appServer', path: null, turns: [{
    id: 'docs-turn', status: 'completed', error: null, startedAt: stamp, completedAt: stamp + 32,
    items: [
      { type: 'userMessage', id: 'docs-user', content: [{ type: 'text', text: 'Help me make this project easier to navigate. Keep the introduction short and explain the next steps.', text_elements: [] }] },
      { type: 'agentMessage', id: 'docs-answer', phase: 'final_answer', text: 'The workspace now has a clear starting point.\n\n## Ready to explore\n\n- **Start here:** the README introduces the project and source build.\n- **Keep context:** queued requests retain their selected model and Thinking.\n- **Try a new version:** edit a prompt while preserving the original conversation.\n\nUse the project sidebar to return to a conversation. The terminal and subagent panel stay close to the work.\n\nThese are synthetic documentation examples; no live account was used.' },
    ],
  }],
}
const methods = ['thread/list', 'thread/read', 'thread/resume', 'model/list', 'config/read', 'skills/list', 'mcpServerStatus/list', 'plugin/list', 'app/list', 'collaborationMode/list']
function rpc(method) {
  if (method === 'thread/list') return { data: [thread, { ...thread, id: 'docs-other', name: 'Review the next change', turns: [] }], nextCursor: null }
  if (method === 'thread/read') return { thread }
  if (method === 'thread/resume') return { thread, model: 'gpt-5.4', modelProvider: 'openai', reasoningEffort: 'high' }
  if (method === 'thread/loaded/list') return { data: [] }
  if (method === 'thread/goal/get') return { goal: null }
  if (method === 'model/list') return { data: [{ id: 'gpt-5.4', model: 'gpt-5.4', displayName: 'GPT-5.4', defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh'].map(reasoningEffort => ({ reasoningEffort, description: '' })) }], nextCursor: null }
  if (method === 'config/read') return { config: { model: 'gpt-5.4', model_provider: 'openai', model_reasoning_effort: 'high' } }
  if (method === 'skills/list') return { data: [{ cwd: '/workspace/atlas', skills, errors: [] }] }
  if (method === 'collaborationMode/list') return { data: [] }
  if (method === 'account/rateLimits/read') return { rateLimits: null }
  if (method === 'account/read') return { account: null, requiresOpenaiAuth: false }
  if (method === 'mcpServerStatus/list' || method === 'app/list') return { data: [], nextCursor: null }
  if (method === 'plugin/list') return { marketplaces: [] }
  if (method === 'thread/start' || method.startsWith('turn/')) throw new Error(`Real-turn action forbidden in screenshot fixture: ${method}`)
  throw new Error(`Unspecified fixture RPC: ${method}`)
}
function endpoint(path) {
  if (path === '/codex-api/skills-hub') return { installed: skills.map(skill => ({ ...skill, owner: 'documentation', installed: true, url: '' })) }
  if (path === '/codex-api/meta/methods') return { data: methods }
  if (path === '/codex-api/meta/notifications') return { data: [] }
  if (path === '/codex-api/free-mode/status') return { enabled: false, hasCodexAuth: true, keyCount: 0, models: [], currentModel: 'gpt-5.4', customKey: false, maskedKey: null }
  if (path === '/codex-api/accounts') return { data: [], accounts: [] }
  if (path === '/codex-api/workspace-roots-state') return { data: { order: ['/workspace/atlas'], labels: { '/workspace/atlas': 'Atlas' }, active: '/workspace/atlas', projectOrder: ['/workspace/atlas'], remoteProjects: [] } }
  if (path === '/codex-api/thread-queue-state') return { data: {} }
  if (path === '/codex-api/provider-models') return { data: [], exclusive: false }
  if (path === '/codex-api/telegram/config') return { data: { configured: false, allowedUserIds: [], sendProgress: false, sendVoice: false } }
  if (path === '/codex-api/telegram/status') return { data: { configured: false, active: false, mappedChats: 0, mappedThreads: 0, allowedUsers: 0 } }
  if (path === '/codex-api/preferences/technical-model') return { data: { models: {} } }
  if (path === '/codex-api/preferences/first-launch-plugins-card') return { data: { dismissed: true } }
  if (path === '/codex-api/thread-terminal/status') return { available: false, reason: 'Documentation fixture' }
  if (path === '/codex-api/thread-terminal-snapshot') return { session: null }
  if (path === '/codex-api/git-status') return { data: { isGitRepo: false } }
  if (path === '/codex-api/thread-titles') return { data: { titles: {}, order: [] } }
  if (path === '/codex-api/thread-pins') return { data: { threadIds: [] } }
  if (/automations|prompts|server-requests\/pending|git-branches/.test(path)) return { data: [] }
  // Read-only optional surfaces may evolve without being screenshot subjects.
  return { data: [], ok: true }
}
async function main() {
  mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ headless: true, ...(process.env.DOCS_CHROMIUM_EXECUTABLE ? { executablePath: process.env.DOCS_CHROMIUM_EXECUTABLE } : {}) })
  const report = { base, browser: browser.version(), fixture: 'synthetic-only; no real backend/model turns', captures: [], errors: [], requests: [], siteRequests: [] }
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 375, height: 812 }, { width: 768, height: 1024 }]) {
      for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport, colorScheme: theme, timezoneId: 'UTC', serviceWorkers: 'block' })
        await context.addInitScript(({ theme }) => {
          localStorage.setItem('codex-web-local.dark-mode.v1', theme)
          localStorage.setItem('codex-web-local.ui-language.v1', 'en')
        }, { theme })
        await context.routeWebSocket('**/codex-api/ws', socket => {
          socket.send(JSON.stringify({ method: 'ready', params: { ok: true }, atIso: '2026-12-21T00:00:00Z' }))
        })
        await context.route('**/*', async route => {
          const url = new URL(route.request().url())
          if (url.origin !== base) return route.abort()
          if (!url.pathname.startsWith('/codex-api/')) return route.continue()
          const request = route.request()
          let body
          try {
            if (url.pathname === '/codex-api/rpc') {
              const { method } = request.postDataJSON()
              body = { result: rpc(method) }
              report.requests.push({ theme, width: viewport.width, key: method })
            } else {
              if (request.method() !== 'GET' && request.method() !== 'HEAD') throw new Error(`Unexpected write ${request.method()} ${url.pathname}`)
              body = endpoint(url.pathname)
              report.requests.push({ theme, width: viewport.width, key: url.pathname })
            }
            await route.fulfill({ json: body, headers: { ETag: '"docs-fixture"' } })
          } catch (error) {
            report.errors.push(String(error))
            await route.fulfill({ status: 500, json: { error: String(error) } })
          }
        })
        const page = await context.newPage()
        page.on('pageerror', error => report.errors.push(String(error)))
        for (const surface of ['chat', 'skills']) {
          const url = `${base}/#/${surface === 'chat' ? 'thread/docs-chat' : 'skills'}`
          await page.goto(url)
          if (surface === 'chat') await expect(page.getByText('The workspace now has a clear starting point.', { exact: false }).first()).toBeVisible()
          else {
            await expect(page.getByRole('heading', { name: 'Skills & Apps' })).toBeVisible()
            await expect(page.getByText('project-review', { exact: true }).first()).toBeVisible()
          }
          await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*\bdark\b)/)
          await expect(page.getByText('Loading threads...', { exact: true })).toHaveCount(0)
          const suffix = viewport.width === 1366 ? '' : viewport.width === 375 ? '-mobile' : '-tablet'
          const name = `${surface === 'chat' ? 'chat' : 'skills-hub'}${suffix}${theme === 'dark' ? '-dark' : ''}.png`
          await page.waitForTimeout(2500)
          await page.screenshot({ path: resolve(out, name), fullPage: false })
          report.captures.push({ url, viewport, theme, path: resolve(out, name), assertions: ['changed surface visible', 'theme applied', 'thread loading settled'] })
          if (update && viewport.width !== 768) copyFileSync(resolve(out, name), resolve('docs/screenshots', name))
        }
        // Static homepage: inspect the actual changed document, not app sidebar.
        const site = await context.newPage()
        site.on('requestfinished', async request => {
          if (request.resourceType() !== 'document' && !request.url().includes('/screenshots/')) return
          const response = await request.response()
          report.siteRequests.push({ url: request.url(), status: response?.status(), bytes: Number(response?.headers()['content-length'] || 0) })
        })
        await site.goto(`${base}/docs/index.html`)
        await expect(site.getByRole('heading', { name: 'CodexUI', exact: true })).toBeVisible()
        await expect(site.getByRole('heading', { name: 'Run the maintained continuation' })).toBeVisible()
        if (await site.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Homepage horizontal overflow: ${viewport.width}/${theme}`)
        const colors = await site.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, panel: getComputedStyle(document.querySelector('.install')).backgroundColor }))
        if (theme === 'dark' && (colors.bg === 'rgb(246, 247, 249)' || colors.panel === 'rgb(255, 255, 255)')) throw new Error('Light homepage surface in dark theme')
        await site.waitForTimeout(2500)
        const path = resolve(out, `homepage-${viewport.width}-${theme}.png`)
        await site.screenshot({ path, fullPage: true })
        report.captures.push({ url: site.url(), viewport, theme, path, colors, assertions: ['current product heading', 'source install visible', 'no horizontal overflow', 'theme surfaces'] })
        await context.close()
      }
    }
    if (!report.requests.some(row => row.key === 'thread/resume')) throw new Error('No thread API fixture traffic')
    if (report.errors.length) throw new Error(report.errors.join('\n'))
    report.result = 'PASS'
  } finally {
    await browser.close()
    writeFileSync(resolve(out, 'report.json'), JSON.stringify(report, null, 2))
  }
  console.log(`PASS: ${report.captures.length} captures; report ${resolve(out, 'report.json')}`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
