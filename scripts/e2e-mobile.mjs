/* E2E: mobile liquid-glass layout (nothing minimized) + RESTORE engine path. */
import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  let p = path.join('dist', req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  try { res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p)) }
  catch { res.writeHead(404); res.end() }
})
await new Promise((r) => server.listen(4980, r))
mkdirSync('shots', { recursive: true })

const browser = await chromium.launch()

/* ---------- mobile viewport ---------- */
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('[PAGEERROR]', e.message))

await page.goto('http://localhost:4980/', { waitUntil: 'load' })
await page.waitForTimeout(1800)
await page.screenshot({ path: 'shots/mobile-1-idle.png' })

const layout = await page.evaluate(() => {
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 20 }
  return {
    searchVisible: visible(document.querySelector('input:not([type="file"])')),
    resultsPanelVisible: [...document.querySelectorAll('button')].some((b) => /Results/.test(b.textContent)),
    seekVisible: [...document.querySelectorAll('span')].some((s) => /0:00/.test(s.textContent)),
    canvasPresent: !!document.querySelector('canvas'),
    sheetMinimized: !!document.querySelector('section[class*="rounded-t-3xl"]'),
  }
})
console.log('MOBILE LAYOUT:', JSON.stringify(layout))

console.log('\n== search + play on mobile ==')
await page.evaluate(() => window.__onyxStore.getState().search('lofi'))
await page.waitForFunction(() => !window.__onyxStore.getState().searching, null, { timeout: 45000 }).catch(() => {})
await page.waitForFunction(() => window.__onyxStore.getState().auItems.length > 0, null, { timeout: 15000 }).catch(() => {})
await page.screenshot({ path: 'shots/mobile-2-results.png' })
await page.evaluate(() => {
  const s = window.__onyxStore.getState()
  if (s.auItems.length) s.playTrack(s.auItems[0], s.auItems, 0)
})
await page.waitForTimeout(6000)

// RESTORE + SPATIAL engine calls must not throw — graph rewiring under live playback.
await page.evaluate(() => {
  const e = window.__onyxEngine
  e.setRestore(true); e.setRestoreMix(0.8, 0.7); e.setBand(6, 3); e.setEnhance(true)
  e.setSpatialMode('binaural'); e.setSpatialAmount(0.8)
})
await page.waitForTimeout(600)
await page.evaluate(() => {
  const e = window.__onyxEngine
  e.setSpatialMode('crossfeed')
})
await page.waitForTimeout(600)
const sp = await page.evaluate(() => {
  const e = window.__onyxEngine
  const info = e.getSpatialInfo()
  return {
    mode: info.mode, maxCh: info.maxChannels,
    mainDry: e.mainDry?.gain?.value?.toFixed(2),
    cfMid: e.cfMidIn?.gain?.value?.toFixed(2),
    room: e.spRoomOut?.gain?.value?.toFixed(2),
  }
})
console.log('SPATIAL:', JSON.stringify(sp))
await page.evaluate(() => window.__onyxEngine.setSpatialMode('off'))
await page.waitForTimeout(400)
const st = await page.evaluate(() => {
  const s = window.__onyxStore.getState()
  const e = window.__onyxEngine
  return {
    status: s.status, error: s.error, transport: e.transport, playing: e.playing,
    restoreOn: e.restoreOn, restAir: e.restAir, restSub: e.restSub,
    rgGain: e.rgGain?.gain?.value?.toFixed(3), sbGain: e.sbGain?.gain?.value?.toFixed(3),
    pos: e.getPosition?.(),
  }
})
console.log(JSON.stringify(st, null, 1))
await page.evaluate(() => window.__onyxStore.getState().setEqOpen(true))
await page.waitForTimeout(900)
await page.screenshot({ path: 'shots/mobile-3-eqsheet.png' })
await page.evaluate(() => window.__onyxStore.getState().setEqOpen(false))

console.log('\n== lyrics ladder ==')
const lyric = await page.evaluate(async () => {
  const L = window.__onyxLyrics
  const hit = await L.getLyrics({ id: 'lyr-test-1', artist: 'T-Series', title: 'Arijit Singh - Tum Hi Ho (Official Video) Aashiqui 2' })
  const miss = await L.getLyrics({ id: 'lyr-test-2', artist: 'Xqz Nothing', title: 'zzz noreal track qqq instrumental' })
  return { hitStatus: hit.status, source: hit.source, lines: (hit.plain || '').split('\n').length, missStatus: miss.status }
})
console.log(JSON.stringify(lyric))

console.log('\n== video corner ==')
await page.evaluate(() => {
  window.__onyxStore.setState({ current: { id: 'dQw4w9WgXcQ', title: 'Fake YouTube track', artist: 'x' } })
  window.__onyxStore.getState().setVideoOpen(true)
})
await page.waitForTimeout(500)
const vid = await page.evaluate(() => {
  const f = document.querySelector('iframe[src*="youtube-nocookie.com/embed/"]')
  return { iframePresent: !!f }
})
console.log(JSON.stringify(vid))

/* ---------- desktop viewport ---------- */
const dpage = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage()
dpage.on('pageerror', (e) => console.log('[DESK PAGEERROR]', e.message))
await dpage.goto('http://localhost:4980/', { waitUntil: 'load' })
await dpage.waitForTimeout(1800)
await dpage.screenshot({ path: 'shots/desktop-1-idle.png' })

const pass =
  layout.searchVisible && layout.canvasPresent && !layout.sheetMinimized &&
  st.status === 'playing' && st.pos?.t > 0 && st.restoreOn &&
  lyric.hitStatus === 'ok' && lyric.lines > 3 && lyric.missStatus !== 'ok' && vid.iframePresent
console.log(`\n${pass ? '✅ MOBILE GLASS LAYOUT + RESTORE OK' : '❌ CHECK FAILED'}`)
await browser.close(); server.close(); process.exit(pass ? 0 : 1)
