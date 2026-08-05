/* E2E smoke test: real Chromium, real clicks, real audio graph. */
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

/* ---- 1s sine WAV fixture ---- */
const sr = 44100, n = sr
const data = new Int16Array(n)
for (let i = 0; i < n; i++) data[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 12000)
const wav = Buffer.alloc(44 + n * 2)
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVE', 8)
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
wav.write('data', 36); wav.writeUInt32LE(n * 2, 40)
Buffer.from(data.buffer).copy(wav, 44)
writeFileSync('/tmp/test-tone.wav', wav)

/* ---- static server for dist ---- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }
const server = createServer((req, res) => {
  let p = path.join('dist', decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  try { const body = readFileSync(p); res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(body) }
  catch { res.writeHead(404); res.end('nope') }
})
await new Promise((r) => server.listen(4977, r))

const browser = await chromium.launch()
const page = await browser.newPage()
const logs = []
page.on('console', (m) => logs.push(`[console:${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.message}`))
page.on('requestfailed', (r) => logs.push(`[REQFAIL] ${r.url().slice(0, 120)} :: ${r.failure()?.errorText}`))

console.log('== loading app ==')
await page.goto('http://localhost:4977/', { waitUntil: 'networkidle' })
await page.waitForTimeout(2000)

const pre = await page.evaluate(() => ({
  hasEngine: !!window.__onyxEngine,
  bridge: 'onyx' in window ? 'electron' : 'web(piped)',
}))
console.log('pre-flight:', JSON.stringify(pre))

/* === TEST 1: local file (BUFFER transport) === */
console.log('\n== TEST 1: local WAV via file input ==')
await page.setInputFiles('input[type=file]', '/tmp/test-tone.wav')
await page.waitForTimeout(3000)
const t1 = await page.evaluate(() => ({
  ctxState: window.__onyxEngine?.ctx?.state,
  transport: window.__onyxEngine?.transport,
  playing: window.__onyxEngine?.playing,
  pos: window.__onyxEngine?.getPosition?.(),
  levels: window.__onyxEngine?.getLevels?.(),
}))
console.log('after local file:', JSON.stringify(t1))

/* === TEST 2: search + click first result (STREAM transport) === */
console.log('\n== TEST 2: search "kesariya" + click first result ==')
await page.fill('input[placeholder*="Search"]', 'kesariya')
await page.press('input[placeholder*="Search"]', 'Enter')
try {
  await page.waitForSelector('button:has-text("Kesariya")', { timeout: 20000 })
  const rows = await page.$$('button.h-\\[64px\\], button[class*="h-\\[64px\\]"]')
  console.log('result rows found:', rows.length)
  if (rows.length) await rows[0].click()
  else await page.click('button:has-text("Kesariya") >> nth=0')
  await page.waitForTimeout(7000)
  const t2 = await page.evaluate(() => ({
    ctxState: window.__onyxEngine?.ctx?.state,
    transport: window.__onyxEngine?.transport,
    playing: window.__onyxEngine?.playing,
    direct: window.__onyxEngine?.decks?.[window.__onyxEngine.active]?.direct,
    srcSet: !!window.__onyxEngine?.decks?.[window.__onyxEngine.active]?.el?.src,
    srcCrossOrigin: window.__onyxEngine?.decks?.[window.__onyxEngine.active]?.el?.crossOrigin,
    elError: window.__onyxEngine?.decks?.[window.__onyxEngine.active]?.el?.error?.code ?? null,
    pos: window.__onyxEngine?.getPosition?.(),
  }))
  console.log('after stream click:', JSON.stringify(t2))
} catch (e) {
  console.log('search/click failed:', e.message)
}

const toast = await page.evaluate(() => document.body.innerText.match(/Cannot play[^\n]*/)?.[0] || 'no error toast')
console.log('toast state:', toast)
console.log('\n== console/pageerror log (last 25) ==')
logs.slice(-25).forEach((l) => console.log(l))

await browser.close()
server.close()
process.exit(0)
