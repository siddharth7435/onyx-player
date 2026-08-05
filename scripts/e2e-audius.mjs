/* E2E: Audius always-on shelf — search surfaces it, playback actually starts. */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  let p = path.join('dist', req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  try { res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p)) }
  catch { res.writeHead(404); res.end() }
})
await new Promise((r) => server.listen(4979, r))

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[PAGEERROR]', e.message))

await page.goto('http://localhost:4979/', { waitUntil: 'load' })
await page.waitForTimeout(1000)

console.log('== search("arijit singh") — both shelves ==')
await page.evaluate(() => window.__onyxStore.getState().search('arijit singh'))
await page.waitForFunction(() => !window.__onyxStore.getState().searching, null, { timeout: 45000 }).catch(() => {})
await page.waitForFunction(() => window.__onyxStore.getState().auItems.length > 0, null, { timeout: 15000 }).catch(() => {})
const st1 = await page.evaluate(() => {
  const s = window.__onyxStore.getState()
  return { yt: s.items.length, au: s.auItems.length, auFirst: s.auItems[0]?.title, srcTab: s.srcTab, error: s.error }
})
console.log(JSON.stringify(st1))

console.log('\n== play first ✦ AUDIUS track ==')
await page.evaluate(() => {
  const s = window.__onyxStore.getState()
  if (s.auItems.length) s.playTrack(s.auItems[0], s.auItems, 0)
})
await page.waitForTimeout(7000)
const st2 = await page.evaluate(() => {
  const s = window.__onyxStore.getState()
  const e = window.__onyxEngine
  return {
    status: s.status, error: s.error, title: s.current?.title, codec: s.current?.codec,
    transport: e.transport, playing: e.playing, ctxState: e.ctx?.state, pos: e.getPosition?.(),
  }
})
console.log(JSON.stringify(st2, null, 1))

console.log('\n== UI: shelf chips rendered? ==')
const chips = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => /YouTube|Audius/.test(t)).slice(0, 4))
console.log(JSON.stringify(chips))

const pass = st1.au > 0 && st2.status === 'playing' && st2.pos?.t > 0
console.log(`\n${pass ? '✅ AUDIUS SHELF OK' : '❌ AUDIUS SHELF FAILED'}`)
await browser.close(); server.close(); process.exit(pass ? 0 : 1)
