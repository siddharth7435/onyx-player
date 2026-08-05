/* Stream path E2E: real search → real click → playback through the web bridge. */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  let p = path.join('dist', req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  try {
    const body = readFileSync(p)
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' })
    res.end(body)
  } catch {
    if (!res.headersSent) res.writeHead(404)
    res.end()
  }
})
await new Promise((r) => server.listen(4979, r))

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[PAGEERROR]', e.message))

await page.goto('http://localhost:4979/', { waitUntil: 'load' })
await page.waitForTimeout(1000)

await page.fill('input[placeholder*="Search"]', 'kesariya')
await page.press('input[placeholder*="Search"]', 'Enter')

// poll the store until items land (or search fails)
let items = 0, err = null
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000)
  const s = await page.evaluate(() => {
    const st = window.__onyxStore.getState()
    return { items: st.items.length, searching: st.searching, error: st.error }
  })
  items = s.items; err = s.error
  if (items > 0 || (!s.searching && i > 5)) break
}
console.log('search → items:', items, '| error:', err)

if (items > 0) {
  const btn = await page.$('button:has(img)')
  if (!btn) console.log('no result button found in DOM!')
  else {
    await btn.click()
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(1000)
      const s = await page.evaluate(() => {
        const st = window.__onyxStore.getState()
        const e = window.__onyxEngine
        const d = e.decks?.[e.active]
        return {
          status: st.status, error: st.error, transport: e.transport,
          playing: e.playing, t: e.getPosition?.().t,
          direct: d?.direct, elVol: d?.el?.volume, elError: d?.el?.error?.code ?? null,
          src: (d?.el?.src || '').slice(0, 60),
        }
      })
      console.log(`t+${i + 1}s:`, JSON.stringify(s))
      if ((s.playing && s.t > 0.5) || (s.status === 'error' && i > 3)) break
    }
  }
}

await browser.close(); server.close(); process.exit(0)
