# resources/bin

`yt-dlp` (or `yt-dlp.exe` on Windows) is downloaded here by:

```
npm run setup:ytdlp
```

The binary is gitignored on purpose — it is fetched from the official
yt-dlp releases at setup time and bundled into the final app via
electron-builder's `extraResources`. Re-run the same command any time to
update yt-dlp (YouTube changes frequently; a fresh yt-dlp fixes 99% of
"cannot resolve stream" issues).
