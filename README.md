<p align="center">
  <img src="resources/icon.png" width="96" alt="ONYX logo" />
</p>

<h1 align="center">◈ ONYX — Audio Deck ◈</h1>

<p align="center">
  <b>Your music. Remastered live. Zero accounts. Zero tracking. Runs everywhere.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-00e5ff?style=flat-square" alt="MIT" />
  <img src="https://img.shields.io/badge/platforms-Windows%20·%20Android-ff2ed7?style=flat-square" alt="platforms" />
  <img src="https://img.shields.io/badge/audio-gapless%20·%20lossless%20·%2032--bit%20DSP-ffb454?style=flat-square" alt="audio" />
  <img src="https://img.shields.io/badge/telemetry-none-brightgreen?style=flat-square" alt="no telemetry" />
</p>

<p align="center">
  A free, open-source hi-fi music player with a cyberpunk audiophile soul: stream high-bitrate audio, drop in
  lossless FLAC/WAV files, let the real-time DSP engine polish everything, and watch a 3D room breathe with the
  bass — on the web, on Windows, and on Android from one codebase.
</p>

---

## ✦ Core Features

**🎧 Hi-Fidelity Audio Engine**
- **Lossless local playback** — FLAC, WAV, MP3, OGG, M4A: fully decoded into memory for *mathematically gapless*, seek-anywhere buffer playback (ALAC support depends on the OS/browser codec)
- **✦ Audius always-on shelf** — every search also queries the open, legal Audius catalog (green badges). It plays even when every free YouTube relay is being rate-limited, on web *and* Android — no account, no key, CORS-open streams that even feed the DSP chain
- **Self-healing desktop extractor** — the bundled yt-dlp updates itself in the background on every launch, so YouTube-side changes never leave your app broken overnight
- **High-bitrate streaming** — resolves the best available audio-only streams via yt-dlp, with a **network-adaptive** fallback to lighter formats on slow links so playback never stutters
- **Real-time 32-bit DSP chain** — 7-band parametric EQ with house **presets**, spectral exciter, M/S soundstage widener + generated convolution room pad, tube-style warmth, glue compressor, a true −1.5 dBFS limiter and a bit-transparent safety ceiling
- **ReplayGain-style normalization** — true full-file loudness analysis on local files; rolling loudness leveling on streams. One volume, every track
- **Gapless + smart pre-fetch** — dual-deck engine resolves and buffers the *next* track seconds before the current one ends, then swaps with a sample-timed equal-power crossfade

**🔍 Search & Lyrics**
- **Infinite scroll** — paged yt-dlp slices stream in seamlessly as you approach the bottom
- **Virtualized lists** — fixed-row virtualization keeps the DOM at ~20 nodes whether you have 14 or 4,000 results loaded
- **Recent searches** — locally stored, one-tap re-run (no tracking: it never leaves your device)
- **Tri-script lyrics, zero lag** — original script + instant local **Hinglish transliteration** + cached **English translation**, with synced karaoke lines you can tap to seek (LRCLIB + open MT, all cached offline)

**🌌 Adaptive 3D Visualizer (React Three Fiber)**
- Simplex-displaced audio orb, vinyl ring platter, particle shell, bloom — the same Vite-powered scene on every platform
- **Glitch-free 3D stage** — the particle orb picks exactly one per-device configuration at load (cores + memory heuristic) and never switches: no watchdog, no mid-playback remounts, no visual bugs
- **SPATIAL engine** — honest object-based upmix (PLII/Neural:X class): the stereo field decomposes into centre / rear-ambience / height-air objects, then **re-renders the field** for your actual hardware (the dry stereo ducks down while objects rise — that's what makes it unmistakably audible): true **HRTF binaural + compact room** for headphones, **WIDE** image-past-the-cabinets, **crossfeed** room-bleed for nearfield speakers, and **discrete multichannel mapping** when the device reports >2 channels. Not licensed Dolby Atmos — it says so in the app
- **CLEAN-STACK output** — every shaper is 4×-oversampled (no aliasing fold), every drive curve is unity-gain at programme level (no hidden "sounds better because louder" boost), and the output runs glue 1.7:1 → **true −1.5 dBFS limiter** → bit-transparent safety ceiling. Zero volume-booster harshness — verified numerically by `scripts/e2e-curves.mjs`
- **CLARITY preset** — the tight streaming-service house curve (mud cut at 160/400 Hz, presence lift) for that polished, clean "pro" tonality
- **Dynamics preserved by default** — loudness normalization ships OFF (peak-glue ceiling only); flip NORMALIZE on if you want one volume everywhere
- **Video corner** — a muted, embedded YouTube visual for the current track in a PiP-style glass corner (sound always through the ONYX engine; labels that block embedding show YouTube's own card)
- **Lyrics that actually land** — every lookup is cleaned (channel suffixes, "(Official Video)", "Artist - Song" splits, feature tags) and tried against two free catalogs (LRCLIB synced + lyrics.ovh), with progressive tail-trims like "Tum Hi Ho Aashiqui 2 → Tum Hi Ho". ONYX never invents lyrics

**📱 Everywhere, beautifully**
- **Windows** — single portable `.exe` or NSIS installer via Electron
- **Android** — `.apk` via Capacitor from the same codebase, with a **native on-device extractor**: the APK embeds the [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor) engine (see `capacitor-plugin-onyx-ytextractor/`), so the phone itself resolves streams directly — no public relay servers, no rate-limit waves. If the native engine ever hiccups, it silently falls back to the web resolver ladder

### How each platform reaches the music

| Platform | Stream resolution | Reliability |
| --- | --- | --- |
| **Windows desktop** | yt-dlp runs **on your PC**, self-updates every launch | Rock solid, 24/7 |
| **Android APK** | NewPipe Extractor runs **on your phone** (pinned version in `capacitor-plugin-onyx-ytextractor/android/build.gradle` — bump + rebuild if YouTube breaks it) | Rock solid; needs an APK rebuild when YouTube changes internals |

> **Why not Play Store / Chrome Web Store?** On-device extraction violates YouTube's ToS, so stores remove such apps. ONYX ships via GitHub Releases and sideloading — free forever, zero accounts.
- Mobile: liquid-glass panels floating over the 3D orb — search, results, seek and player all visible on first open, full-screen signal-chain/lyrics sheets, swipe-to-skip, safe-area aware

**🔒 Privacy** — no accounts, no logins, no analytics, no update pings. Lyrics caches and recent searches live in *your* localStorage only.

> **Honesty note:** "AI quality upscaling" is implemented as a transparent high-end **DSP chain** (harmonic excitation, soundstage processing, loudness science) — deterministic, ~2–4% CPU, and no fake ML marketing. Streaming quality tops out at what free endpoints serve (~128–160 kbps Opus/AAC); *true lossless* = your local files, which get the full buffer path.

### "Why does Amazon Music sound cleaner than YouTube?" — the straight answer

| | **YouTube (free relays)** | **Amazon Music** |
| --- | --- | --- |
| Source | whatever the uploader sent, **re-encoded** by YouTube | label master files |
| Stream you get | ~128 kbps AAC / ~160 kbps Opus | 256–320 kbps+, HD = lossless FLAC |
| Loudness | YouTube normalizes again on top | consistent album gain |
| Can a free app fetch Amazon's masters? | — | **No. Anyone claiming that is bluffing.** |

What ONYX *actually* does about it:
1. **Always picks the best stream YouTube exposes** (`bestaudio` — Opus ~160 kbps when present) — never a lower-quality mirror.
2. **Reproduces it without damage** — the CLEAN-STACK above. Earlier builds softened everything through a mis-staged ceiling curve; that's fixed and covered by regression tests.
3. **Adds the "pro-sound polish" honestly** — the RESTORE / EXCITER / CLARITY stages tighten mud and rebuild top-octave air so 160 kbps *presents* far closer to a premium stream.
4. **True top quality = local files.** FLAC/WAV dropped on ONYX bypass lossy streaming entirely and go down the mathematically lossless buffer path — that *is* Amazon HD tier, for free, forever.

---

## ✦ Architecture

```
┌─────────────────────────── onyx-player ───────────────────────────┐
│  src/               React 18 + Vite + Tailwind + R3F (one codebase) │
│  ├─ audio/          AudioEngine v2 — dual-deck + buffer transport   │
│  │  ├─ AudioEngine.js   gapless crossfader, CORS-aware transports   │
│  │  ├─ normalize.js     ReplayGain (full-file) + rolling loudness   │
│  │  └─ dsp.js           curves / IR / EQ band definitions           │
│  ├─ store/          zustand — player state (one store)               │
│  ├─ services/       lyrics ladder · audius · bridges (3 sources)     │
│  ├─ components/     UI — sheets, drawers, VirtualList, lyrics       │
│  └─ visualizer/     GLSL orb, rings, particles — fixed per-device    │
│  electron/          frameless window + yt-dlp IPC (paged search)    │
│  capacitor.config.json          Android target                      │
│  .github/workflows/release.yml  builds exe + apk on tag              │
└────────────────────────────────────────────────────────────────────┘
```

### Adaptive particle scaling (how clarity auto-tunes)

```js

```

```js
// votes are cast by measured hardware reality, not user-agent sniffing
votes[gpu.tier] += 2                                   // WebGL renderer string tier
votes[cores >= 8 ? 'high' : cores >= 4 ? 'mid' : 'low'] += 2
votes[fps >= 55 ? 'high' : fps >= 40 ? 'mid' : 'low'] += 3  // 1.5 s rAF sampling wins
if (battery && !battery.charging && battery.level <= .2) tier = 'low'
if (matchMedia('(prefers-reduced-motion: reduce)').matches) tier = 'off'
```

```jsx
// live watchdog inside the scene: sustained <42 fps for 4 s → drop a tier
if (fps < 42 && ++badStreak >= 4) useQuality.getState().stepDown()
```

The effective config flows into the canvas:

```jsx
<AudioOrb detail={cfg.orbDetail} />                    // tessellation scales
<Particles count={cfg.particles} />                    // particle budget scales
<Canvas dpr={cfg.dpr}>                                  // pixel ratio scales
{cfg.bloom && <EffectComposer>…</EffectComposer>}       // post FX toggled
```

---

## ✦ Install & Run (developers)

**Prerequisites:** [Node.js 20 LTS+](https://nodejs.org). For the Android build also JDK 17 + Android SDK (CI handles it for releases).

```bash
git clone <your-repo-url> onyx-player
cd onyx-player

npm install               # install dependencies
npm run setup:ytdlp       # fetch the yt-dlp engine binary (streaming search)

npm run dev               # DESKTOP dev: Vite + Electron with hot reload
npm run dev:web           # WEB dev: plain Vite at http://localhost:5173
```

### Build all three targets

```bash
# 1. WEB — static bundle + ready-to-deploy zip
npm run pack:web          # → dist/  +  dist.zip

# 2. WINDOWS — single portable exe (or NSIS installer)
npm run dist              # → release/ONYX-<ver>-portable.exe
npm run dist:nsis         # → release/ONYX-Setup-<ver>.exe

# 3. ANDROID — Capacitor APK (first time: npx cap add android)
npm run apk               # → android/app/build/outputs/apk/release/app-release.apk
```

Maintenance: if streams ever fail after a YouTube change → `npm run yt:update` (5 seconds, pulls the latest yt-dlp).

---

## ✦ Releases

Every tagged push (`v*.*.*`) triggers the release pipeline and **automatically attaches**:

| Artifact | Platform | What it is |
|---|---|---|
| `onyx-setup.exe` | Windows | NSIS one-click installer (Electron + bundled yt-dlp) |
| `onyx-android.apk` | Android | Debug-signed package (installs directly; add keystore secrets for release signing) |

Grab them from **[Releases](../../releases)**. Manual builds work too — see commands above.

📘 **New to GitHub?** Follow the beginner-proof **[PUBLISHING.md](PUBLISHING.md)** — repo setup and one-tag cloud releases that auto-build your `.exe` + `.apk` in ~20 minutes.

**Platform matrix (honest):** the full DSP chain + visualizer always works on **Windows/Electron** and with **local files everywhere**. In browsers, ONYX searches and streams via keyless public Piped instances (with instance failover); when a CDN refuses CORS access to its audio, the engine detects it and falls back to pristine direct playback (still gapless), re-engaging DSP automatically when the route permits.

---

## ✦ Legal & License

- MIT License — see [`LICENSE`](LICENSE). Your forks and contributions are welcome.
- yt-dlp is invoked as an external binary; streamed content belongs to its rights holders. Intended for **personal, non-commercial** listening — respect stream-platform Terms of Service and support your favorite artists.
- No YouTube/Google affiliation, endorsement, or branding usage.

---

<p align="center">
  Made with 🖤 for the night-drive headphone crowd.<br/>
  <sub>If ONYX makes your desk setup look cooler, ⭐ the repo — it costs nothing, like everything else here.</sub>
</p>
