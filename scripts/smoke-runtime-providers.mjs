import { _electron as electron } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

if (process.env.MAI_ALLOW_ISOLATED_RUNTIME_SMOKE !== '1') {
  throw new Error('Refusing to launch Electron without an isolated temporary user-data directory. Set MAI_ALLOW_ISOLATED_RUNTIME_SMOKE=1 explicitly.')
}

const root = process.cwd()
const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'mai-runtime-smoke-'))
const requests = []
let app
let vite
let server

async function waitForVite(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {}
    if (vite?.exitCode !== null) throw new Error('Vite exited before becoming ready.')
    await delay(250)
  }
  throw new Error('Vite did not become ready in time.')
}

try {
  server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[{"id":"smoke-model"}]}')
      return
    }

    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        let parsed
        try {
          parsed = JSON.parse(body)
        } catch {
          res.writeHead(400).end('bad json')
          return
        }
        requests.push(parsed)
        const content = String(parsed.messages?.[0]?.content ?? '')
        const answer = content.includes('providerAnswers')
          ? 'API_SYNTHESIS_SMOKE_OK'
          : 'API_BATCH_SMOKE_OK'
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: answer } }] }) + '\n\n')
        res.end('data: [DONE]\n\n')
      })
      return
    }

    res.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = 'http://127.0.0.1:' + address.port + '/v1'

  vite = spawn(process.execPath, [
    path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', '127.0.0.1',
    '--port', '5173',
    '--strictPort',
  ], { cwd: root, stdio: 'ignore', windowsHide: true })

  await waitForVite('http://127.0.0.1:5173/')
  app = await electron.launch({
    args: ['.', '--user-data-dir=' + userData],
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: 'http://127.0.0.1:5173',
    },
  })

  const page = await app.firstWindow()
  page.on('pageerror', (error) => console.error('[renderer pageerror]', error.message))
  await page.locator('.runtime-provider-form').waitFor({ timeout: 30_000 })

  const fields = page.locator('.runtime-form-grid label')
  await fields.nth(0).locator('input').fill('smoke-local')
  await fields.nth(1).locator('input').fill('Isolated smoke provider')
  await fields.nth(2).locator('input').fill(baseUrl)
  await fields.nth(3).locator('input').fill('smoke-model')
  await page.getByRole('button', { name: 'Добавить профиль' }).click()
  await page.locator('.runtime-provider-card').filter({ hasText: 'smoke-local' }).waitFor({ timeout: 10_000 })

  await page.locator('.query-input').fill('Run the local provider UI smoke test.')
  const batchButton = page.locator('.runtime-batch-controls .button.primary')
  await batchButton.waitFor()
  await batchButton.click()
  await page.locator('.runtime-provider-card .runtime-task-result pre')
    .filter({ hasText: 'API_BATCH_SMOKE_OK' })
    .waitFor({ timeout: 15_000 })

  const synthButton = page.getByRole('button', { name: 'Синтезировать ответы' })
  await synthButton.waitFor({ timeout: 10_000 })
  await synthButton.click()
  await page.locator('.runtime-synthesis-panel .runtime-task-result pre')
    .filter({ hasText: 'API_SYNTHESIS_SMOKE_OK' })
    .waitFor({ timeout: 15_000 })

  if (requests.length !== 2) {
    throw new Error('Expected exactly two completion requests (one answer and one synthesis), got ' + requests.length)
  }
  if (!requests[1].messages[0].content.includes('API_BATCH_SMOKE_OK')) {
    throw new Error('The synthesis request did not contain the batch response.')
  }
  console.log('PASS: isolated Electron UI, profile creation, API batch execution, and batch synthesis.')
} finally {
  if (app) await app.close().catch(() => {})
  if (vite && vite.exitCode === null) {
    vite.kill()
    await Promise.race([
      new Promise((resolve) => vite.once('exit', resolve)),
      delay(3000),
    ])
  }
  if (server) await new Promise((resolve) => server.close(resolve))
  await fs.rm(userData, { recursive: true, force: true })
}
