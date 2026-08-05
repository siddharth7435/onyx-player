/** Preload bridge — the ONLY renderer surface. */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('onyx', {
  /** ({q, page}) => Promise<{ok, results?, hasMore?, page?, error?}> — 14 results per page */
  search: (payload) => ipcRenderer.invoke('yt:search', payload),
  /** (videoId, quality:'best'|'eco') => Promise<{ok, url?, codec?, abr?, duration?, error?}> */
  resolve: (id, quality) => ipcRenderer.invoke('yt:resolve', id, quality),
  meta: () => ipcRenderer.invoke('app:meta'),
  win: {
    min: () => ipcRenderer.send('win:min'),
    max: () => ipcRenderer.send('win:max'),
    close: () => ipcRenderer.send('win:close'),
  },
  onMaximized: (fn) => {
    const handler = (_e, v) => fn(v)
    ipcRenderer.on('win:max', handler)
    return () => ipcRenderer.removeListener('win:max', handler)
  },
})
