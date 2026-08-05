/**
 * ONYX — Electron main process (v2)
 *
 *  - Frameless window hosting the Vite bundle
 *  - yt-dlp engine: PAGED search slices (infinite scroll) + adaptive-quality resolve
 *  - Header injection for Google's audio CDN
 *  - Zero telemetry, zero accounts, zero background network calls.
 */
const { app, BrowserWindow, ipcMain, shell, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { execFile } = require('node:child_process')

const DEV = !app.isPackaged
const BIN_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'
const PAGE_SIZE = 14

let mainWindow = null
let lastStreamHeaders = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
}

/* ------------------------------------------------------------------ */
/* yt-dlp plumbing                                                     */
/* ------------------------------------------------------------------ */

function ytdlpPath() {
  const candidates = [
    process.env.ONYX_YTDLP,
    path.join(process.resourcesPath || '', 'bin', BIN_NAME),
    path.join(__dirname, '..', 'resources', 'bin', BIN_NAME),
    BIN_NAME,
  ].filter(Boolean)
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c } catch {}
  }
  return BIN_NAME
}

function extraArgs() {
  return (process.env.ONYX_YTDLP_ARGS || '').split(' ').map((s) => s.trim()).filter(Boolean)
}

function runYtDlp(args, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    execFile(
      ytdlpPath(),
      args,
      { maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const tail = (stderr || '').trim().split('\n').slice(-3).join(' | ')
          reject(new Error(tail || err.message))
        } else resolve(stdout)
      },
    )
  })
}

function mapEntry(e) {
  return {
    id: e.id,
    title: e.title || 'Untitled',
    artist: e.uploader || e.channel || e.uploader_id || 'Unknown artist',
    duration: typeof e.duration === 'number' ? e.duration : null,
    thumb:
      (Array.isArray(e.thumbnails) && e.thumbnails.length
        ? e.thumbnails[e.thumbnails.length - 1].url
        : null) || `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
  }
}

/**
 * Paged search: page 0 → items 1..14, page 1 → items 15..28, …
 * yt-dlp can slice the search playlist with --playlist-items, so we never
 * re-extract entries we already have.
 */
async function searchMusic(query, page = 0) {
  const q = String(query || '').slice(0, 120).trim()
  if (!q) throw new Error('Empty search query')
  const from = page * PAGE_SIZE + 1
  const to = (page + 1) * PAGE_SIZE
  const raw = await runYtDlp(
    [
      ...extraArgs(),
      '--flat-playlist',
      '--no-warnings',
      '--ignore-errors',
      '--playlist-items', `${from}:${to}`,
      '--dump-single-json',
      `ytsearch${to}:${q}`,
    ],
    45000,
  )
  let data
  try { data = JSON.parse(raw) } catch { throw new Error('Malformed response from yt-dlp') }
  const rawEntries = Array.isArray(data?.entries) ? data.entries.filter(Boolean) : [data].filter((e) => e && e.id)
  const results = rawEntries.filter((e) => e && e.id).map(mapEntry)
  const hasMore = rawEntries.length >= PAGE_SIZE - 2 && page < 8
  return { results, hasMore, page }
}

async function resolveAudio(id, quality = 'best') {
  if (!/^[\w-]{6,20}$/.test(String(id))) throw new Error('Invalid video id')
  const format =
    quality === 'eco'
      ? 'bestaudio[abr<=96]/bestaudio[abr<=128]/bestaudio/best'
      : 'bestaudio/best'
  const raw = await runYtDlp(
    [...extraArgs(), '-f', format, '--no-playlist', '--no-warnings', '--dump-single-json', `https://www.youtube.com/watch?v=${id}`],
    45000,
  )
  const j = JSON.parse(raw)
  let fmt = j
  if (!j.url && Array.isArray(j.requested_formats)) {
    fmt =
      j.requested_formats.find((f) => f.url && (f.vcodec === 'none' || !f.vcodec)) ||
      j.requested_formats.find((f) => f.url) ||
      j
  }
  if (!fmt.url) throw new Error('No playable audio format found — try: npm run yt:update')
  lastStreamHeaders = { ...lastStreamHeaders, ...(j.http_headers || {}), ...(fmt.http_headers || {}) }
  return {
    url: fmt.url,
    codec: fmt.acodec || j.acodec || 'unknown',
    abr: Math.round(fmt.abr || fmt.tbr || j.abr || j.tbr || 0),
    duration: typeof j.duration === 'number' ? j.duration : null,
    title: j.title || null,
  }
}

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 340,
    minHeight: 560,
    frame: false,
    show: false,
    backgroundColor: '#050507',
    title: 'ONYX',
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // Local bundle only. Disabled so Web Audio can tap cross-origin streams.
      webSecurity: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.on('maximize', () => mainWindow.webContents.send('win:max', true))
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:max', false))
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...details.requestHeaders }
    if (details.url.includes('googlevideo.com')) {
      if (lastStreamHeaders['User-Agent']) headers['User-Agent'] = lastStreamHeaders['User-Agent']
      headers['Referer'] = 'https://www.youtube.com/'
      headers['Origin'] = 'https://www.youtube.com'
    }
    callback({ requestHeaders: headers })
  })

  if (DEV) mainWindow.loadURL(DEV_URL)
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

/* ------------------------------------------------------------------ */
/* IPC bridge                                                          */
/* ------------------------------------------------------------------ */

const ok = (data) => ({ ok: true, ...data })
const fail = (err) => ({ ok: false, error: err?.message || String(err) })

ipcMain.handle('yt:search', async (_e, payload) => {
  const { q, page } = typeof payload === 'string' ? { q: payload, page: 0 } : payload || {}
  try { return ok(await searchMusic(q, page || 0)) } catch (err) { return fail(err) }
})
ipcMain.handle('yt:resolve', async (_e, id, quality) => {
  try { return ok(await resolveAudio(id, quality)) } catch (err) { return fail(err) }
})
ipcMain.handle('app:meta', () => ok({ version: app.getVersion(), platform: process.platform }))

ipcMain.on('win:min', () => mainWindow?.minimize())
ipcMain.on('win:max', () => {
  if (!mainWindow) return
  mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize()
})
ipcMain.on('win:close', () => mainWindow?.close())

/* ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus() }
  })
  app.whenReady().then(() => {
    createWindow()
    // Self-heal: refresh the bundled yt-dlp in the background. YouTube changes
    // its internals regularly and a stale extractor is the #1 cause of "it
    // worked yesterday, today nothing plays". Fire-and-forget — on failure the
    // existing binary simply keeps working.
    try {
      execFile(ytdlpPath(), ['-U'], { timeout: 120000, windowsHide: true }, () => {})
    } catch { /* offline / pip install — ignore */ }
  })
  app.on('window-all-closed', () => app.quit())
}
