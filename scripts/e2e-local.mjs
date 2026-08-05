/* Focused repro: local-file path + instance CORS health probing. */
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const sr = 44100, n = sr * 2
const data = new Int16Array(n)
for (let i = 0; i < n; i++) data[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 12000)
const wav = Buffer.alloc(44 + n * 2)
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVE', 8)
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
wav.write('data', 36); wav.writeUInt32LE(n * 2, 40)
Buffer.from(data.buffer).copy(wav, 44)
writeFileSync('/tmp/test-tone.wav', wav)

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  let p = path.join('dist', req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  try { res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p)) }
  catch { res.writeHead(404); res.end() }
})
await new Promise((r) => server.listen(4978, r))

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[PAGEERROR]', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)) })

await page.goto('http://localhost:4978/', { waitUntil: 'load' })
await page.waitForTimeout(1200)

console.log('== local wav ==')
await page.setInputFiles('input[type=file]', '/tmp/test-tone.wav')
await page.waitForTimeout(2500)
const s = await page.evaluate(() => {
  const st = window.__onyxStore?.getState?.() || {}
  const e = window.__onyxEngine || {}
  return {
    storeStatus: st.status, storeError: st.error, current: st.current?.title,
    queueLen: st.queue?.length,
    transport: e.transport, playing: e.playing,
    ctxState: e.ctx?.state, pos: e.getPosition?.(),
  }
})
console.log(JSON.stringify(s, null, 1))

console.log('\n== instance health from browser (CORS check) ==')
const health = await page.evaluate(async () => {
  const hosts = [
    ['piped', 'https://pipedapi.kavin.rocks', '/trending?region=US'],
    ['piped', 'https://api.piped.private.coffee', '/trending?region=US'],
    ['piped', 'https://pipedapi.drgns.space', '/trending?region=US'],
    ['piped', 'https://pipedapi.bbn.one', '/trending?region=US'],
    ['piped', 'https://api.piped.yt', '/trending?region=US'],
    ['invidious', 'https://inv.nadeko.net', '/api/v1/trending'],
    ['invidious', 'https://yewtu.be', '/api/v1/trending'],
    ['invidious', 'https://invidious.f5.si', '/api/v1/trending'],
    ['invidious', 'https://iv.melmac.space', '/api/v1/trending'],
  ]
  const out = []
  for (const [family, h, probe] of hosts) {
    try {
      const t0 = performance.now()
      const r = await fetch(h + probe, { signal: AbortSignal.timeout(6000) })
      out.push(`${family.padEnd(10)} ${h}  →  ${r.ok ? 'OK' : 'HTTP ' + r.status} (${Math.round(performance.now() - t0)}ms)`)
    } catch (e) {
      out.push(`${family.padEnd(10)} ${h}  →  FAIL ${String(e.message).slice(0, 60)}`)
    }
  }
  return out
})
health.forEach((h) => console.log(h))

await browser.close(); server.close(); process.exit(0)
