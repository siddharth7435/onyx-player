/**
 * Downloads the latest official yt-dlp binary into resources/bin/.
 *   Windows : yt-dlp.exe  (bundled into the final .exe via extraResources)
 *   mac/Linux: yt-dlp     (chmod +x) — used for local development only
 *
 * Run:  npm run setup:ytdlp      (also used to UPDATE yt-dlp later)
 */
import { createWriteStream, mkdirSync, chmodSync } from 'node:fs'
import { get } from 'node:https'
import path from 'node:path'

const isWin = process.platform === 'win32'
const fileName = isWin ? 'yt-dlp.exe' : 'yt-dlp'
const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${fileName}`
const destDir = path.resolve('resources', 'bin')
const dest = path.join(destDir, fileName)

mkdirSync(destDir, { recursive: true })

function download(target, redirects = 0) {
  if (redirects > 6) {
    console.error('Too many redirects')
    process.exit(1)
  }
  get(target, (res) => {
    if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
      res.resume()
      return download(res.headers.location, redirects + 1)
    }
    if (res.statusCode !== 200) {
      console.error(`Download failed: HTTP ${res.statusCode}`)
      process.exit(1)
    }
    const ws = createWriteStream(dest)
    res.pipe(ws)
    ws.on('finish', () => {
      ws.close()
      if (!isWin) chmodSync(dest, 0o755)
      const mb = (ws.bytesWritten / 1024 / 1024).toFixed(1)
      console.log(`✓ yt-dlp (${mb} MB) → ${path.relative(process.cwd(), dest)}`)
    })
  }).on('error', (e) => {
    console.error('Download error:', e.message)
    process.exit(1)
  })
}

console.log(`Fetching latest yt-dlp for ${process.platform}…`)
download(url)
